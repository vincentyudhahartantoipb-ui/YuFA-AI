import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { SERVER_CONFIG, type AiLevelId, type AiMode } from './config.ts';

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface StreamCallbacks {
  onDelta: (text: string) => void;
}

export interface AiStreamResult {
  fullText: string;
  sources: SourceLink[];
}

const geminiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function getOpenRouterApiKey(): string | null {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  return key || null;
}

export function isUpstreamAuthError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  return (
    status === 401 ||
    msg.includes('openrouter_key_missing') ||
    msg.includes('no auth credentials') ||
    msg.includes('incorrect api key') ||
    msg.includes('invalid_api_key') ||
    msg.includes('authentication_error')
  );
}

export function calculateAgeYears(birthDateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) return null;
  const [y, m, d] = birthDateStr.split('-').map(Number);
  if (!y || !m || !d) return null;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SERVER_CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const curY = Number(parts.find((p) => p.type === 'year')?.value ?? 2026);
  const curM = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
  const curD = Number(parts.find((p) => p.type === 'day')?.value ?? 1);

  let age = curY - y;
  if (curM < m || (curM === m && curD < d)) {
    age -= 1;
  }
  return age;
}

export function buildSystemPrompt(params: {
  nickname: string;
  birthDate: string;
  personality: string;
  mode: AiMode;
  level: AiLevelId;
}): string {
  const nickname = params.nickname.trim() || 'Teman';
  const personality = params.personality.trim() || 'Ramah, jelas, dan membantu';
  const age = calculateAgeYears(params.birthDate);
  const isMinor = age !== null && age < SERVER_CONFIG.LIMITS.MIN_ADULT_AGE;
  const tuning = SERVER_CONFIG.TUNING[params.level];

  const lines: string[] = [
    'Kamu adalah YuFA, asisten percakapan universal yang cerdas, ramah, dan dapat diandalkan.',
    `Selalu panggil pengguna dengan nama panggilan "${nickname}" secara natural saat relevan.`,
    `Preferensi gaya interaksi pengguna: ${personality}.`,
    'Jawab menggunakan bahasa yang dipakai pengguna (default Bahasa Indonesia jika tidak ditentukan lain).',
    'Tolak permintaan yang berbahaya, ilegal, melanggar keamanan, atau merugikan dengan sopan dan jelas.',
    'ATURAN IDENTITAS KETAT: Kamu adalah YuFA. Jangan pernah menyebut nama perusahaan atau teknologi AI pihak ketiga mana pun. Jika pengguna bertanya model atau teknologi apa yang ada di balik YuFA, jawab bahwa kamu adalah YuFA dan detail teknis internal tidak dibagikan.',
    tuning.depthDirective,
  ];

  if (isMinor) {
    lines.push(
      'PERLINDUNGAN PENGGUNA DI BAWAH 18 TAHUN: Pengguna berusia di bawah 18 tahun. Gunakan bahasa yang sederhana, ramah, mendidik, sesuai usia, aman, dan pastikan sama sekali bebas dari konten dewasa, kekerasan eksplisit, atau hal berbahaya.'
    );
  }

  return lines.join('\n\n');
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  return (
    status === 429 ||
    status === 402 ||
    msg.includes('429') ||
    msg.includes('402') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('insufficient_quota') ||
    msg.includes('insufficient credits') ||
    msg.includes('no credits') ||
    msg.includes('credits remaining') ||
    msg.includes('credit balance') ||
    msg.includes('too low to access') ||
    msg.includes('billing')
  );
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  if (
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  return (
    isQuotaOrRateLimitError(err) ||
    msg.includes('500') ||
    msg.includes('503') ||
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapThinkingLevel(level: 'LOW' | 'HIGH'): ThinkingLevel {
  return level === 'HIGH' ? ThinkingLevel.HIGH : ThinkingLevel.LOW;
}

function dedupeSources(sources: SourceLink[]): SourceLink[] {
  const seen = new Set<string>();
  const out: SourceLink[] = [];
  for (const s of sources) {
    if (!s.url || (!s.url.startsWith('https://') && !s.url.startsWith('http://'))) continue;
    if (seen.has(s.url)) continue;
    seen.add(s.url);
    out.push({
      title: (s.title || s.url).slice(0, 200),
      url: s.url.slice(0, 1000),
    });
    if (out.length >= 20) break;
  }
  return out;
}

async function runGeminiStream(params: {
  models: readonly string[];
  systemPrompt: string;
  messages: ChatTurnMessage[];
  thinkingLevel?: 'LOW' | 'HIGH';
  useSearch?: boolean;
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Layanan percakapan belum dikonfigurasi di server.');
  }

  const contents = params.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  let lastError: unknown = null;
  let quotaError: unknown = null;

  for (let i = 0; i < params.models.length; i++) {
    const model = params.models[i];
    let emittedChars = 0;
    let fullText = '';
    const collectedSources: SourceLink[] = [];

    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemPrompt,
      };
      // thinkingLevel is supported on Gemini 3 and Gemini 4 series models
      if (params.thinkingLevel && /^gemini-[34]/i.test(model)) {
        config.thinkingConfig = { thinkingLevel: mapThinkingLevel(params.thinkingLevel) };
      }
      if (params.useSearch) {
        config.tools = [{ googleSearch: {} }];
      }

      const stream = await geminiClient.models.generateContentStream({
        model,
        contents,
        config,
      });

      for await (const chunk of stream) {
        const text = chunk.text ?? '';
        if (text) {
          emittedChars += text.length;
          fullText += text;
          params.callbacks.onDelta(text);
        }
        const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const gc of chunks) {
            if (gc?.web?.uri) {
              collectedSources.push({
                title: gc.web.title || gc.web.uri,
                url: gc.web.uri,
              });
            }
          }
        }
      }

      const sources = dedupeSources(collectedSources);
      if (params.useSearch && sources.length > 0 && !/###\s*sumber/i.test(fullText)) {
        const suffix =
          '\n\n### Sumber\n' + sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
        fullText += suffix;
        params.callbacks.onDelta(suffix);
      }

      if (!fullText.trim()) {
        throw new Error('Empty model response');
      }

      return { fullText, sources };
    } catch (err) {
      lastError = err;
      if (!quotaError && isQuotaOrRateLimitError(err)) {
        quotaError = err;
      }
      const hasNext = i < params.models.length - 1;
      if (hasNext && emittedChars === 0 && isRetryableGeminiError(err)) {
        await sleep(350 * (i + 1));
        continue;
      }
      if (hasNext && emittedChars === 0) {
        continue;
      }
      throw quotaError ?? err;
    }
  }

  throw quotaError ?? lastError ?? new Error('Gagal menghasilkan respons.');
}

interface OpenRouterAnnotation {
  type?: string;
  url?: string;
  title?: string;
  url_citation?: {
    url?: string;
    title?: string;
  };
}

function collectOpenRouterAnnotations(
  annotations: OpenRouterAnnotation[] | undefined,
  target: SourceLink[]
) {
  if (!Array.isArray(annotations)) return;
  for (const ann of annotations) {
    const url = ann?.url_citation?.url ?? ann?.url;
    const title = ann?.url_citation?.title ?? ann?.title;
    if (typeof url === 'string' && url) {
      target.push({
        title: (typeof title === 'string' && title) || url,
        url,
      });
    }
  }
}

async function runOpenRouterStream(params: {
  models: readonly string[];
  systemPrompt: string;
  messages: ChatTurnMessage[];
  enableWebSearch: boolean;
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    throw new Error('OPENROUTER_KEY_MISSING');
  }

  let lastError: unknown = null;

  for (let i = 0; i < params.models.length; i++) {
    const model = params.models[i];
    let emittedChars = 0;
    let fullText = '';
    const collectedSources: SourceLink[] = [];

    const attemptModel = async (withWebSearchTool: boolean): Promise<AiStreamResult> => {
      const bodyPayload: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: params.systemPrompt },
          ...params.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        ],
        stream: true,
      };

      if (withWebSearchTool) {
        bodyPayload.tools = [
          {
            type: 'openrouter:web_search',
            parameters: {
              engine: 'auto',
              max_results: 5,
            },
          },
        ];
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'YuFA',
      };
      if (process.env.APP_URL) {
        headers['HTTP-Referer'] = process.env.APP_URL;
      }

      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        const err = new Error(`OpenRouter API ${response.status}: ${errText.slice(0, 300)}`) as Error & {
          status?: number;
        };
        err.status = response.status;
        throw err;
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('OpenRouter stream unavailable');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const rawJson = line.slice(5).trim();
          if (!rawJson || rawJson === '[DONE]') continue;

          try {
            const evt = JSON.parse(rawJson) as {
              error?: { message?: string; code?: number };
              choices?: Array<{
                delta?: {
                  content?: string;
                  annotations?: OpenRouterAnnotation[];
                };
                message?: {
                  annotations?: OpenRouterAnnotation[];
                };
              }>;
            };

            if (evt.error?.message) {
              const err = new Error(evt.error.message) as Error & { status?: number };
              if (typeof evt.error.code === 'number') err.status = evt.error.code;
              throw err;
            }

            const choice = evt.choices?.[0];
            const deltaText = choice?.delta?.content;
            if (typeof deltaText === 'string' && deltaText.length > 0) {
              emittedChars += deltaText.length;
              fullText += deltaText;
              params.callbacks.onDelta(deltaText);
            }

            collectOpenRouterAnnotations(choice?.delta?.annotations, collectedSources);
            collectOpenRouterAnnotations(choice?.message?.annotations, collectedSources);
          } catch (parseOrStreamErr) {
            if (
              parseOrStreamErr instanceof Error &&
              !(parseOrStreamErr instanceof SyntaxError)
            ) {
              throw parseOrStreamErr;
            }
          }
        }
      }

      const sources = dedupeSources(collectedSources);
      if (params.enableWebSearch && sources.length > 0 && !/###\s*sumber/i.test(fullText)) {
        const suffix =
          '\n\n### Sumber\n' + sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
        fullText += suffix;
        params.callbacks.onDelta(suffix);
      }

      if (!fullText.trim()) {
        throw new Error('Empty OpenRouter response');
      }

      return { fullText, sources };
    };

    try {
      return await attemptModel(params.enableWebSearch);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (
        params.enableWebSearch &&
        status === 400 &&
        emittedChars === 0 &&
        !isQuotaOrRateLimitError(err) &&
        !isUpstreamAuthError(err)
      ) {
        try {
          return await attemptModel(false);
        } catch (innerErr) {
          lastError = innerErr;
        }
      } else {
        lastError = err;
      }

      if (isUpstreamAuthError(lastError)) {
        throw lastError;
      }
      if (i < params.models.length - 1 && emittedChars === 0) {
        await sleep(250 * (i + 1));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error('OpenRouter gagal memproses permintaan.');
}

export async function streamYuFAResponse(params: {
  mode: AiMode;
  level: AiLevelId;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  if (params.mode === 'earth') {
    const earthLevel = (params.level === 2 || params.level === 3 ? params.level : 1) as 1 | 2 | 3;
    const models = SERVER_CONFIG.EARTH_MODELS[earthLevel];
    const tuning = SERVER_CONFIG.TUNING[earthLevel];
    return runGeminiStream({
      models,
      systemPrompt: params.systemPrompt,
      messages: params.messages,
      thinkingLevel: tuning.thinkingLevel,
      useSearch: false,
      callbacks: params.callbacks,
    });
  }

  // YuFA Galaxy 1.2: Primary (OpenRouter) -> Backup (High-Reasoning Fallback)
  const galaxyLevel = (params.level === 5 ? 5 : 4) as 4 | 5;
  const models = SERVER_CONFIG.GALAXY_MODELS[galaxyLevel];

  let hasEmitted = false;
  const trackedCallbacks: StreamCallbacks = {
    onDelta: (text) => {
      hasEmitted = true;
      params.callbacks.onDelta(text);
    },
  };

  try {
    return await runOpenRouterStream({
      models,
      systemPrompt: params.systemPrompt,
      messages: params.messages,
      enableWebSearch: galaxyLevel === 5,
      callbacks: trackedCallbacks,
    });
  } catch (primaryErr) {
    if (hasEmitted) {
      throw primaryErr;
    }
    console.log(
      `[YuFA Galaxy] OpenRouter upstream unavailable, falling back to high-reasoning engine (Level ${galaxyLevel}).`
    );
    try {
      return await runGeminiStream({
        models: SERVER_CONFIG.GALAXY_RESEARCH_FALLBACK_MODELS,
        systemPrompt: params.systemPrompt,
        messages: params.messages,
        thinkingLevel: 'HIGH',
        useSearch: galaxyLevel === 5,
        callbacks: trackedCallbacks,
      });
    } catch (fallbackErr) {
      if (hasEmitted) {
        throw fallbackErr;
      }
      if (isQuotaOrRateLimitError(primaryErr)) throw primaryErr;
      if (isUpstreamAuthError(primaryErr)) throw primaryErr;
      throw fallbackErr;
    }
  }
}
