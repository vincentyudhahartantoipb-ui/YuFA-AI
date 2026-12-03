export type PlanType = 'Basic' | 'Max' | 'Ultra';
export type AiMode = 'earth' | 'galaxy';
export type AiLevelId = 1 | 2 | 3 | 4 | 5;

export interface LevelConfig {
  id: AiLevelId;
  name: string;
  mode: AiMode;
  minPlan: PlanType;
  description: string;
}

export const SERVER_CONFIG = {
  TIMEZONE: 'Asia/Jakarta',

  RATE_LIMIT: {
    windowMs: 60 * 1000,
    maxRequests: 30,
  },

  REDEEM: {
    maxFailedAttempts: 5,
    windowMs: 15 * 60 * 1000,
    codeLength: 8,
    // Excludes ambiguous characters 0, O, 1, I, L
    charset: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
    maxBatchGenerate: 100,
    minDurationDays: 1,
    maxDurationDays: 3650,
  },

  PLAN_RANK: {
    Basic: 1,
    Max: 2,
    Ultra: 3,
  } as Record<PlanType, number>,

  LEVELS: {
    1: {
      id: 1,
      name: 'Standar',
      mode: 'earth',
      minPlan: 'Basic',
      description: 'Diperuntukkan bagi tanya jawab harian, penyusunan draf ringkas, dan penjelasan konsep umum.',
    },
    2: {
      id: 2,
      name: 'Kecepatan',
      mode: 'earth',
      minPlan: 'Max',
      description: 'Mengutamakan waktu tanggap singkat dan jawaban padat untuk kebutuhan kerja yang serba cepat.',
    },
    3: {
      id: 3,
      name: 'Kepintaran',
      mode: 'earth',
      minPlan: 'Max',
      description: 'Menyusun uraian lebih rinci, membandingkan alternatif, serta meninjau persoalan secara menyeluruh.',
    },
    4: {
      id: 4,
      name: 'Penalaran',
      mode: 'galaxy',
      minPlan: 'Ultra',
      description: 'Menangani pembuktian logika, kalkulasi matematis, dan analisis persoalan teknis secara bertahap.',
    },
    5: {
      id: 5,
      name: 'Research Mendalam',
      mode: 'galaxy',
      minPlan: 'Ultra',
      description: 'Melakukan penelusuran referensi terverifikasi lintas sumber resmi beserta tautan rujukan yang aktif.',
    },
  } as Record<AiLevelId, LevelConfig>,

  // null = unlimited, 0 = locked for that plan
  QUOTA_TABLE: {
    Basic: {
      1: null,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    },
    Max: {
      1: null,
      2: 750,
      3: 300,
      4: 0,
      5: 0,
    },
    Ultra: {
      1: null,
      2: 750,
      3: 300,
      4: 2000,
      5: 500,
    },
  } as Record<PlanType, Record<AiLevelId, number | null>>,

  // Ordered Gemini fallback chains for YuFA Earth 1.0
  EARTH_MODELS: {
    1: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'],
    2: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-2.5-flash'],
    3: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'],
  } as Record<1 | 2 | 3, string[]>,

  // Ordered OpenRouter models for YuFA Earth 1.0 (when OPENROUTER_EARTH_API_KEY is set)
  EARTH_OPENROUTER_MODELS: {
    1: ['openrouter/auto', 'openrouter/free'],
    2: ['openrouter/auto', 'openrouter/free'],
    3: ['openrouter/auto', 'openrouter/free'],
  } as Record<1 | 2 | 3, string[]>,

  // Ordered models for YuFA Galaxy 1.2 (OpenRouter API)
  GALAXY_MODELS: {
    4: ['openrouter/auto', 'openrouter/free'],
    5: ['openrouter/auto', 'openrouter/free'],
  } as Record<4 | 5, string[]>,

  // Automatic fallback / co-thinker for YuFA Galaxy 1.2
  GALAXY_RESEARCH_FALLBACK_MODELS: [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash',
  ],

  TUNING: {
    1: {
      thinkingLevel: 'LOW' as const,
      qualityBoostPercent: 0,
      depthDirective:
        'Berikan jawaban yang jelas, proporsional, ringkas, dan mudah dipahami tanpa bertele-tele.',
    },
    2: {
      thinkingLevel: 'LOW' as const,
      qualityBoostPercent: 5,
      depthDirective:
        'Berikan jawaban sangat cepat, padat, langsung pada solusi inti, dengan penelusuran dan logika 5% lebih tajam.',
    },
    3: {
      thinkingLevel: 'HIGH' as const,
      qualityBoostPercent: 5,
      depthDirective:
        'Berikan jawaban yang jauh lebih dalam, terstruktur bertahap, analitis, dan mengantisipasi sudut pandang penting (+5% kualitas pencarian dan penalaran dibanding Standar).',
    },
    4: {
      reasoningEffort: 'high' as const,
      qualityBoostPercent: 7.5,
      depthDirective:
        'Terapkan penalaran mendalam kelas riset (+7,5% di atas Earth 1.0). Untuk soal hitungan, matematika, fisika, kimia, atau angka, selalu tampilkan langkah sistematis dan gunakan simbol serta notasi matematika yang tepat (×, ÷, √, ², π, Σ, ∫, satuan SI) dalam format KaTeX ($...$ dan $$...$$).',
    },
    5: {
      reasoningEffort: 'high' as const,
      qualityBoostPercent: 7.5,
      depthDirective:
        'Lakukan riset mendalam menggunakan pencarian web aktif. Prioritaskan sumber kredibel seperti jurnal ilmiah, lembaga riset, universitas, pemerintah, dan dokumentasi resmi. Sertakan daftar bagian "Sumber" di akhir jawaban berisi tautan Markdown yang valid dan dapat diklik.',
    },
  },

  MODERATION: {
    MAX_WARNINGS: 10,
    AUTO_BAN_DAYS_WARNING_LIMIT: 7,
    AUTO_BAN_DAYS_SEVERE: 14,
  },

  LIMITS: {
    MAX_HISTORY_MESSAGES: 30,
    MAX_MESSAGE_CHARS: 16000,
    MIN_ADULT_AGE: 18,
    MAX_MEMORIES: 15,
    MAX_MEMORY_CHARS: 140,
    MAX_REFLECTION_CHARS: 680,
  },
} as const;

export function getAdminEmailSet(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? '';
  return new Set(
    raw
      .replace(/^['"]|['"]$/g, '')
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/^['"]|['"]$/g, '').toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return getAdminEmailSet().has(email.trim().toLowerCase());
}
