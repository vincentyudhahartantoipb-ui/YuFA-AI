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
    summary:
      'Diperuntukkan bagi tanya jawab harian, penyusunan draf ringkas, dan penjelasan konsep umum.',
    quotaLabel: 'Tanpa batas',
  },
  {
    id: 2,
    name: 'Kecepatan',
    mode: 'earth',
    minPlan: 'Max',
    summary:
      'Mengutamakan waktu tanggap singkat dan jawaban padat untuk kebutuhan kerja yang serba cepat.',
    quotaLabel: '750 chat/hari',
  },
  {
    id: 3,
    name: 'Kepintaran',
    mode: 'earth',
    minPlan: 'Max',
    summary:
      'Menyusun uraian lebih rinci, membandingkan alternatif, serta meninjau persoalan secara menyeluruh.',
    quotaLabel: '300 chat/hari',
  },
  {
    id: 4,
    name: 'Penalaran',
    mode: 'galaxy',
    minPlan: 'Ultra',
    summary:
      'Menangani pembuktian logika, kalkulasi matematis, dan analisis persoalan teknis secara bertahap.',
    quotaLabel: '2.000 chat/hari',
  },
  {
    id: 5,
    name: 'Research Mendalam',
    mode: 'galaxy',
    minPlan: 'Ultra',
    summary:
      'Melakukan penelusuran referensi terverifikasi lintas sumber resmi beserta tautan rujukan yang aktif.',
    quotaLabel: '500 chat/hari',
  },
];

export interface FormalPlanDetail {
  plan: PlanType;
  headline: string;
  description: string;
  highlights: string[];
}

export const FORMAL_PLAN_DETAILS: Record<PlanType, FormalPlanDetail> = {
  Basic: {
    plan: 'Basic',
    headline: 'Paket Dasar (Gratis)',
    description:
      'Paket Basic menyediakan akses tetap ke YuFA Earth 1.0 pada level Standar tanpa batasan jumlah percakapan harian. Paket ini memadai untuk keperluan tanya jawab rutin, penulisan naskah ringan, dan ringkasan informasi umum.',
    highlights: [
      'Akses penuh YuFA Earth 1.0 · Standar tanpa kuota harian',
      'Pengelolaan folder Proyek dan riwayat percakapan tersimpan',
      'Dukungan adaptasi gaya bahasa serta memori dasar pengguna',
    ],
  },
  Max: {
    plan: 'Max',
    headline: 'Paket Menengah (Produktivitas)',
    description:
      'Paket Max membuka dua tingkatan lanjutan pada YuFA Earth 1.0, yaitu level Kecepatan (750 percakapan per hari) dan level Kepintaran (300 percakapan per hari). Dirancang bagi pengguna dengan intensitas kerja harian yang membutuhkan tanggapan lebih cekatan dan telaah masalah yang terstruktur.',
    highlights: [
      'Seluruh fasilitas Basic tetap tersedia tanpa batas',
      'Level Kecepatan: 750 percakapan/hari untuk respons ringkas dan langsung',
      'Level Kepintaran: 300 percakapan/hari untuk analisis terperinci',
    ],
  },
  Ultra: {
    plan: 'Ultra',
    headline: 'Paket Penuh (Riset & Penalaran Lanjut)',
    description:
      'Paket Ultra memberikan akses penuh ke YuFA Galaxy 1.2 yang mencakup level Penalaran (2.000 percakapan per hari) dan Research Mendalam (500 percakapan per hari), di samping seluruh kapasitas paket Max. Tepat digunakan untuk keperluan akademik, kajian data, perhitungan eksakta, dan penelusuran rujukan resmi.',
    highlights: [
      'Seluruh fasilitas Basic dan Max termasuk di dalamnya',
      'Level Penalaran: 2.000 percakapan/hari untuk logika serta kalkulasi eksakta',
      'Level Research Mendalam: 500 percakapan/hari lengkap dengan tautan rujukan',
    ],
  },
};

export const ADMIN_CODE_DURATION_PRESETS: Array<{ days: number; label: string }> = [
  { days: 1, label: '1 Hari' },
  { days: 3, label: '3 Hari' },
  { days: 30, label: '30 Hari' },
  { days: 90, label: '3 Bulan' },
];

export const MODE_CARDS = {
  earth: {
    title: 'YuFA Earth 1.0',
    subtitle: 'Model harian untuk penulisan, ringkasan, dan penyelesaian tugas rutin.',
    bullets: [
      'Menangani penyusunan naskah, penjelasan materi, dan konsultasi harian secara stabil',
      'Didukung pengalihan otomatis agar tetap lancar saat beban server tinggi',
      'Level Kecepatan dan Kepintaran tersedia melalui paket Max',
    ],
  },
  galaxy: {
    title: 'YuFA Galaxy 1.2 (Eksklusif Ultra)',
    subtitle: 'Model khusus untuk penalaran kompleks, perhitungan eksakta, dan penelusuran sumber.',
    bullets: [
      'Penelusuran sumber rujukan kredibel dilengkapi tautan aktif yang dapat diperiksa',
      'Langkah matematis, fisika, dan analisis logika disusun dengan notasi yang teratur',
      'Tersedia secara eksklusif bagi pengguna paket Ultra',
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
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d) + ' WIB'
  );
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

export function formatIdrCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(amount)));
}
