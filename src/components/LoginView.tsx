import { useState } from 'react';
import { motion } from 'motion/react';
import { BrandLogo } from './BrandLogo';
import { LegalModal, type LegalDocType } from './LegalModal';
import { YuFAWordmark } from './YuFAWordmark';

interface LoginViewProps {
  onGoogleLogin: () => Promise<void>;
  authError: string | null;
}

export function LoginView({ onGoogleLogin, authError }: LoginViewProps) {
  const [submitting, setSubmitting] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const handleLogin = async () => {
    setSubmitting(true);
    try {
      await onGoogleLogin();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-between bg-slate-50 dark:bg-[#09101d] px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex-1 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="yufa-liquid-glass w-full max-w-md rounded-2xl p-7 sm:p-9 space-y-7"
        >
          <div className="flex flex-col items-center text-center space-y-4">
            <BrandLogo size="lg" />
            <div className="space-y-3">
              <h1 className="flex justify-center">
                <YuFAWordmark size="xl" />
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Asisten percakapan universal yang cepat, stabil, dan siap membantu tugas harian hingga
                riset mendalam.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 gap-2.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <span className="font-semibold text-blue-600 dark:text-blue-400">Earth 1.0</span>
                <span>Cepat, stabil, dan andal untuk produktivitas sehari-hari.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="font-semibold text-blue-600 dark:text-blue-400">Galaxy 1.2</span>
                <span>Penalaran matematis presisi dan riset dengan sumber kredibel.</span>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={submitting}
              className="yufa-press w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium text-sm px-5 py-3 shadow-sm cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#ffffff"
                  d="M21.8 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.49a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.48z"
                />
                <path
                  fill="#dbeafe"
                  d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.97-3.46.97-2.66 0-4.91-1.8-5.72-4.22H2.87v2.64A10 10 0 0 0 12 22z"
                />
                <path
                  fill="#bfdbfe"
                  d="M6.28 13.72a6.01 6.01 0 0 1 0-3.44V7.64H2.87a10 10 0 0 0 0 8.72l3.41-2.64z"
                />
                <path
                  fill="#eff6ff"
                  d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2A10 10 0 0 0 2.87 7.64l3.41 2.64C7.09 7.86 9.34 6.06 12 6.06z"
                />
              </svg>
              <span>{submitting ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        </motion.div>
      </div>

      <footer className="mt-6 flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={() => setLegalDoc('privacy')}
          className="hover:text-blue-600 dark:hover:text-blue-400 underline-offset-4 hover:underline cursor-pointer"
        >
          Kebijakan Privasi
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => setLegalDoc('terms')}
          className="hover:text-blue-600 dark:hover:text-blue-400 underline-offset-4 hover:underline cursor-pointer"
        >
          Syarat Layanan
        </button>
      </footer>

      {legalDoc && <LegalModal docType={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
