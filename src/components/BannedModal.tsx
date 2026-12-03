import { AlertTriangle, Ban, Clock, LogOut, ShieldAlert, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatJakartaDateTime } from '../lib/constants';
import type { BanInfo } from '../types';

interface BannedModalProps {
  banInfo: BanInfo;
  email?: string;
  onClose: () => void;
  onLogout: () => Promise<void>;
}

function formatBanRemaining(iso: string): string {
  const expMs = new Date(iso).getTime();
  if (!Number.isFinite(expMs)) return '-';
  const diffMs = expMs - Date.now();
  if (diffMs <= 0) return 'Segera berakhir';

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

export function BannedModal({ banInfo, email, onClose, onLogout }: BannedModalProps) {
  const isAdminBan = banInfo.banSource === 'admin';
  const warnings = banInfo.warningCount ?? 0;
  const remainingText = formatBanRemaining(banInfo.bannedUntil);
  const expiresAtText = formatJakartaDateTime(banInfo.bannedUntil);

  const systemIntroText =
    warnings >= 10
      ? 'Sistem YuFA mencatat pelanggaran berulang hingga mencapai batas 10 kali peringatan, sehingga pembatasan akses percakapan diberlakukan secara otomatis.'
      : 'Sistem keamanan YuFA mendeteksi adanya pelanggaran kebijakan penggunaan yang memicu pembatasan akses percakapan secara otomatis.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="banned-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        className="yufa-liquid-glass w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl border border-red-200/80 dark:border-red-900/60"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-red-200/70 dark:border-red-900/50 bg-red-50/75 dark:bg-red-950/35">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              {isAdminBan ? (
                <Ban className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAdminBan
                    ? 'Pembatasan Langsung oleh Admin YuFA'
                    : 'Pembatasan Otomatis Sistem YuFA'}
                </span>
              </div>
              <h2
                id="banned-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 leading-snug"
              >
                {isAdminBan
                  ? 'Akun Anda Sedang Dibatasi oleh Admin'
                  : 'Akun Anda Dibatasi Otomatis oleh Sistem'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemberitahuan banned"
            className="yufa-press min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-100/70 dark:hover:bg-red-900/40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {isAdminBan
              ? 'Administrator YuFA telah memberlakukan pembatasan sementara terhadap akun ini. Selama masa pembatasan aktif, pengiriman pesan ke asisten tidak dapat dilakukan.'
              : systemIntroText}
          </p>

          {/* Dynamic Reason Box */}
          <div className="rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/25 p-3.5 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">
              {isAdminBan ? 'Pesan & Alasan dari Admin' : 'Alasan Pembatasan Sistem'}
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
              {banInfo.banReason}
            </p>
          </div>

          {/* Timing & Account Meta */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 p-3.5 space-y-2 text-xs">
            {email && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Akun</span>
                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {email}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Sisa Masa Pembatasan</span>
              </span>
              <span className="font-semibold text-red-600 dark:text-red-400 tabular-nums">
                {remainingText}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Berakhir Pada</span>
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {expiresAtText}
              </span>
            </div>
            {!isAdminBan && warnings > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Catatan Peringatan</span>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {warnings}/10
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="yufa-press min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar Akun</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="yufa-press min-h-[40px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </motion.div>
    </div>
  );
}
