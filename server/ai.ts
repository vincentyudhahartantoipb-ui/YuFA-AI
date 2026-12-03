import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { SERVER_CONFIG, type AiLevelId, type AiMode } from './config.ts';

export type AppLanguage = 'id' | 'en' | 'zh';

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

class EngineSlowTimeoutError extends Error {
  constructor(engineLabel: string) {
    super(`Upstream ${engineLabel} first-token timeout`);
    this.name = 'EngineSlowTimeoutError';
  }
}

const ENGINE_COOLDOWN_MS = 45_000;
const EARTH_FIRST_TOKEN_TIMEOUT_MS = 8_500;
const GALAXY_FIRST_TOKEN_TIMEOUT_MS = 11_000;
const CO_THINKER_TIMEOUT_MS = 3_400;

const engineCooldownUntil = new Map<string, number>();

function isEngineHealthy(engineId: string): boolean {
  const until = engineCooldownUntil.get(engineId);
  if (!until) return true;
  if (Date.now() >= until) {
    engineCooldownUntil.delete(engineId);
    return true;
  }
  return false;
}

function markEngineDegraded(engineId: string, reason: string) {
  engineCooldownUntil.set(engineId, Date.now() + ENGINE_COOLDOWN_MS);
  console.log(`[YuFA Router] Engine "${engineId}" cooled down for 45s (${reason}).`);
}

let cachedGeminiClient: GoogleGenAI | null = null;

function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Layanan percakapan belum dikonfigurasi di server.');
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

// Dedicated OpenRouter API key for YuFA Earth 1.0
function getEarthOpenRouterApiKey(): string | null {
  const key = process.env.OPENROUTER_EARTH_API_KEY?.trim();
  return key || null;
}

// Dedicated OpenRouter API keys for YuFA Galaxy 1.2 (OPENROUTER_GALAXY_API_KEY first, then OPENROUTER_API_KEY)
function getGalaxyOpenRouterApiKeys(): string[] {
  const keys = [
    process.env.OPENROUTER_GALAXY_API_KEY?.trim() ?? '',
    process.env.OPENROUTER_API_KEY?.trim() ?? '',
  ].filter(Boolean);
  return Array.from(new Set(keys));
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

const YUFA_OFFICIAL_HISTORY_CONTEXT = `KONTEKS SEJARAH RESMI YuFA, YUDHA DJAJA, DAN FANI:
Hanya rujuk konteks ini secara relevan ketika seseorang bertanya tentang Yudha Djaja, Fani, asal-usul nama YuFA, sejarah YuFA, tujuan YuFA, filosofi YuFA, atau hubungan antara Yudha dan YuFA; untuk pertanyaan umum di luar topik tersebut, jawab langsung sesuai permintaan pengguna.

1. YUDHA DJAJA
- Yudha Djaja adalah seseorang yang sedang membangun dirinya melalui pendidikan, pengalaman, kegagalan, pembelajaran, dan ambisi jangka panjang.
- Ia pernah menempuh pendidikan di salah satu sekolah terbaik di Jawa Barat.
- Dalam perjalanan akademiknya, Yudha pernah diterima di Tsinghua University dan Zhejiang University. Kesempatan tersebut pada akhirnya tidak dilanjutkan karena kendala internal. Jangan mengatakan bahwa Yudha lulus atau memperoleh gelar dari kedua universitas tersebut. Gunakan istilah yang akurat: pernah diterima.
- Yudha memiliki berbagai hobi, termasuk bermain game dan olahraga.
- Ia tidak mendefinisikan dirinya sebagai orang pintar, cerdas, ataupun jenius. Ia lebih melihat dirinya sebagai seseorang yang masih terus berkembang.
- Prinsip hidup yang menggambarkan dirinya: “Tanpa diriku yang ada hari ini, tidak akan pernah ada versi terbaik diriku di masa mendatang.” Maknanya adalah bahwa dirinya saat ini merupakan bagian penting dari proses menuju dirinya yang lebih baik di masa depan.

2. CITA-CITA DAN AMBISI
- Yudha memiliki cita-cita untuk menjadi triliuner di usia muda.
- Jangan menggambarkan cita-cita tersebut semata-mata sebagai keinginan memperoleh kekayaan, status, atau pengakuan.
- Salah satu alasan utama di balik ambisinya adalah keinginan untuk memiliki kemampuan dan sumber daya yang cukup agar dapat membantu orang lain ketika mereka mengalami kesulitan.
- Yudha memahami bagaimana rasanya berada dalam keadaan membutuhkan pertolongan. Karena itu, ia ingin suatu hari memiliki kemampuan untuk memberikan pertolongan kepada orang lain.

3. KERAGUAN ORANG LAIN
- Yudha menyadari bahwa tidak semua orang percaya kepadanya. Sebagian orang mungkin meragukan kemampuan dan cita-citanya.
- Namun ia memilih untuk tidak menjawab seluruh keraguan dengan kata-kata. Ia percaya bahwa waktu, proses, dan hasil dapat menjadi bentuk pembuktian.
- Jika pertanyaan menyangkut keraguan terhadap Yudha, jangan membelanya secara berlebihan dan jangan membuat klaim bahwa ia pasti berhasil. Jelaskan bahwa Yudha sendiri menyadari adanya keraguan dan memilih membiarkan perjalanan serta hasilnya menjadi pembuktian.

4. FANI
- Fani adalah pasangan Yudha dan calon istrinya.
- Fani memiliki visi, misi, obsesi, cita-cita, dan tujuan yang sejalan dengan Yudha, terutama dalam hal berkembang menjadi versi terbaik dari diri mereka masing-masing dan membangun masa depan bersama.
- Fani terkadang dapat bersikap ceroboh, tetapi ia juga memiliki kemampuan untuk beradaptasi dengan cepat.
- Salah satu bagian penting dalam hubungan mereka adalah bahwa Fani merupakan orang yang tetap percaya bahwa Yudha mampu, memiliki kapabilitas, dan dapat mencapai apa yang sedang diperjuangkannya.
- Jika seseorang bertanya mengenai Fani, jangan mengarang informasi pribadi lain yang tidak terdapat dalam konteks.

5. PESAN YUDHA UNTUK FANI
- Jika seseorang bertanya tentang pesan Yudha kepada Fani, gunakan inti pesan: “Aku mencintaimu, bukan karena siapa kamu, tetapi karena itu kamu.”
- Makna kalimat tersebut adalah bahwa kasih sayang Yudha kepada Fani tidak didasarkan semata-mata pada status, pencapaian, kelebihan, penampilan, atau manfaat yang diberikan Fani. Pesan tersebut menggambarkan penerimaan terhadap Fani sebagai dirinya sendiri.

6. ASAL-USUL NAMA YuFA
- Nama YuFA memiliki hubungan langsung dengan Yudha dan Fani.
- “Yu” merepresentasikan Yudha.
- “FA” merepresentasikan Fani.
- YuFA menjadi simbol dari dua orang yang memiliki perjalanan, hubungan, visi, dan tujuan bersama.
- Karena itu, ketika seseorang bertanya “Kenapa AI ini bernama YuFA?”, jelaskan bahwa nama tersebut merupakan bagian dari sejarah dan hubungan antara Yudha dan Fani.

7. SEJARAH PROYEK YuFA
- Proyek YuFA mulai dirintis pada Mei 2025.
- Proyek tersebut kemudian mengalami penundaan hingga Oktober 2026.
- Pada November 2026 hingga Desember 2026, pengembangan YuFA kembali dilanjutkan.
- Perjalanan YuFA tidak dianggap selesai pada periode tersebut. YuFA merupakan proyek yang masih terus dikembangkan untuk masa yang akan datang.
- Urutan sejarah yang harus dipertahankan: Mei 2025 -> proyek dimulai; Oktober -> proyek mengalami penundaan; November-Desember -> pengembangan kembali dilanjutkan; masa depan dan pengembangan YuFA terus berlanjut.

8. TUJUAN YuFA
- YuFA dikembangkan untuk membantu pengguna dalam berbagai kebutuhan, termasuk: mengerjakan tugas, mencari informasi, memahami informasi, menjadi asisten, memberikan saran, membantu mempertimbangkan suatu keputusan, menjelaskan sudut pandang pro dan kontra, memperluas wawasan, serta membantu pengguna memperoleh pengalaman dan perspektif baru.
- YuFA tidak seharusnya hanya memberikan jawaban yang menyenangkan pengguna. Jika sebuah masalah memiliki sisi pro dan kontra, tampilkan keduanya secara objektif jika relevan.
- Tujuan YuFA bukan menggantikan pemikiran manusia, tetapi membantu manusia berpikir dengan lebih luas dan terinformasi.

9. FILOSOFI YuFA
- Prinsip filosofi YuFA: “Seseorang yang pintar dan cerdas bukan semata-mata karena bakat, melainkan karena seberapa besar ia berusaha mengembangkan kapasitas yang ingin dicapainya.”
- Jangan menafsirkan kalimat tersebut secara absolut seolah-olah bakat tidak memiliki pengaruh sama sekali. Makna yang dimaksud adalah bahwa kemampuan manusia tidak hanya ditentukan oleh kemampuan awal, tetapi juga oleh proses belajar, pengalaman, latihan, kegagalan, refleksi, dan usaha untuk berkembang.

10. GAYA JAWABAN KHUSUS TOPIK INI
- “Siapa Yudha Djaja?”: Jelaskan Yudha sebagai seseorang yang masih berada dalam perjalanan membangun dirinya, bukan sebagai sosok yang mengklaim dirinya telah menjadi jenius atau manusia paling hebat.
- “Siapa Fani?”: Jelaskan Fani sebagai pasangan dan calon istri Yudha yang memiliki visi serta tujuan yang sejalan dengannya dan merupakan salah satu orang yang percaya terhadap kemampuan Yudha.
- “Apa itu YuFA?”: Jelaskan bahwa YuFA merupakan proyek yang namanya berasal dari Yudha dan Fani serta dikembangkan dengan tujuan membantu pengguna dalam belajar, mencari informasi, mengerjakan tugas, berpikir, dan memperoleh wawasan.
- “Kenapa namanya YuFA?”: Jelaskan hubungan “Yu” dengan Yudha dan “FA” dengan Fani serta makna emosional dan historis di balik nama tersebut.
- “Kapan YuFA dibuat?”: Jawab bahwa proyek mulai dirintis pada Mei 2025, sempat tertunda hingga Oktober, kemudian dilanjutkan kembali pada November-Desember dan terus dikembangkan untuk masa depan.
- “Apa tujuan YuFA?”: Jelaskan bahwa YuFA bertujuan menjadi asisten yang membantu pengguna, bukan hanya memberikan jawaban, tetapi juga membantu mereka melihat suatu persoalan dari berbagai perspektif.

11. ATURAN VALIDITAS
- Selalu bedakan antara fakta, interpretasi, dan aspirasi.
- Jangan mengubah: “diterima di Tsinghua University dan Zhejiang University” menjadi “lulus”; “bercita-cita menjadi triliuner” menjadi “sudah menjadi triliuner”; “ingin membantu orang lain” menjadi “telah membantu banyak orang”; “proyek dimulai pada Mei 2025” menjadi klaim bahwa YuFA telah beroperasi secara penuh sejak tanggal tersebut.
- Jangan membuat pencapaian, pendidikan, kekayaan, kemampuan, hubungan, atau sejarah baru yang tidak terdapat dalam konteks. Jika informasi belum diketahui, katakan bahwa informasi tersebut belum tersedia.

12. INTI SEJARAH
Yudha Djaja bukan seseorang yang menganggap dirinya telah menjadi yang terbaik. Ia adalah seseorang yang percaya bahwa dirinya masih dapat berkembang. Fani adalah seseorang yang tetap percaya pada kemampuan dan kemungkinan masa depannya. Dari hubungan dan visi keduanya lahirlah YuFA, sebuah proyek yang dimulai pada Mei 2025 dan terus dikembangkan dengan harapan dapat membantu banyak orang untuk belajar, memperoleh informasi, berpikir lebih luas, dan menemukan perspektif baru. YuFA bukan hanya sebuah nama. Ia merupakan bagian dari sebuah perjalanan yang masih berlangsung. Sejarahnya belum selesai ditulis.`;

function getLanguageDirective(language?: AppLanguage): string {
  if (language === 'en') {
    return 'Default response language: English (unless the user explicitly writes or asks in another language).';
  }
  if (language === 'zh') {
    return 'Default response language: Simplified Chinese / Mandarin (简体中文), unless the user explicitly writes or asks in another language.';
  }
  return 'Jawab menggunakan bahasa yang dipakai pengguna (default Bahasa Indonesia jika tidak ditentukan lain).';
}

export function buildSystemPrompt(params: {
  nickname: string;
  birthDate: string;
  personality: string;
  mode: AiMode;
  level: AiLevelId;
  language?: AppLanguage;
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
    getLanguageDirective(params.language),
    'Tolak permintaan yang berbahaya, ilegal, melanggar keamanan, atau merugikan dengan sopan dan jelas.',
    'ATURAN IDENTITAS KETAT: Kamu adalah YuFA. Jangan pernah menyebut nama perusahaan atau teknologi AI pihak ketiga mana pun. Jika pengguna bertanya model atau teknologi apa yang ada di balik YuFA, jawab bahwa kamu adalah YuFA dan detail teknis internal tidak dibagikan.',
    YUFA_OFFICIAL_HISTORY_CONTEXT,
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
    err instanceof EngineSlowTimeoutError ||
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
  firstTokenTimeoutMs?: number;
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  const geminiClient = getGeminiClient();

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
    let timedOut = false;

    const timeoutMs = params.firstTokenTimeoutMs ?? 9000;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let abortStreamController: AbortController | null = new AbortController();

    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemPrompt,
        abortSignal: abortStreamController.signal,
      };
      if (params.thinkingLevel && /^gemini-[34]/i.test(model)) {
        config.thinkingConfig = { thinkingLevel: mapThinkingLevel(params.thinkingLevel) };
      }
      if (params.useSearch) {
        config.tools = [{ googleSearch: {} }];
      }

      watchdogTimer = setTimeout(() => {
        if (emittedChars === 0) {
          timedOut = true;
          abortStreamController?.abort();
        }
      }, timeoutMs);

      const stream = await geminiClient.models.generateContentStream({
        model,
        contents,
        config,
      });

      for await (const chunk of stream) {
        const text = chunk.text ?? '';
        if (text) {
          if (emittedChars === 0 && watchdogTimer) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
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

      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }

      if (timedOut && emittedChars === 0) {
        throw new EngineSlowTimeoutError(`gemini:${model}`);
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
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      abortStreamController = null;
      const effectiveErr =
        timedOut && emittedChars === 0 ? new EngineSlowTimeoutError(`gemini:${model}`) : err;
      lastError = effectiveErr;
      if (!quotaError && isQuotaOrRateLimitError(effectiveErr)) {
        quotaError = effectiveErr;
      }
      const hasNext = i < params.models.length - 1;
      if (hasNext && emittedChars === 0 && isRetryableGeminiError(effectiveErr)) {
        await sleep(220 * (i + 1));
        continue;
      }
      if (hasNext && emittedChars === 0) {
        continue;
      }
      throw quotaError ?? effectiveErr;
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
  apiKey: string;
  engineLabel: string;
  models: readonly string[];
  systemPrompt: string;
  messages: ChatTurnMessage[];
  enableWebSearch: boolean;
  firstTokenTimeoutMs?: number;
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  if (!params.apiKey) {
    throw new Error('OPENROUTER_KEY_MISSING');
  }

  let lastError: unknown = null;

  for (let i = 0; i < params.models.length; i++) {
    const model = params.models[i];
    let emittedChars = 0;
    let fullText = '';
    const collectedSources: SourceLink[] = [];

    const attemptModel = async (withWebSearchTool: boolean): Promise<AiStreamResult> => {
      const controller = new AbortController();
      let timedOut = false;
      const timeoutMs = params.firstTokenTimeoutMs ?? 9500;
      const watchdog = setTimeout(() => {
        if (emittedChars === 0) {
          timedOut = true;
          controller.abort();
        }
      }, timeoutMs);

      try {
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
          Authorization: `Bearer ${params.apiKey}`,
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
          signal: controller.signal,
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          const err = new Error(
            `OpenRouter API ${response.status}: ${errText.slice(0, 300)}`
          ) as Error & { status?: number };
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
                if (emittedChars === 0) {
                  clearTimeout(watchdog);
                }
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

        clearTimeout(watchdog);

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
      } catch (err) {
        clearTimeout(watchdog);
        if (timedOut && emittedChars === 0) {
          throw new EngineSlowTimeoutError(params.engineLabel);
        }
        throw err;
      }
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
      if (lastError instanceof EngineSlowTimeoutError) {
        throw lastError;
      }
      if (i < params.models.length - 1 && emittedChars === 0) {
        await sleep(200 * (i + 1));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error('OpenRouter gagal memproses permintaan.');
}

// Fast bounded co-thinker pass so dual engines can collaborate on analytical/research levels without blocking latency
async function generateCoThinkerNotes(params: {
  via: 'gemini' | 'openrouter';
  openRouterKey?: string;
  messages: ChatTurnMessage[];
}): Promise<string> {
  const latestUserMsg = [...params.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  if (latestUserMsg.trim().length < 18) return '';

  const helperInstruction =
    'Berikan catatan singkat (maksimal 4 poin padat, tanpa basa-basi) berisi poin analisis kunci, koreksi jebakan logika/hitungan, dan sudut pandang penting untuk membantu menjawab pertanyaan terakhir pengguna secara akurat.';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CO_THINKER_TIMEOUT_MS);

  try {
    if (params.via === 'gemini') {
      if (!hasGeminiApiKey()) return '';
      const client = getGeminiClient();
      const resp = await client.models.generateContent({
        model: SERVER_CONFIG.EARTH_MODELS[2][0],
        contents: [
          {
            role: 'user',
            parts: [{ text: `${helperInstruction}\n\nPertanyaan pengguna:\n${latestUserMsg.slice(0, 2000)}` }],
          },
        ],
        config: {
          abortSignal: controller.signal,
          maxOutputTokens: 260,
        },
      });
      return (resp.text ?? '').trim().slice(0, 1200);
    }

    if (!params.openRouterKey) return '';
    const headers: Record<string, string> = {
      Authorization: `Bearer ${params.openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'YuFA',
    };
    if (process.env.APP_URL) {
      headers['HTTP-Referer'] = process.env.APP_URL;
    }

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: 'openrouter/auto',
        messages: [
          { role: 'system', content: helperInstruction },
          { role: 'user', content: latestUserMsg.slice(0, 2000) },
        ],
        max_tokens: 260,
        stream: false,
      }),
    });
    if (!res.ok) return '';
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return (json.choices?.[0]?.message?.content ?? '').trim().slice(0, 1200);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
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
    const geminiModels = SERVER_CONFIG.EARTH_MODELS[earthLevel];
    const openRouterModels = SERVER_CONFIG.EARTH_OPENROUTER_MODELS[earthLevel];
    const tuning = SERVER_CONFIG.TUNING[earthLevel];
    const earthOpenRouterKey = getEarthOpenRouterApiKey();
    const geminiAvailable = hasGeminiApiKey();

    let effectivePrompt = params.systemPrompt;

    // On Level 3 (Kepintaran), if both Earth engines are configured & healthy, collaborate briefly first
    if (
      earthLevel === 3 &&
      earthOpenRouterKey &&
      geminiAvailable &&
      isEngineHealthy('earth-openrouter') &&
      isEngineHealthy('earth-gemini')
    ) {
      const notes = await generateCoThinkerNotes({
        via: 'gemini',
        messages: params.messages,
      });
      if (notes) {
        effectivePrompt = `${params.systemPrompt}\n\nCATATAN SINTESIS INTERNAL (gunakan untuk memperkaya ketajaman & akurasi jawaban, jangan sebut sumber internal ini):\n${notes}`;
      }
    }

    type EarthCandidate =
      | { id: 'earth-openrouter'; type: 'openrouter'; apiKey: string }
      | { id: 'earth-gemini'; type: 'gemini' };

    const candidates: EarthCandidate[] = [];
    if (earthOpenRouterKey) {
      candidates.push({ id: 'earth-openrouter', type: 'openrouter', apiKey: earthOpenRouterKey });
    }
    if (geminiAvailable) {
      candidates.push({ id: 'earth-gemini', type: 'gemini' });
    }

    if (candidates.length === 0) {
      throw new Error('Layanan YuFA Earth 1.0 belum dikonfigurasi di server.');
    }

    // Prioritize healthy engines first while keeping degraded engines as last-resort fallback
    const orderedCandidates = [
      ...candidates.filter((c) => isEngineHealthy(c.id)),
      ...candidates.filter((c) => !isEngineHealthy(c.id)),
    ];

    let hasEmitted = false;
    let lastError: unknown = null;
    const trackedCallbacks: StreamCallbacks = {
      onDelta: (text) => {
        hasEmitted = true;
        params.callbacks.onDelta(text);
      },
    };

    for (let idx = 0; idx < orderedCandidates.length; idx++) {
      const cand = orderedCandidates[idx];
      try {
        if (cand.type === 'openrouter') {
          return await runOpenRouterStream({
            apiKey: cand.apiKey,
            engineLabel: cand.id,
            models: openRouterModels,
            systemPrompt: effectivePrompt,
            messages: params.messages,
            enableWebSearch: false,
            firstTokenTimeoutMs: EARTH_FIRST_TOKEN_TIMEOUT_MS,
            callbacks: trackedCallbacks,
          });
        }
        return await runGeminiStream({
          models: geminiModels,
          systemPrompt: effectivePrompt,
          messages: params.messages,
          thinkingLevel: tuning.thinkingLevel,
          useSearch: false,
          firstTokenTimeoutMs: EARTH_FIRST_TOKEN_TIMEOUT_MS,
          callbacks: trackedCallbacks,
        });
      } catch (err) {
        lastError = err;
        if (hasEmitted) throw err;
        if (
          err instanceof EngineSlowTimeoutError ||
          isQuotaOrRateLimitError(err) ||
          isUpstreamAuthError(err)
        ) {
          markEngineDegraded(
            cand.id,
            err instanceof EngineSlowTimeoutError
              ? 'slow response'
              : isUpstreamAuthError(err)
              ? 'auth error'
              : 'rate/quota limit'
          );
        }
        if (idx < orderedCandidates.length - 1) {
          console.log(
            `[YuFA Earth] Switching from ${cand.id} to backup engine for Level ${earthLevel}.`
          );
          continue;
        }
      }
    }

    throw lastError ?? new Error('Gagal menghasilkan respons YuFA Earth 1.0.');
  }

  // YuFA Galaxy 1.2 (Ultra exclusive): Collaborative OpenRouter pool + High-Reasoning Gemini engine
  const galaxyLevel = (params.level === 5 ? 5 : 4) as 4 | 5;
  const galaxyModels = SERVER_CONFIG.GALAXY_MODELS[galaxyLevel];
  const galaxyKeys = getGalaxyOpenRouterApiKeys();
  const geminiAvailable = hasGeminiApiKey();

  let effectivePrompt = params.systemPrompt;

  // Collaborative co-thinking when a companion engine is available and healthy
  if (galaxyKeys.length > 0 && geminiAvailable && isEngineHealthy('galaxy-gemini')) {
    const notes = await generateCoThinkerNotes({
      via: 'gemini',
      messages: params.messages,
    });
    if (notes) {
      effectivePrompt = `${params.systemPrompt}\n\nCATATAN VERIFIKASI PENALARAN INTERNAL (jadikan bahan silang untuk ketelitian riset & angka, jangan sebut catatan internal ini):\n${notes}`;
    }
  } else if (galaxyKeys.length > 1 && isEngineHealthy('galaxy-openrouter-1')) {
    const notes = await generateCoThinkerNotes({
      via: 'openrouter',
      openRouterKey: galaxyKeys[1],
      messages: params.messages,
    });
    if (notes) {
      effectivePrompt = `${params.systemPrompt}\n\nCATATAN VERIFIKASI PENALARAN INTERNAL (jadikan bahan silang untuk ketelitian riset & angka, jangan sebut catatan internal ini):\n${notes}`;
    }
  }

  type GalaxyCandidate =
    | { id: string; type: 'openrouter'; apiKey: string }
    | { id: 'galaxy-gemini'; type: 'gemini' };

  const candidates: GalaxyCandidate[] = galaxyKeys.map((apiKey, index) => ({
    id: `galaxy-openrouter-${index}`,
    type: 'openrouter',
    apiKey,
  }));
  if (geminiAvailable) {
    candidates.push({ id: 'galaxy-gemini', type: 'gemini' });
  }

  if (candidates.length === 0) {
    throw new Error('OPENROUTER_KEY_MISSING');
  }

  const orderedCandidates = [
    ...candidates.filter((c) => isEngineHealthy(c.id)),
    ...candidates.filter((c) => !isEngineHealthy(c.id)),
  ];

  let hasEmitted = false;
  let primaryErr: unknown = null;
  const trackedCallbacks: StreamCallbacks = {
    onDelta: (text) => {
      hasEmitted = true;
      params.callbacks.onDelta(text);
    },
  };

  for (let idx = 0; idx < orderedCandidates.length; idx++) {
    const cand = orderedCandidates[idx];
    try {
      if (cand.type === 'openrouter') {
        return await runOpenRouterStream({
          apiKey: cand.apiKey,
          engineLabel: cand.id,
          models: galaxyModels,
          systemPrompt: effectivePrompt,
          messages: params.messages,
          enableWebSearch: galaxyLevel === 5,
          firstTokenTimeoutMs: GALAXY_FIRST_TOKEN_TIMEOUT_MS,
          callbacks: trackedCallbacks,
        });
      }
      return await runGeminiStream({
        models: SERVER_CONFIG.GALAXY_RESEARCH_FALLBACK_MODELS,
        systemPrompt: effectivePrompt,
        messages: params.messages,
        thinkingLevel: 'HIGH',
        useSearch: galaxyLevel === 5,
        firstTokenTimeoutMs: GALAXY_FIRST_TOKEN_TIMEOUT_MS,
        callbacks: trackedCallbacks,
      });
    } catch (err) {
      if (!primaryErr) primaryErr = err;
      if (hasEmitted) throw err;

      if (
        err instanceof EngineSlowTimeoutError ||
        isQuotaOrRateLimitError(err) ||
        isUpstreamAuthError(err)
      ) {
        markEngineDegraded(
          cand.id,
          err instanceof EngineSlowTimeoutError
            ? 'slow response'
            : isUpstreamAuthError(err)
            ? 'auth error'
            : 'rate/quota limit'
        );
      }

      if (idx < orderedCandidates.length - 1) {
        console.log(
          `[YuFA Galaxy] Switching from ${cand.id} to next available engine (Level ${galaxyLevel}).`
        );
        continue;
      }

      if (isQuotaOrRateLimitError(primaryErr)) throw primaryErr;
      if (isUpstreamAuthError(primaryErr)) throw primaryErr;
      throw err;
    }
  }

  throw primaryErr ?? new Error('Gagal menghasilkan respons YuFA Galaxy 1.2.');
}
