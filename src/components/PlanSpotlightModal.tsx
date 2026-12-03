import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { formatJakartaDateTime, formatRemainingPlanDuration } from '../lib/constants';
import type { PlanType } from '../types';
import { PlanEmblem } from './PlanEmblem';

export interface PlanSpotlightData {
  plan: PlanType;
  planExpiresAt: string | null;
  mode: 'emblem' | 'redeem';
  customMessage?: string;
}

interface PlanSpotlightModalProps {
  spotlight: PlanSpotlightData;
  nickname: string;
  onClose: () => void;
  onOpenUpgrade: () => void;
}

const EMBLEM_MESSAGES: Record<PlanType, string[]> = {
  Basic: [
    'YuFA Earth 1.0 Standar selalu siap menemani langkah harian Anda tanpa batas chat.',
    'Fondasi cepat dan stabil untuk ide cepat, ringkasan, dan obrolan sehari-hari Anda.',
    'Setiap obrolan dimulai dari inti yang tenang — siap naik ke Max atau Ultra kapan saja.',
  ],
  Max: [
    'Energi Max aktif! Kecepatan tinggi & Kepintaran ekstra +5% kini berputar penuh di sisi Anda.',
    'Ritme kerja dan belajar Anda melesat lebih tajam dengan akses Level Kecepatan & Kepintaran.',
    'Mode Max menjaga jawaban tetap gesit sekaligus lebih dalam saat Anda butuh kejelasan cepat.',
  ],
  Ultra: [
    'Selamat datang di orbit tertinggi YuFA — Galaxy 1.2 Penalaran & Research Mendalam siap bekerja untuk Anda.',
    'Seluruh kapasitas multi-otak YuFA terbuka penuh untuk analisis berat, hitungan presisi, dan riset bersumber nyata.',
    'Eksklusivitas Ultra aktif: ketelitian ekstra +7,5% dan riset terverifikasi siap kapan pun Anda butuh.',
  ],
};

const REDEEM_MESSAGES: Record<'Max' | 'Ultra', string[]> = {
  Max: [
    'Luar biasa! Paket Max kini menyala — nikmati Level Kecepatan 750/hari dan Kepintaran 300/hari.',
    'Selamat! Upgrade ke YuFA Max berhasil. Penalaran terasa lebih gesit dan tajam sejak pesan berikutnya.',
  ],
  Ultra: [
    'Spektakuler! Gerbang YuFA Galaxy 1.2 kini terbuka penuh untuk Anda — Penalaran & Research Mendalam aktif!',
    'Selamat datang di puncak YuFA Ultra! Multi-otak Galaxy kini siap mengawal riset dan analisis terdalam Anda.',
  ],
};

function pickUniqueMessage(pool: string[], seedHint: string): string {
  const idx =
    Math.abs(
      seedHint.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), Date.now() % 97)
    ) % pool.length;
  return pool[idx] ?? pool[0];
}

export function PlanSpotlightModal({
  spotlight,
  nickname,
  onClose,
  onOpenUpgrade,
}: PlanSpotlightModalProps) {
  const { plan, planExpiresAt, mode, customMessage } = spotlight;

  const headline = useMemo(() => {
    if (mode === 'redeem') {
      return plan === 'Ultra'
        ? `Selamat ${nickname}, Orbit Ultra Terbuka!`
        : `Selamat ${nickname}, Paket Max Aktif!`;
    }
    if (plan === 'Ultra') return `${nickname}, Anda di Paket Ultra`;
    if (plan === 'Max') return `${nickname}, Paket Max Sedang Aktif`;
    return `${nickname}, Paket Basic Aktif`;
  }, [mode, nickname, plan]);

  const uniqueQuote = useMemo(() => {
    if (mode === 'redeem' && (plan === 'Max' || plan === 'Ultra')) {
      return pickUniqueMessage(REDEEM_MESSAGES[plan], `${nickname}-${plan}-${Date.now()}`);
    }
    return pickUniqueMessage(EMBLEM_MESSAGES[plan], `${nickname}-${plan}-${Date.now()}`);
  }, [mode, nickname, plan]);

  const accentBadge =
    plan === 'Ultra'
      ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/40'
      : plan === 'Max'
      ? 'bg-sky-600/15 text-sky-700 dark:text-sky-300 border-sky-400/40'
      : 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-400/30';

  const highlights =
    plan === 'Ultra'
      ? [
          'YuFA Galaxy 1.2 Penalaran (2.000 chat/hari)',
          'Research Mendalam multi-otak + tautan sumber kredibel (500 chat/hari)',
          'Seluruh kapasitas Max & Earth Standar tanpa batas',
        ]
      : plan === 'Max'
      ? [
          'YuFA Earth 1.0 Level Kecepatan (750 chat/hari)',
          'Level Kepintaran kolaborasi dual-otak (300 chat/hari)',
          'Peningkatan kualitas pencarian & penalaran +5%',
        ]
      : [
          'YuFA Earth 1.0 Level Standar tanpa batas harian',
          'Adaptasi gaya komunikasi sesuai preferensi Anda',
          'Tukarkan kode 8 karakter kapan saja untuk naik ke Max atau Ultra',
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-spotlight-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        onClick={(e) => e.stopPropagation()}
        className="yufa-liquid-glass w-full max-w-md rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <PlanEmblem plan={plan} size="lg" />
            <div className="min-w-0 space-y-1">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${accentBadge}`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{`Plan ${plan}`}</span>
              </span>
              <h3
                id="plan-spotlight-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug"
              >
                {headline}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemberitahuan plan"
            className="yufa-tap min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="yufa-liquid-card rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-3.5 space-y-2">
          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed font-medium">
            {uniqueQuote}
          </p>
          {customMessage && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {customMessage}
            </p>
          )}
        </div>

        {plan !== 'Basic' && (
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="yufa-liquid-card rounded-xl border border-slate-200/80 dark:border-slate-800/80 px-3 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Sisa Masa Aktif</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {formatRemainingPlanDuration(plan, planExpiresAt)}
              </div>
            </div>
            <div className="yufa-liquid-card rounded-xl border border-slate-200/80 dark:border-slate-800/80 px-3 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Berakhir Pada</div>
              <div className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {formatJakartaDateTime(planExpiresAt)}
              </div>
            </div>
          </div>
        )}

        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          {highlights.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-end gap-2 pt-1">
          {plan !== 'Ultra' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUpgrade();
              }}
              className="yufa-press min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <span>{plan === 'Basic' ? 'Upgrade Plan' : 'Tukar Kode Ultra'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Mulai Chat
          </button>
        </div>
      </motion.div>
    </div>
  );
}
