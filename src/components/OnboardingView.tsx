import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { GENDER_OPTIONS, PERSONALITY_PRESETS } from '../lib/constants';
import type { UserProfile } from '../types';
import { LegalModal, type LegalDocType } from './LegalModal';

interface OnboardingViewProps {
  email: string;
  defaultNickname: string;
  photoURL: string;
  onComplete: (data: {
    nickname: string;
    fullName?: string;
    birthDate: string;
    gender: UserProfile['gender'];
    personality: string;
    policyAcceptedAt: string;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function OnboardingView({
  email,
  defaultNickname,
  photoURL,
  onComplete,
  onLogout,
}: OnboardingViewProps) {
  const [nickname, setNickname] = useState(defaultNickname.slice(0, 50));
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<UserProfile['gender']>('Memilih tidak menyebutkan');
  const [selectedPreset, setSelectedPreset] = useState<string>(PERSONALITY_PRESETS[0]);
  const [customPersonality, setCustomPersonality] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [legalPreview, setLegalPreview] = useState<LegalDocType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isCustom = selectedPreset === '__custom__';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanNickname = nickname.trim();
    const personality = isCustom ? customPersonality.trim() : selectedPreset;

    if (!cleanNickname) {
      setError('Nama panggilan wajib diisi agar YuFA dapat menyapa Anda.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError('Silakan pilih tanggal lahir Anda.');
      return;
    }
    if (!personality) {
      setError('Pilih atau tuliskan gaya interaksi yang Anda inginkan.');
      return;
    }
    if (!policyAccepted) {
      setError(
        'Anda wajib mencentang persetujuan Kebijakan Layanan & Privasi YuFA sebelum melanjutkan.'
      );
      return;
    }

    setSaving(true);
    try {
      await onComplete({
        nickname: cleanNickname,
        fullName: fullName.trim() || undefined,
        birthDate,
        gender,
        personality,
        policyAcceptedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#09101d] px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="yufa-liquid-glass w-full max-w-lg rounded-2xl p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Lengkapi Profil Anda
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[220px] sm:max-w-xs">
              {email}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            Keluar
          </button>
        </div>

        <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800">
          {photoURL ? (
            <img
              src={photoURL}
              alt="Foto profil"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0">
              {(nickname || 'Y')[0].toUpperCase()}
            </div>
          )}
          <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Foto profil awal diambil dari akun Google Anda dan dapat diganti atau dihapus kapan saja
            melalui Pengaturan &gt; Profil.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="onb-nickname"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Nama Panggilan *
              </label>
              <input
                id="onb-nickname"
                type="text"
                required
                maxLength={50}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Contoh: Budi, Sinta"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="onb-fullname"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Nama Lengkap (Opsional)
              </label>
              <input
                id="onb-fullname"
                type="text"
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Opsional"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="onb-dob"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Tanggal Lahir *
              </label>
              <input
                id="onb-dob"
                type="date"
                required
                max={new Date().toISOString().split('T')[0]}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="onb-gender"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Gender
              </label>
              <select
                id="onb-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as UserProfile['gender'])}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {GENDER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Gaya Interaksi (Personality)
            </span>
            <div className="grid grid-cols-1 gap-2">
              {PERSONALITY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSelectedPreset(preset)}
                  className={`yufa-press text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer ${
                    selectedPreset === preset
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-medium'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedPreset('__custom__')}
                className={`yufa-press text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer ${
                  isCustom
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-medium'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                Tulis sendiri preferensi gaya bicara...
              </button>
            </div>

            {isCustom && (
              <textarea
                rows={2}
                maxLength={200}
                value={customPersonality}
                onChange={(e) => setCustomPersonality(e.target.value)}
                placeholder="Contoh: Jelaskan seperti mentor coding dengan contoh nyata..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}
          </div>

          {/* Mandatory Policy & Privacy Agreement Checkbox */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/45 p-3.5 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policyAccepted}
                onChange={(e) => setPolicyAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0 cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Saya menyetujui{' '}
                <button
                  type="button"
                  onClick={() => setLegalPreview('terms')}
                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                >
                  Kebijakan Layanan
                </button>{' '}
                dan{' '}
                <button
                  type="button"
                  onClick={() => setLegalPreview('privacy')}
                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                >
                  Kebijakan Privasi
                </button>{' '}
                YuFA AI, termasuk aturan pembatasan akun jika terjadi pelanggaran, perlindungan
                pengguna di bawah usia 18 tahun, serta pemanfaatan percakapan reguler non-privasi
                untuk peningkatan kualitas model AI YuFA. YuFA menjaga kerahasiaan data terdaftar,
                tidak menyalahgunakannya, dan melindungi percakapan pribadi serta Pesan Sementara.
              </span>
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="yufa-press w-full min-h-[48px] inline-flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium text-sm px-5 py-3 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Mulai Menggunakan YuFA'}
          </button>
        </form>
      </motion.div>

      {legalPreview && <LegalModal docType={legalPreview} onClose={() => setLegalPreview(null)} />}
    </div>
  );
}
