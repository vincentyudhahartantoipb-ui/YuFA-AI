import type { AiLevelId, AiMode, PlanType } from '../types';

export const PLAN_RANK: Record<PlanType, number> = {
  Basic: 1,
  Max: 2,
  Ultra: 3,
};

export interface LevelInfo {
  id: AiLevelId;
  name: string;
  mode: AiMode;
  minPlan: PlanType;
  summary: string;
  quotaLabel: string;
}

export const AI_LEVELS: LevelInfo[] = [
  {
    id: 1,
    name: 'Standar',
    mode: 'earth',
    minPlan: 'Basic',
    summary: 'Chat harian yang stabil dengan penalaran proporsional.',
    quotaLabel: 'Tanpa batas',
  },
  {
    id: 2,
    name: 'Kecepatan',
    mode: 'earth',
    minPlan: 'Max',
    summary: 'Respons sangat cepat dengan akurasi tinggi.',
    quotaLabel: '750 chat/hari',
  },
  {
    id: 3,
    name: 'Kepintaran',
    mode: 'earth',
    minPlan: 'Max',
    summary: 'Gabungan Kecepatan dan Kepintaran, pola jawaban lebih dalam.',
    quotaLabel: '300 chat/hari',
  },
  {
    id: 4,
    name: 'Penalaran',
    mode: 'galaxy',
    minPlan: 'Ultra',
    summary: 'Penalaran tingkat lanjut dan ketelitian hitungan matematis.',
    quotaLabel: '2.000 chat/hari',
  },
  {
    id: 5,
    name: 'Research Mendalam',
    mode: 'galaxy',
    minPlan: 'Ultra',
    summary: 'Semua kemampuan + riset mendalam beserta tautan sumber kredibel.',
    quotaLabel: '500 chat/hari',
  },
];

export const MODE_CARDS = {
  earth: {
    title: 'YuFA Earth 1.0',
    subtitle: 'Asisten harian yang cepat, stabil, dan andal.',
    bullets: [
      'Jawaban rapi untuk tugas, ide, tulisan, dan pertanyaan umum',
      'Daya cari dan cara berpikir yang seimbang',
      'Tetap lancar di jam ramai berkat sistem cadangan otomatis',
      'Plan Max: kualitas pencarian dan penalaran naik 5%',
    ],
  },
  galaxy: {
    title: 'YuFA Galaxy 1.2 (Eksklusif Ultra)',
    subtitle: 'Model terkuat YuFA untuk riset dan penalaran.',
    bullets: [
      'Riset mendalam: jawaban dari sumber nyata seperti jurnal, lengkap dengan link',
      'Penalaran angka: hitungan, fisika, dan soal berbasis angka dengan simbol dan notasi yang benar',
      '7,5% lebih unggul dibanding Earth 1.0',
    ],
  },
} as const;

export const PERSONALITY_PRESETS = [
  'Ramah, hangat, dan mudah dipahami',
  'Profesional, ringkas, dan langsung ke inti',
  'Analitis, terstruktur, dan detail',
  'Santai, suportif, dan kreatif',
] as const;

export const GENDER_OPTIONS = [
  'Laki-laki',
  'Perempuan',
  'Lainnya',
  'Memilih tidak menyebutkan',
] as const;

export const STARTER_PROMPTS = [
  'Rangkum konsep fisika kuantum dengan analogi sederhana',
  'Bantu buat kerangka esai terstruktur tentang ekonomi hijau',
  'Selesaikan persamaan integral dan jelaskan tiap langkahnya',
  'Buatkan jadwal belajar efektif untuk persiapan ujian akhir',
] as const;

export function canAccessLevel(plan: PlanType, levelId: AiLevelId): boolean {
  const level = AI_LEVELS.find((l) => l.id === levelId);
  if (!level) return false;
  return PLAN_RANK[plan] >= PLAN_RANK[level.minPlan];
}

export function formatJakartaDateTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d) + ' WIB';
}

export function formatRemainingPlanDuration(plan: PlanType, iso: string | null): string {
  if (plan === 'Basic') return 'Gratis (tanpa masa berlaku)';
  if (!iso) return 'Aktif tanpa batas tanggal';
  const expMs = new Date(iso).getTime();
  if (!Number.isFinite(expMs)) return '-';
  const diffMs = expMs - Date.now();
  if (diffMs <= 0) return 'Kedaluwarsa';

  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) return 'Kurang dari 1 menit';
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} jam ${minutes} menit` : `${hours} jam`;
  }
  return `${minutes} menit`;
}

