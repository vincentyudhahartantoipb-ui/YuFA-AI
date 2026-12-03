import { Eye, EyeOff, Lock, LogOut } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { verifyChatLockApi } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import { YuFAWordmark } from './YuFAWordmark';

interface ChatLockGateProps {
  nickname: string;
  email: string;
  hapticEnabled?: boolean;
  onUnlocked: () => void;
  onLogout: () => Promise<void>;
}

export function ChatLockGate({
  nickname,
  email,
  hapticEnabled = true,
  onUnlocked,
  onLogout,
}: ChatLockGateProps) {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = code.trim();
    if (!/^[a-zA-Z0-9]{6}$/.test(clean)) {
      triggerHaptic(hapticEnabled, 'warning');
      setError('Masukkan tepat 6 karakter berupa angka, huruf, atau alfanumerik.');
      return;
    }

    setVerifying(true);
    try {
      await verifyChatLockApi(clean);
      triggerHaptic(hapticEnabled, 'success');
      onUnlocked();
    } catch (err) {
      triggerHaptic(hapticEnabled, 'warning');
      setError(err instanceof Error ? err.message : 'Kode kunci tidak sesuai.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#09101d] px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className="yufa-liquid-glass w-full max-w-md rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/12 dark:bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Lock className="w-6 h-6" />
          </div>
          <YuFAWordmark size="md" />
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Riwayat Chat Terkunci
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Akun <span className="font-semibold">{nickname}</span> ({email}) dilindungi oleh Kunci
              Chat. Masukkan kode 6 karakter Anda untuk membuka percakapan.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="chat-lock-unlock-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Kata Sandi Kunci Chat (6 Karakter)
            </label>
            <div className="relative">
              <input
                id="chat-lock-unlock-input"
                type={showCode ? 'text' : 'password'}
                autoFocus
                maxLength={6}
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                placeholder="6 karakter"
                className="w-full min-h-[48px] pl-4 pr-11 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-center text-lg tracking-[0.35em] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'Sembunyikan kode' : 'Tampilkan kode'}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || code.trim().length !== 6}
            className="yufa-press w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-55 text-white text-sm font-semibold cursor-pointer"
          >
            {verifying ? 'Memverifikasi...' : 'Buka Kunci Chat'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex justify-center">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar dari Akun Ini</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
