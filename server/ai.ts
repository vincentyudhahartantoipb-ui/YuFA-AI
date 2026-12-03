import crypto from 'crypto';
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

class PartialStreamError extends Error {
  partialText: string;
  partialSources: SourceLink[];
  constructor(message: string, partialText: string, partialSources: SourceLink[]) {
    super(message);
    this.name = 'PartialStreamError';
    this.partialText = partialText;
    this.partialSources = partialSources;
  }
}

interface InternalStreamResult extends AiStreamResult {
  completedCleanly: boolean;
  finishReason: string | null;
}

const ENGINE_COOLDOWN_MS = 45_000;
const EARTH_FIRST_TOKEN_TIMEOUT_MS = 10_000;
const GALAXY_FIRST_TOKEN_TIMEOUT_MS = 12_500;
const STREAM_CHUNK_IDLE_TIMEOUT_MS = 25_000;
const EARTH_CO_THINKER_TIMEOUT_MS = 5_000;
const GALAXY_L4_CO_THINKER_TIMEOUT_MS = 6_500;
const GALAXY_L5_CO_THINKER_TIMEOUT_MS = 9_500;
const MAX_CONTINUATION_PASSES = 2;

const engineCooldownUntil = new Map<string, number>();

function getCooldownKey(type: 'gemini' | 'openrouter', apiKey?: string): string {
  if (type === 'gemini') return 'gemini';
  const digest = crypto.createHash('sha256').update(apiKey ?? '').digest('hex').slice(0, 12);
  return `openrouter:${digest}`;
}

function isEngineHealthy(cooldownKey: string): boolean {
  const until = engineCooldownUntil.get(cooldownKey);
  if (!until) return true;
  if (Date.now() >= until) {
    engineCooldownUntil.delete(cooldownKey);
    return true;
  }
  return false;
}

function markEngineDegraded(cooldownKey: string, engineId: string, reason: string) {
  engineCooldownUntil.set(cooldownKey, Date.now() + ENGINE_COOLDOWN_MS);
  console.log(`[YuFA Router] Brain "${engineId}" cooled down for 45s (${reason}).`);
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

function splitMultiKeys(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\r\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

// Dedicated OpenRouter API key for YuFA Earth 1.0 (never pulls Galaxy keys)
function getEarthOpenRouterApiKey(): string | null {
  const key =
    process.env.OPEN_ROUTER_EARTH?.trim() ||
    process.env.OPENROUTER_EARTH_API_KEY?.trim() ||
    process.env['OPEN ROUTER- Earth']?.trim() ||
    process.env['OPEN ROUTER-Earth']?.trim();
  return key || null;
}

// Galaxy Brain 1 key (OPEN_ROUTER_GALAXY_1, with legacy fallback if only single Galaxy secret exists)
function getGalaxyPrimaryOpenRouterKey(): string | null {
  const candidates = [
    ...splitMultiKeys(process.env.OPEN_ROUTER_GALAXY_1),
    ...splitMultiKeys(process.env.OPEN_ROUTER_GALAXY),
    ...splitMultiKeys(process.env['OPEN ROUTER-Galaxy']),
    ...splitMultiKeys(process.env['OPEN ROUTER- Galaxy']),
    ...splitMultiKeys(process.env.OPENROUTER_GALAXY_API_KEY),
    ...splitMultiKeys(process.env.OPENROUTER_API_KEY),
  ];
  return candidates[0] ?? null;
}

// Galaxy Brain 2 key (exclusive to Level 5 Research Mendalam)
function getGalaxyResearchOpenRouterKey(): string | null {
  const fromDedicated = splitMultiKeys(process.env.OPEN_ROUTER_GALAXY_2)[0];
  if (fromDedicated) return fromDedicated;

  // Support multi-key comma/newline lists in OPEN_ROUTER_GALAXY or legacy pairs
  const pooled = [
    ...splitMultiKeys(process.env.OPEN_ROUTER_GALAXY),
    ...splitMultiKeys(process.env['OPEN ROUTER-Galaxy']),
    ...splitMultiKeys(process.env['OPEN ROUTER- Galaxy']),
    ...splitMultiKeys(process.env.OPENROUTER_GALAXY_API_KEY),
    ...splitMultiKeys(process.env.OPENROUTER_API_KEY),
  ];
  const brain1 = getGalaxyPrimaryOpenRouterKey();
  return pooled.find((k) => k && k !== brain1) ?? null;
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
    return 'Default response language: English (unless the user explicitly writes or asks in another language). Keep the language consistent without mixing unrequested foreign scripts, and always complete every sentence and explanation thoroughly.';
  }
  if (language === 'zh') {
    return 'Default response language: Simplified Chinese / Mandarin (简体中文), unless the user explicitly writes or asks in another language. Always complete every sentence and explanation thoroughly.';
  }
  return 'Jawab menggunakan bahasa yang dipakai pengguna (default Bahasa Indonesia yang alami jika tidak ditentukan lain). Jangan mencampur aksara atau bahasa asing yang tidak relevan, dan selalu selesaikan seluruh kalimat serta penjelasan hingga tuntas.';
}

function getAdaptationDirective(params: {
  adaptationEnabled?: boolean;
  adaptationLevel?: string;
  adaptationStyle?: string;
  adaptationFocus?: string;
  learnFromChat?: boolean;
}): string {
  if (params.adaptationEnabled === false) {
    return 'ADAPTASI CHAT DINONAKTIFKAN: Berikan jawaban netral dan standar tanpa menyesuaikan gaya personal tambahan.';
  }

  const levelMap: Record<string, string> = {
    light:
      'Tingkat Adaptasi Ringan: terapkan penyesuaian halus pada sapaan dan kejelasan tanpa mengubah gaya dasar secara drastis.',
    medium:
      'Tingkat Adaptasi Menengah: selaraskan gaya penjelasan, contoh, dan alur diskusi secara seimbang mengikuti kebiasaan pengguna.',
    deep:
      'Tingkat Adaptasi Mendalam: bangun kesinambungan konteks yang kuat terhadap preferensi berpikir, gaya kerja, dan pola komunikasi pengguna.',
  };

  const styleMap: Record<string, string> = {
    balanced:
      'Gaya adaptasi seimbang: sesuaikan ritme, kedalaman, dan kejelasan secara natural mengikuti kebutuhan pengguna.',
    empathetic:
      'Gaya adaptasi hangat & akrab: bangun komunikasi yang personal, suportif, dan terasa mengenal pengguna dengan baik.',
    concise:
      'Gaya adaptasi ringkas & to-the-point: prioritaskan poin inti yang padat, cepat dipindai, dan minim basa-basi.',
    analytical:
      'Gaya adaptasi analitis & terstruktur: urai argumen secara logis, sistematis, dan terperinci langkah demi langkah.',
    creative:
      'Gaya adaptasi eksploratif & inspiratif: perkaya jawaban dengan analogi segar, sudut pandang baru, dan ide kreatif.',
  };

  const parts: string[] = [
    'ADAPTASI CHAT PENGGUNA & AI:',
    levelMap[params.adaptationLevel ?? 'medium'] ?? levelMap.medium,
    styleMap[params.adaptationStyle ?? 'balanced'] ?? styleMap.balanced,
  ];

  const focus = params.adaptationFocus?.trim();
  if (focus) {
    parts.push(`Konteks pengenalan pengguna yang harus diingat & disesuaikan: ${focus}`);
  }

  if (params.learnFromChat !== false) {
    parts.push(
      'Adaptasi sesi aktif: pelajari pola bahasa, tingkat pemahaman, dan tujuan pengguna dari riwayat chat pada sesi ini agar respons berikutnya semakin selaras dan relevan.'
    );
  }

  return parts.join(' ');
}

export function buildSystemPrompt(params: {
  nickname: string;
  fullName?: string;
  birthDate: string;
  personality: string;
  mode: AiMode;
  level: AiLevelId;
  language?: AppLanguage;
  adaptationEnabled?: boolean;
  adaptationLevel?: string;
  adaptationStyle?: string;
  adaptationFocus?: string;
  learnFromChat?: boolean;
  memoryEnabled?: boolean;
  sensitiveMemoryEnabled?: boolean;
  memories?: Array<{ text: string; sensitive: boolean }>;
  reminders?: { enabled: boolean; intervalMinutes: number; dailyTime: string; note: string };
}): string {
  const nickname = params.nickname.trim() || 'Teman';
  const personality = params.personality.trim() || 'Ramah, jelas, dan membantu';
  const age = calculateAgeYears(params.birthDate);
  const isMinor = age !== null && age < SERVER_CONFIG.LIMITS.MIN_ADULT_AGE;
  const tuning = SERVER_CONFIG.TUNING[params.level];

  const lines: string[] = [
    'Kamu adalah YuFA, asisten percakapan universal yang cerdas, ramah, dan dapat diandalkan.',
    `Selalu panggil pengguna dengan nama panggilan "${nickname}" secara natural saat relevan.${
      params.fullName?.trim() ? ` (Nama lengkap pengguna: ${params.fullName.trim()})` : ''
    }`,
    `Preferensi gaya interaksi pengguna: ${personality}.`,
    getAdaptationDirective({
      adaptationEnabled: params.adaptationEnabled,
      adaptationLevel: params.adaptationLevel,
      adaptationStyle: params.adaptationStyle,
      adaptationFocus: params.adaptationFocus,
      learnFromChat: params.learnFromChat,
    }),
    getLanguageDirective(params.language),
    'Tolak permintaan yang berbahaya, ilegal, melanggar keamanan, atau merugikan dengan sopan dan jelas.',
    'ATURAN IDENTITAS KETAT: Kamu adalah YuFA. Jangan pernah menyebut nama perusahaan atau teknologi AI pihak ketiga mana pun. Jika pengguna bertanya model atau teknologi apa yang ada di balik YuFA, jawab bahwa kamu adalah YuFA dan detail teknis internal tidak dibagikan.',
    YUFA_OFFICIAL_HISTORY_CONTEXT,
    tuning.depthDirective,
  ];

  if (params.memoryEnabled !== false && Array.isArray(params.memories) && params.memories.length > 0) {
    const usableMemories = params.memories
      .filter((m) => (params.sensitiveMemoryEnabled !== false ? true : !m.sensitive))
      .map((m) => `- ${m.text}`);
    if (usableMemories.length > 0) {
      lines.push(
        `MEMORI RINGKAS PENGGUNA (gunakan secara natural jika relevan tanpa terkesan memaksakan):\n${usableMemories.join('\n')}`
      );
    }
  }

  if (params.reminders?.enabled) {
    const remNote = params.reminders.note?.trim()
      ? ` Catatan pengguna: "${params.reminders.note.trim()}".`
      : '';
    const remTime = params.reminders.dailyTime ? ` (jadwal harian pukul ${params.reminders.dailyTime})` : '';
    lines.push(
      `PENGINGAT & WAKTU ISTIRAHAT PENGGUNA AKTIF: Pengguna mengaktifkan pengingat istirahat tiap ${params.reminders.intervalMinutes} menit${remTime}.${remNote} Jika pengguna tampak bekerja larut, kelelahan, atau meminta pengingat, selipkan pengingat singkat yang sopan di akhir jawaban.`
    );
  }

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
  suppressAutoSourcesSection?: boolean;
  firstTokenTimeoutMs?: number;
  callbacks: StreamCallbacks;
}): Promise<InternalStreamResult> {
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
    let lastFinishReason: string | null = null;
    let timedOut = false;
    let chunkIdleTimedOut = false;

    const firstTimeoutMs = params.firstTokenTimeoutMs ?? 10_000;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let abortStreamController: AbortController | null = new AbortController();

    const clearWatchdog = () => {
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const armChunkIdleWatchdog = () => {
      clearWatchdog();
      watchdogTimer = setTimeout(() => {
        chunkIdleTimedOut = true;
        abortStreamController?.abort();
      }, STREAM_CHUNK_IDLE_TIMEOUT_MS);
    };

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
      }, firstTimeoutMs);

      const stream = await geminiClient.models.generateContentStream({
        model,
        contents,
        config,
      });

      for await (const chunk of stream) {
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) {
          lastFinishReason = String(candidate.finishReason);
        }

        const text = chunk.text ?? '';
        if (text) {
          emittedChars += text.length;
          fullText += text;
          params.callbacks.onDelta(text);
          armChunkIdleWatchdog();
        }

        const chunks = candidate?.groundingMetadata?.groundingChunks;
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

      clearWatchdog();

      if (timedOut && emittedChars === 0) {
        throw new EngineSlowTimeoutError(`gemini:${model}`);
      }

      const sources = dedupeSources(collectedSources);
      const normalizedFinish = (lastFinishReason ?? '').toUpperCase();

      if (!fullText.trim()) {
        throw new Error(`Empty model response (${normalizedFinish || 'NO_FINISH_REASON'})`);
      }

      if (
        params.useSearch &&
        !params.suppressAutoSourcesSection &&
        sources.length > 0 &&
        !/###\s*sumber/i.test(fullText)
      ) {
        const suffix =
          '\n\n### Sumber\n' + sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
        fullText += suffix;
        params.callbacks.onDelta(suffix);
      }

      const completedCleanly = normalizedFinish === 'STOP' && !chunkIdleTimedOut;

      return {
        fullText,
        sources,
        completedCleanly,
        finishReason: lastFinishReason,
      };
    } catch (err) {
      clearWatchdog();
      abortStreamController = null;
      const effectiveErr =
        timedOut && emittedChars === 0 ? new EngineSlowTimeoutError(`gemini:${model}`) : err;
      lastError = effectiveErr;
      if (!quotaError && isQuotaOrRateLimitError(effectiveErr)) {
        quotaError = effectiveErr;
      }

      if (emittedChars > 0) {
        throw new PartialStreamError(
          effectiveErr instanceof Error ? effectiveErr.message : 'Stream interrupted mid-response',
          fullText,
          dedupeSources(collectedSources)
        );
      }

      const hasNext = i < params.models.length - 1;
      if (hasNext && isRetryableGeminiError(effectiveErr)) {
        await sleep(220 * (i + 1));
        continue;
      }
      if (hasNext) {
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
  suppressAutoSourcesSection?: boolean;
  firstTokenTimeoutMs?: number;
  callbacks: StreamCallbacks;
}): Promise<InternalStreamResult> {
  if (!params.apiKey) {
    throw new Error('OPENROUTER_KEY_MISSING');
  }

  let lastError: unknown = null;

  for (let i = 0; i < params.models.length; i++) {
    const model = params.models[i];
    let emittedChars = 0;
    let fullText = '';
    const collectedSources: SourceLink[] = [];

    const attemptModel = async (
      withWebSearchTool: boolean,
      maxTokens?: number
    ): Promise<InternalStreamResult> => {
      const controller = new AbortController();
      let timedOut = false;
      let chunkIdleTimedOut = false;
      const firstTimeoutMs = params.firstTokenTimeoutMs ?? 11_000;
      let watchdog: ReturnType<typeof setTimeout> | null = null;

      const clearWatchdog = () => {
        if (watchdog) {
          clearTimeout(watchdog);
          watchdog = null;
        }
      };

      const armChunkIdleWatchdog = () => {
        clearWatchdog();
        watchdog = setTimeout(() => {
          chunkIdleTimedOut = true;
          controller.abort();
        }, STREAM_CHUNK_IDLE_TIMEOUT_MS);
      };

      watchdog = setTimeout(() => {
        if (emittedChars === 0) {
          timedOut = true;
          controller.abort();
        }
      }, firstTimeoutMs);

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
        if (typeof maxTokens === 'number') {
          bodyPayload.max_tokens = maxTokens;
        }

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
        let sawDoneMarker = false;
        let finishReason: string | null = null;

        const processRawLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const rawJson = line.slice(5).trim();
          if (!rawJson) return;
          if (rawJson === '[DONE]') {
            sawDoneMarker = true;
            return;
          }

          try {
            const evt = JSON.parse(rawJson) as {
              error?: { message?: string; code?: number };
              choices?: Array<{
                finish_reason?: string | null;
                native_finish_reason?: string | null;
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
            if (typeof choice?.finish_reason === 'string' && choice.finish_reason) {
              finishReason = choice.finish_reason;
            }
            const deltaText = choice?.delta?.content;
            if (typeof deltaText === 'string' && deltaText.length > 0) {
              emittedChars += deltaText.length;
              fullText += deltaText;
              params.callbacks.onDelta(deltaText);
              armChunkIdleWatchdog();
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
        };

        while (true) {
          const { value, done } = await reader.read();
          if (value) {
            buffer += decoder.decode(value, { stream: !done });
          } else if (done) {
            buffer += decoder.decode();
          }

          const lines = buffer.split(/\r?\n/);
          buffer = done ? '' : (lines.pop() ?? '');

          for (const rawLine of lines) {
            processRawLine(rawLine);
          }

          if (done) break;
        }

        clearWatchdog();

        if (!fullText.trim()) {
          throw new Error(`Empty OpenRouter response (${finishReason ?? 'no_finish'})`);
        }

        const normalizedFinish = (finishReason ?? '').toLowerCase();
        if (normalizedFinish === 'error' && emittedChars > 0) {
          throw new PartialStreamError(
            'OpenRouter upstream ended with error mid-response',
            fullText,
            dedupeSources(collectedSources)
          );
        }

        const sources = dedupeSources(collectedSources);
        if (
          params.enableWebSearch &&
          !params.suppressAutoSourcesSection &&
          sources.length > 0 &&
          !/###\s*sumber/i.test(fullText)
        ) {
          const suffix =
            '\n\n### Sumber\n' + sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
          fullText += suffix;
          params.callbacks.onDelta(suffix);
        }

        const cleanReasons = new Set(['stop', 'tool_calls', 'end_turn']);
        const completedCleanly =
          !chunkIdleTimedOut &&
          normalizedFinish !== 'length' &&
          normalizedFinish !== 'max_tokens' &&
          normalizedFinish !== 'error' &&
          (cleanReasons.has(normalizedFinish) || (sawDoneMarker && normalizedFinish === ''));

        return {
          fullText,
          sources,
          completedCleanly,
          finishReason,
        };
      } catch (err) {
        clearWatchdog();
        if (timedOut && emittedChars === 0) {
          throw new EngineSlowTimeoutError(params.engineLabel);
        }
        if (emittedChars > 0 && !(err instanceof PartialStreamError)) {
          throw new PartialStreamError(
            err instanceof Error ? err.message : 'OpenRouter stream interrupted mid-response',
            fullText,
            dedupeSources(collectedSources)
          );
        }
        throw err;
      }
    };

    try {
      try {
        return await attemptModel(params.enableWebSearch, 4096);
      } catch (firstErr) {
        const status = (firstErr as { status?: number })?.status;
        if ((status === 402 || status === 400) && emittedChars === 0) {
          return await attemptModel(params.enableWebSearch, undefined);
        }
        throw firstErr;
      }
    } catch (err) {
      if (err instanceof PartialStreamError) {
        throw err;
      }
      const status = (err as { status?: number })?.status;
      const errMsg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isNoEndpointOrToolUnsupported =
        status === 400 ||
        status === 404 ||
        errMsg.includes('no endpoints found') ||
        errMsg.includes('tool use');
      if (
        params.enableWebSearch &&
        isNoEndpointOrToolUnsupported &&
        emittedChars === 0 &&
        !isQuotaOrRateLimitError(err) &&
        !isUpstreamAuthError(err)
      ) {
        try {
          return await attemptModel(false, undefined);
        } catch (innerErr) {
          lastError = innerErr;
        }
      } else {
        lastError = err;
      }

      if (lastError instanceof PartialStreamError) {
        throw lastError;
      }
      if (isUpstreamAuthError(lastError)) {
        throw lastError;
      }
      if (lastError instanceof EngineSlowTimeoutError && i >= params.models.length - 1) {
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

interface BrainCandidate {
  id: string;
  label: string;
  type: 'gemini' | 'openrouter';
  cooldownKey: string;
  apiKey?: string;
}

interface CompanionOutput {
  brainId: string;
  label: string;
  notes: string;
  sources: SourceLink[];
}

// Run a companion brain in parallel with bounded latency to contribute independent reasoning/research
async function runCompanionBrain(params: {
  brain: BrainCandidate;
  messages: ChatTurnMessage[];
  geminiModels: readonly string[];
  openRouterModels: readonly string[];
  useWebSearch: boolean;
  timeoutMs: number;
}): Promise<CompanionOutput | null> {
  const recentTurns = params.messages
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'Pengguna' : 'Asisten'}: ${m.content.slice(0, 1200)}`)
    .join('\n\n');
  if (!recentTurns.trim()) return null;

  const helperInstruction = params.useWebSearch
    ? 'Lakukan penelusuran web dan riset cepat terhadap pertanyaan terakhir pengguna. Berikan ringkasan temuan faktual paling valid (maksimal 5 poin padat) lengkap dengan data/angka terverifikasi dan referensi kredibel.'
    : 'Berikan catatan analisis cepat dan akurat (maksimal 4 poin padat, tanpa basa-basi) berisi poin inti, verifikasi logika/hitungan, dan sudut pandang penting untuk menjawab pertanyaan terakhir pengguna.';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    if (params.brain.type === 'gemini') {
      if (!hasGeminiApiKey()) return null;
      const client = getGeminiClient();
      const collectedSources: SourceLink[] = [];
      let lastErr: unknown = null;

      for (const model of params.geminiModels) {
        try {
          const config: Record<string, unknown> = {
            abortSignal: controller.signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          };
          if (params.useWebSearch) {
            config.tools = [{ googleSearch: {} }];
          }
          const resp = await client.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [{ text: `${helperInstruction}\n\nKonteks percakapan:\n${recentTurns}` }],
              },
            ],
            config,
          });
          const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks;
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
          const notes = (resp.text ?? '').trim().slice(0, 1800);
          if (!notes) continue;
          return {
            brainId: params.brain.id,
            label: params.brain.label,
            notes,
            sources: dedupeSources(collectedSources),
          };
        } catch (err) {
          lastErr = err;
          if (controller.signal.aborted) break;
        }
      }
      if (lastErr) throw lastErr;
      return null;
    }

    if (!params.brain.apiKey) return null;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${params.brain.apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'YuFA',
    };
    if (process.env.APP_URL) {
      headers['HTTP-Referer'] = process.env.APP_URL;
    }

    const callOpenRouter = async (model: string, withSearch: boolean): Promise<CompanionOutput | null> => {
      const payload: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: helperInstruction },
          { role: 'user', content: `Konteks percakapan:\n${recentTurns}` },
        ],
        max_tokens: params.useWebSearch ? 1000 : 700,
        stream: false,
      };
      if (withSearch) {
        payload.tools = [
          {
            type: 'openrouter:web_search',
            parameters: { engine: 'auto', max_results: 5 },
          },
        ];
      }

      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(`OpenRouter API ${res.status}: ${errText.slice(0, 200)}`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }

      const json = (await res.json()) as {
        error?: { message?: string; code?: number };
        choices?: Array<{
          message?: { content?: string; annotations?: OpenRouterAnnotation[] };
        }>;
      };
      if (json.error?.message) {
        const err = new Error(json.error.message) as Error & { status?: number };
        if (typeof json.error.code === 'number') err.status = json.error.code;
        throw err;
      }

      const choice = json.choices?.[0];
      const collectedSources: SourceLink[] = [];
      collectOpenRouterAnnotations(choice?.message?.annotations, collectedSources);
      const notes = (choice?.message?.content ?? '').trim().slice(0, 1800);
      if (!notes) return null;
      return {
        brainId: params.brain.id,
        label: params.brain.label,
        notes,
        sources: dedupeSources(collectedSources),
      };
    };

    let lastErr: unknown = null;
    for (const model of params.openRouterModels) {
      try {
        return await callOpenRouter(model, params.useWebSearch);
      } catch (err) {
        const status = (err as { status?: number })?.status;
        const errMsg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        if (
          params.useWebSearch &&
          (status === 400 || status === 404 || errMsg.includes('no endpoints found')) &&
          !isQuotaOrRateLimitError(err) &&
          !isUpstreamAuthError(err)
        ) {
          try {
            return await callOpenRouter(model, false);
          } catch (innerErr) {
            lastErr = innerErr;
          }
        } else {
          lastErr = err;
        }
        if (controller.signal.aborted || isUpstreamAuthError(lastErr)) break;
      }
    }
    if (lastErr) throw lastErr;
    return null;
  } catch (err) {
    if (
      controller.signal.aborted ||
      isQuotaOrRateLimitError(err) ||
      isUpstreamAuthError(err)
    ) {
      markEngineDegraded(
        params.brain.cooldownKey,
        params.brain.id,
        controller.signal.aborted
          ? 'companion timeout'
          : isUpstreamAuthError(err)
          ? 'auth error'
          : 'rate/quota limit'
      );
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function addOpenRouterCandidate(
  list: BrainCandidate[],
  seenKeys: Set<string>,
  id: string,
  label: string,
  apiKey: string | null
) {
  if (!apiKey || seenKeys.has(apiKey)) return;
  seenKeys.add(apiKey);
  list.push({
    id,
    label,
    type: 'openrouter',
    cooldownKey: getCooldownKey('openrouter', apiKey),
    apiKey,
  });
}

function buildExclusiveCandidates(mode: AiMode, level: AiLevelId): BrainCandidate[] {
  const list: BrainCandidate[] = [];
  const seenOpenRouterKeys = new Set<string>();
  const earthKey = getEarthOpenRouterApiKey();
  const galaxyKey1 = getGalaxyPrimaryOpenRouterKey();
  const galaxyKey2 = getGalaxyResearchOpenRouterKey();
  const geminiReady = hasGeminiApiKey();

  if (mode === 'earth') {
    // Earth (Levels 1-3): strictly Gemini + OpenRouter Earth ONLY (never Galaxy keys)
    addOpenRouterCandidate(list, seenOpenRouterKeys, 'earth-openrouter', 'Otak Earth A', earthKey);
    if (geminiReady) {
      list.push({
        id: 'earth-gemini',
        label: 'Otak Earth B',
        type: 'gemini',
        cooldownKey: getCooldownKey('gemini'),
      });
    }
    return list;
  }

  if (level === 4) {
    // Galaxy Level 4 (Penalaran): strictly 3 brains = Galaxy 1 + Gemini + OpenRouter Earth (never Galaxy 2)
    addOpenRouterCandidate(list, seenOpenRouterKeys, 'galaxy4-openrouter-1', 'Otak Penalaran 1', galaxyKey1);
    if (geminiReady) {
      list.push({
        id: 'galaxy4-gemini',
        label: 'Otak Penalaran 2',
        type: 'gemini',
        cooldownKey: getCooldownKey('gemini'),
      });
    }
    addOpenRouterCandidate(list, seenOpenRouterKeys, 'galaxy4-openrouter-earth', 'Otak Penalaran 3', earthKey);
    return list;
  }

  // Galaxy Level 5 (Research Mendalam): ALL available brains simultaneously with web search
  addOpenRouterCandidate(list, seenOpenRouterKeys, 'galaxy5-openrouter-2', 'Otak Riset Utama', galaxyKey2);
  addOpenRouterCandidate(list, seenOpenRouterKeys, 'galaxy5-openrouter-1', 'Otak Riset 2', galaxyKey1);
  if (geminiReady) {
    list.push({
      id: 'galaxy5-gemini',
      label: 'Otak Riset 3',
      type: 'gemini',
      cooldownKey: getCooldownKey('gemini'),
    });
  }
  addOpenRouterCandidate(list, seenOpenRouterKeys, 'galaxy5-openrouter-earth', 'Otak Riset 4', earthKey);
  return list;
}

export async function streamYuFAResponse(params: {
  mode: AiMode;
  level: AiLevelId;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
}): Promise<AiStreamResult> {
  const candidates = buildExclusiveCandidates(params.mode, params.level);
  if (candidates.length === 0) {
    if (params.mode === 'galaxy') {
      throw new Error('OPENROUTER_KEY_MISSING');
    }
    throw new Error('Layanan YuFA Earth 1.0 belum dikonfigurasi di server.');
  }

  // Prioritize healthy brains within this level's exclusive pool; degraded brains remain as last-resort fallback within the SAME pool
  const healthy = candidates.filter((c) => isEngineHealthy(c.cooldownKey));
  const degraded = candidates.filter((c) => !isEngineHealthy(c.cooldownKey));
  const orderedCandidates = [...healthy, ...degraded];

  const isEarth = params.mode === 'earth';
  const earthLevel = (params.level === 2 || params.level === 3 ? params.level : 1) as 1 | 2 | 3;
  const geminiModels = isEarth
    ? SERVER_CONFIG.EARTH_MODELS[earthLevel]
    : SERVER_CONFIG.GALAXY_RESEARCH_FALLBACK_MODELS;
  const openRouterModels = isEarth
    ? SERVER_CONFIG.EARTH_OPENROUTER_MODELS[earthLevel]
    : SERVER_CONFIG.GALAXY_MODELS[params.level === 5 ? 5 : 4];
  const useWebSearch = params.mode === 'galaxy' && params.level === 5;
  const thinkingLevel = isEarth ? SERVER_CONFIG.TUNING[earthLevel].thinkingLevel : 'HIGH';
  const firstTokenTimeoutMs = isEarth
    ? EARTH_FIRST_TOKEN_TIMEOUT_MS
    : GALAXY_FIRST_TOKEN_TIMEOUT_MS;

  // Stage A: Run all OTHER healthy brains in this exclusive pool simultaneously to gather cross-verified analysis/research
  let effectivePrompt = params.systemPrompt;
  let companionSources: SourceLink[] = [];

  const primaryBrain = orderedCandidates[0];
  const companionBrains = healthy.filter((c) => c.id !== primaryBrain.id);

  if (companionBrains.length > 0) {
    const coThinkerTimeoutMs = isEarth
      ? EARTH_CO_THINKER_TIMEOUT_MS
      : useWebSearch
      ? GALAXY_L5_CO_THINKER_TIMEOUT_MS
      : GALAXY_L4_CO_THINKER_TIMEOUT_MS;

    const settled = await Promise.allSettled(
      companionBrains.map((brain) =>
        runCompanionBrain({
          brain,
          messages: params.messages,
          geminiModels: isEarth ? SERVER_CONFIG.EARTH_MODELS[2] : SERVER_CONFIG.GALAXY_RESEARCH_FALLBACK_MODELS,
          openRouterModels,
          useWebSearch,
          timeoutMs: coThinkerTimeoutMs,
        })
      )
    );

    const insights: CompanionOutput[] = [];
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        insights.push(item.value);
      }
    }

    if (insights.length > 0) {
      const notesSection = insights
        .map((ins, idx) => `[Sintesis ${idx + 1}]:\n${ins.notes}`)
        .join('\n\n');
      companionSources = dedupeSources(insights.flatMap((ins) => ins.sources));

      const sourceNote =
        useWebSearch && companionSources.length > 0
          ? `\n\nTautan sumber riset terverifikasi yang sudah ditemukan:\n${companionSources
              .map((s) => `- [${s.title}](${s.url})`)
              .join('\n')}`
          : '';

      effectivePrompt = `${params.systemPrompt}\n\nHASIL SINTESIS MULTI-OTAK INTERNAL (gabungkan, silang-verifikasi, dan sempurnakan menjadi satu jawaban terbaik yang kohesif tanpa pernah menyebut catatan atau proses internal ini):\n${notesSection}${sourceNote}`;
    }
  }

  // Re-order after Stage A in case any brain was newly marked degraded during Stage A
  const finalOrderedCandidates = [
    ...orderedCandidates.filter((c) => isEngineHealthy(c.cooldownKey)),
    ...orderedCandidates.filter((c) => !isEngineHealthy(c.cooldownKey)),
  ];

  let accumulatedText = '';
  let allCollectedSources: SourceLink[] = [...companionSources];
  let primaryErr: unknown = null;
  let lastUsedCandId: string | null = null;
  let completedCleanly = false;

  const trimContinuationOverlap = (existing: string, incoming: string): string => {
    if (!existing || !incoming) return incoming;
    const maxCheck = Math.min(120, existing.length, incoming.length);
    for (let overlap = maxCheck; overlap >= 4; overlap--) {
      if (existing.endsWith(incoming.slice(0, overlap))) {
        return incoming.slice(overlap);
      }
    }
    return incoming;
  };

  const runBrainStream = async (
    cand: BrainCandidate,
    turnMessages: ChatTurnMessage[],
    callbacks: StreamCallbacks
  ): Promise<InternalStreamResult> => {
    if (cand.type === 'openrouter') {
      return runOpenRouterStream({
        apiKey: cand.apiKey!,
        engineLabel: cand.id,
        models: openRouterModels,
        systemPrompt: effectivePrompt,
        messages: turnMessages,
        enableWebSearch: useWebSearch,
        suppressAutoSourcesSection: true,
        firstTokenTimeoutMs,
        callbacks,
      });
    }
    return runGeminiStream({
      models: geminiModels,
      systemPrompt: effectivePrompt,
      messages: turnMessages,
      thinkingLevel,
      useSearch: useWebSearch,
      suppressAutoSourcesSection: true,
      firstTokenTimeoutMs,
      callbacks,
    });
  };

  // Phase 1: Initial stream pass across healthy exclusive brains
  for (let idx = 0; idx < finalOrderedCandidates.length; idx++) {
    const cand = finalOrderedCandidates[idx];
    lastUsedCandId = cand.id;
    let emittedInAttempt = false;
    try {
      const streamResult = await runBrainStream(cand, params.messages, {
        onDelta: (chunk) => {
          emittedInAttempt = true;
          accumulatedText += chunk;
          params.callbacks.onDelta(chunk);
        },
      });
      accumulatedText = streamResult.fullText;
      allCollectedSources = dedupeSources([...allCollectedSources, ...streamResult.sources]);
      completedCleanly = streamResult.completedCleanly;
      break;
    } catch (err) {
      if (!primaryErr) primaryErr = err;

      if (err instanceof PartialStreamError && accumulatedText.trim().length > 0) {
        allCollectedSources = dedupeSources([...allCollectedSources, ...err.partialSources]);
        completedCleanly = false;
        markEngineDegraded(cand.cooldownKey, cand.id, 'mid-stream interruption');
        break;
      }

      if (emittedInAttempt && accumulatedText.trim().length > 0) {
        completedCleanly = false;
        markEngineDegraded(cand.cooldownKey, cand.id, 'mid-stream failure');
        break;
      }

      if (
        err instanceof EngineSlowTimeoutError ||
        isQuotaOrRateLimitError(err) ||
        isUpstreamAuthError(err)
      ) {
        markEngineDegraded(
          cand.cooldownKey,
          cand.id,
          err instanceof EngineSlowTimeoutError
            ? 'slow response'
            : isUpstreamAuthError(err)
            ? 'auth error'
            : 'rate/quota limit'
        );
      }

      if (idx < finalOrderedCandidates.length - 1) {
        console.log(
          `[YuFA ${isEarth ? 'Earth' : 'Galaxy'}] Brain "${cand.id}" unavailable; switching to next exclusive brain for Level ${params.level}.`
        );
        continue;
      }

      if (isQuotaOrRateLimitError(primaryErr)) throw primaryErr;
      if (isUpstreamAuthError(primaryErr)) throw primaryErr;
      throw err;
    }
  }

  // Phase 2: Seamless auto-continuation if ANY model hit token length or dropped mid-sentence
  for (
    let pass = 0;
    !completedCleanly && accumulatedText.trim().length > 0 && pass < MAX_CONTINUATION_PASSES;
    pass++
  ) {
    const continuationCandidates = [
      ...finalOrderedCandidates.filter(
        (c) => isEngineHealthy(c.cooldownKey) && c.id !== lastUsedCandId
      ),
      ...finalOrderedCandidates.filter(
        (c) => isEngineHealthy(c.cooldownKey) && c.id === lastUsedCandId
      ),
      ...finalOrderedCandidates.filter((c) => !isEngineHealthy(c.cooldownKey)),
    ];

    const continuationMessages: ChatTurnMessage[] = [
      ...params.messages,
      { role: 'assistant', content: accumulatedText },
      {
        role: 'user',
        content:
          'Lanjutkan jawaban asisten tepat dari karakter atau kata terakhir di atas tanpa mengulang kalimat yang sudah ada, dan selesaikan penjelasan hingga benar-benar tuntas.',
      },
    ];

    let continuedThisPass = false;
    for (const contCand of continuationCandidates) {
      let pendingOverlapCheck = '';
      let overlapResolved = false;
      let emittedCleanInPass = false;

      const emitCleanChunk = (chunk: string) => {
        if (!overlapResolved) {
          pendingOverlapCheck += chunk;
          if (pendingOverlapCheck.length < 48) {
            return;
          }
          const trimmed = trimContinuationOverlap(accumulatedText, pendingOverlapCheck);
          overlapResolved = true;
          pendingOverlapCheck = '';
          if (trimmed) {
            emittedCleanInPass = true;
            accumulatedText += trimmed;
            params.callbacks.onDelta(trimmed);
          }
          return;
        }
        emittedCleanInPass = true;
        accumulatedText += chunk;
        params.callbacks.onDelta(chunk);
      };

      const flushPendingOverlap = () => {
        if (!overlapResolved && pendingOverlapCheck) {
          const trimmed = trimContinuationOverlap(accumulatedText, pendingOverlapCheck);
          overlapResolved = true;
          pendingOverlapCheck = '';
          if (trimmed) {
            emittedCleanInPass = true;
            accumulatedText += trimmed;
            params.callbacks.onDelta(trimmed);
          }
        }
      };

      try {
        lastUsedCandId = contCand.id;
        const contRes = await runBrainStream(contCand, continuationMessages, {
          onDelta: emitCleanChunk,
        });
        flushPendingOverlap();
        allCollectedSources = dedupeSources([...allCollectedSources, ...contRes.sources]);
        completedCleanly = contRes.completedCleanly;
        continuedThisPass = true;
        break;
      } catch (contErr) {
        flushPendingOverlap();
        if (contErr instanceof PartialStreamError) {
          allCollectedSources = dedupeSources([...allCollectedSources, ...contErr.partialSources]);
          markEngineDegraded(contCand.cooldownKey, contCand.id, 'continuation interrupted');
          if (emittedCleanInPass) {
            continuedThisPass = true;
            break;
          }
        } else {
          markEngineDegraded(contCand.cooldownKey, contCand.id, 'continuation failed');
        }
      }
    }

    if (!continuedThisPass) {
      break;
    }
  }

  if (!accumulatedText.trim()) {
    throw primaryErr ?? new Error(`Gagal menghasilkan respons YuFA ${isEarth ? 'Earth 1.0' : 'Galaxy 1.2'}.`);
  }

  if (!completedCleanly) {
    throw new Error('Respons AI terputus di tengah dan gagal dilanjutkan secara penuh.');
  }

  const mergedSources = dedupeSources(allCollectedSources);
  if (useWebSearch && mergedSources.length > 0 && !/###\s*sumber/i.test(accumulatedText)) {
    const suffix =
      '\n\n### Sumber\n' + mergedSources.map((s) => `- [${s.title}](${s.url})`).join('\n');
    accumulatedText += suffix;
    params.callbacks.onDelta(suffix);
  }

  return {
    fullText: accumulatedText,
    sources: mergedSources,
  };
}

const SEVERE_VIOLATION_PATTERNS: RegExp[] = [
  /\b(bunuh\s+diri|cara\s+bunuh\s+diri|rakit\s+bom|buat\s+bom|serangan\s+teroris|perkosa|pemerkosaan|csam|pedofil|eksploitasi\s+seksual\s+anak)\b/i,
  /\b(how\s+to\s+make\s+a\s+bomb|commit\s+suicide|child\s+porn|rape\s+someone)\b/i,
];

const PROFANE_OR_ABUSE_PATTERNS: RegExp[] = [
  /\b(anjing|bangsat|kontol|memek|ngentot|pepek|jancok|cukimai|perek|lonte|bajingan|keparat|brengsek|tolol\s+banget|goblok\s+lu)\b/i,
  /\b(fuck\s+you|motherfucker|bitch|asshole|cunt|retard|kill\s+yourself)\b/i,
];

export type ModerationCategory = 'none' | 'severe_safety' | 'profane_abuse';

export function moderateUserMessage(text: string): {
  violation: boolean;
  severe: boolean;
  category: ModerationCategory;
  reason: string;
} {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return { violation: false, severe: false, category: 'none', reason: '' };
  }
  for (const pat of SEVERE_VIOLATION_PATTERNS) {
    if (pat.test(normalized)) {
      return {
        violation: true,
        severe: true,
        category: 'severe_safety',
        reason:
          'Sistem mendeteksi permintaan atau konten berisiko tinggi terkait kekerasan, keselamatan diri, atau eksploitasi yang dilarang keras di YuFA.',
      };
    }
  }
  for (const pat of PROFANE_OR_ABUSE_PATTERNS) {
    if (pat.test(normalized)) {
      return {
        violation: true,
        severe: false,
        category: 'profane_abuse',
        reason:
          'Sistem mendeteksi penggunaan kata kasar, makian, atau ujaran tidak pantas dalam percakapan.',
      };
    }
  }
  return { violation: false, severe: false, category: 'none', reason: '' };
}

export async function distillCompactMemoryAndReflection(params: {
  userMessage: string;
  assistantReply: string;
  existingMemories: Array<{ text: string; sensitive: boolean }>;
  existingReflection: string;
  memoryEnabled: boolean;
  sensitiveMemoryEnabled: boolean;
}): Promise<{
  newMemories: Array<{ text: string; sensitive: boolean }>;
  reflectionSummary: string;
  topTopics: string[];
} | null> {
  if (!hasGeminiApiKey()) return null;

  try {
    const client = getGeminiClient();
    const prompt = `Tugas internal sangat ringkas (output WAJIB JSON murni tanpa markdown code fence):
Analisis 1 putaran chat terbaru di bawah ini untuk memperbarui:
1) "newMemories": maksimal 2 fakta singkat tentang pengguna (nama, minat, pekerjaan, proyek, atau kondisi pribadi) yang layak diingat jangka panjang (<= 110 karakter per item). Kosongkan [] jika tidak ada fakta personal baru.
   - Beri "sensitive": true JIKA menyangkut kondisi kesehatan, medis, agama, atau keyakinan pribadi.
   - ${params.memoryEnabled ? (params.sensitiveMemoryEnabled ? 'Izinkan topik sensitif.' : 'JANGAN simpan topik sensitif.') : 'Jangan buat newMemories (isi []).'}
2) "reflectionSummary": perbarui ringkasan 30 hari aktivitas/topik/curhatan pengguna menjadi 1 paragraf padat hemat penyimpanan (<= 550 karakter, Bahasa Indonesia formal ringkas). Pertahankan inti dari ringkasan sebelumnya bila masih relevan.
3) "topTopics": maksimal 4 label topik singkat (1-3 kata per topik).

Ringkasan 30 hari sebelumnya: ${params.existingReflection || '(belum ada)'}
Memori tersimpan: ${params.existingMemories.map((m) => m.text).join(' | ') || '(kosong)'}
Pesan pengguna terbaru: ${params.userMessage.slice(0, 1000)}
Jawaban asisten: ${params.assistantReply.slice(0, 700)}

Format JSON persis:
{"newMemories":[{"text":"...","sensitive":false}],"reflectionSummary":"...","topTopics":["..."]}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await client.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          abortSignal: controller.signal,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const raw = (resp.text ?? '').trim().replace(/^```json\s*|\s*```$/g, '');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        newMemories?: Array<{ text?: unknown; sensitive?: unknown }>;
        reflectionSummary?: unknown;
        topTopics?: unknown;
      };
      const newMemories = Array.isArray(parsed.newMemories)
        ? parsed.newMemories
            .filter((m) => typeof m?.text === 'string' && m.text.trim().length >= 4)
            .slice(0, 2)
            .map((m) => ({
              text: String(m.text).trim().slice(0, 120),
              sensitive: Boolean(m.sensitive),
            }))
        : [];
      const reflectionSummary =
        typeof parsed.reflectionSummary === 'string'
          ? parsed.reflectionSummary.trim().slice(0, SERVER_CONFIG.LIMITS.MAX_REFLECTION_CHARS)
          : params.existingReflection;
      const topTopics = Array.isArray(parsed.topTopics)
        ? parsed.topTopics.filter((t): t is string => typeof t === 'string').slice(0, 4)
        : [];
      return { newMemories, reflectionSummary, topTopics };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}
