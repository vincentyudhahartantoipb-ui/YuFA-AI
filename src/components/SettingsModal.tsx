import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import {
  AI_LEVELS,
  formatJakartaDateTime,
  GENDER_OPTIONS,
  PERSONALITY_PRESETS,
} from '../lib/constants';
import {
  cancelDeletionRequestApi,
  cancelOwnPlanApi,
  redeemUpgradeCodeApi,
  submitDeletionRequestApi,
} from '../lib/api';
import type {
  AiLevelId,
  AppLanguage,
  ServerAccountStatus,
  ThemePreference,
  UsageCounts,
  UserProfile,
} from '../types';
import type { LegalDocType } from './LegalModal';
import { PlanEmblem } from './PlanEmblem';
import { UI_COPY } from '../lib/i18n';

export type SettingsTab = 'plan' | 'upgrade' | 'profile' | 'appearance';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  language: AppLanguage;
  userProfile: UserProfile;
  googlePhotoURL: string;
  serverStatus: ServerAccountStatus;
  onClose: () => void;
  onRefreshServerStatus: () => Promise<void>;
  onUpdateProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        'nickname' | 'photoURL' | 'birthDate' | 'gender' | 'personality' | 'themePreference'
      >
    >
  ) => Promise<void>;
  onOpenLegal: (docType: LegalDocType) => void;
  onLogout: () => Promise<void>;
  onExecuteDeleteAccount: () => Promise<void>;
}

export function SettingsModal({
  initialTab = 'plan',
  language,
  userProfile,
  googlePhotoURL,
  serverStatus,
  onClose,
  onRefreshServerStatus,
  onUpdateProfile,
  onOpenLegal,
  onLogout,
  onExecuteDeleteAccount,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const t = UI_COPY[language].settings;
  const levelCopies = UI_COPY[language].modeSelector.levels;

  // Upgrade code state
  const [codeInput, setCodeInput] = useState('');
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    ok: boolean;
    message: string;
    errorType?: string;
  } | null>(null);

  // Cancel plan confirmation
  const [confirmCancelPlan, setConfirmCancelPlan] = useState(false);
  const [cancelingPlan, setCancelingPlan] = useState(false);

  // Profile edit state
  const [nickname, setNickname] = useState(userProfile.nickname);
  const [photoURL, setPhotoURL] = useState(userProfile.photoURL);
  const [birthDate, setBirthDate] = useState(userProfile.birthDate);
  const [gender, setGender] = useState<UserProfile['gender']>(userProfile.gender);
  const isKnownPreset = (PERSONALITY_PRESETS as readonly string[]).includes(
    userProfile.personality
  );
  const [personalityPreset, setPersonalityPreset] = useState<string>(
    isKnownPreset ? userProfile.personality : '__custom__'
  );
  const [customPersonality, setCustomPersonality] = useState(
    isKnownPreset ? '' : userProfile.personality
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Account deletion request & execution state (non-admin only)
  const [confirmRequestDelete, setConfirmRequestDelete] = useState(false);
  const [confirmFinalDelete, setConfirmFinalDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault();
    setRedeemFeedback(null);
    const cleaned = codeInput.trim().toUpperCase();
    if (cleaned.length !== 8) {
      setRedeemFeedback({
        ok: false,
        message: 'Masukkan tepat 8 karakter kode upgrade.',
      });
      return;
    }
    setRedeemLoading(true);
    try {
      const res = await redeemUpgradeCodeApi(cleaned);
      setRedeemFeedback({
        ok: res.ok,
        message: res.message,
        errorType: res.errorType,
      });
      if (res.ok) {
        setCodeInput('');
        await onRefreshServerStatus();
      }
    } catch (err) {
      setRedeemFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal menukarkan kode.',
      });
    } finally {
      setRedeemLoading(false);
    }
  };

  const handleCancelPlan = async () => {
    setCancelingPlan(true);
    try {
      await cancelOwnPlanApi();
      setConfirmCancelPlan(false);
      await onRefreshServerStatus();
    } finally {
      setCancelingPlan(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    const cleanNick = nickname.trim();
    const cleanPers =
      personalityPreset === '__custom__' ? customPersonality.trim() : personalityPreset;

    if (!cleanNick || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !cleanPers) {
      setProfileMessage({
        ok: false,
        text: 'Nama panggilan, tanggal lahir, dan gaya interaksi wajib diisi.',
      });
      return;
    }

    setProfileSaving(true);
    try {
      await onUpdateProfile({
        nickname: cleanNick,
        photoURL: photoURL.trim(),
        birthDate,
        gender,
        personality: cleanPers,
      });
      setProfileMessage({ ok: true, text: 'Profil berhasil diperbarui.' });
    } catch (err) {
      setProfileMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleThemeChange = async (theme: ThemePreference) => {
    await onUpdateProfile({ themePreference: theme });
  };

  const handleRequestAccountDelete = async () => {
    if (serverStatus.isAdmin) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await submitDeletionRequestApi(userProfile.nickname);
      setConfirmRequestDelete(false);
      await onRefreshServerStatus();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal mengirim pengajuan hapus akun.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCancelDeletionRequest = async () => {
    if (serverStatus.isAdmin) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await cancelDeletionRequestApi();
      await onRefreshServerStatus();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal membatalkan pengajuan.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleFinalAccountDelete = async () => {
    if (serverStatus.isAdmin) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await onExecuteDeleteAccount();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus akun secara permanen.');
      setDeleteBusy(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'plan', label: t.tabs.plan },
    { id: 'upgrade', label: t.tabs.upgrade },
    { id: 'profile', label: t.tabs.profile },
    { id: 'appearance', label: t.tabs.appearance },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.985 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="yufa-liquid-glass w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70">
          <h2 id="settings-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="yufa-press min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto bg-slate-50/70 dark:bg-slate-950/40">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                if (t.id === 'appearance' || t.id === 'plan') {
                  void onRefreshServerStatus();
                }
              }}
              className={`yufa-press px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'plan' && (
            <div className="space-y-5">
              {/* Current Plan Summary */}
              <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <PlanEmblem plan={serverStatus.plan} size="lg" />
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.activePlanLabel}
                      </div>
                      <div className="text-xl font-bold text-blue-600 dark:text-blue-400">
                        {serverStatus.plan}
                      </div>
                      {serverStatus.plan !== 'Basic' && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {t.expiresLabel}{' '}
                          <span className="font-mono tabular-nums">
                            {formatJakartaDateTime(serverStatus.planExpiresAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('upgrade')}
                      className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium cursor-pointer"
                    >
                      {t.upgradeBtn}
                    </button>

                    {serverStatus.plan !== 'Basic' && !confirmCancelPlan && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelPlan(true)}
                        className="yufa-press min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.cancelPlanBtn}
                      </button>
                    )}
                  </div>
                </div>

                {confirmCancelPlan && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 space-y-3">
                    <p className="text-xs sm:text-sm text-red-800 dark:text-red-200">
                      Yakin ingin membatalkan paket {serverStatus.plan}? Akun akan langsung kembali ke
                      paket Basic dan sisa masa aktif tidak dapat dipulihkan.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={cancelingPlan}
                        onClick={handleCancelPlan}
                        className="yufa-press px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {cancelingPlan ? 'Memproses...' : 'Ya, Batalkan Sekarang'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelPlan(false)}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Daily Quota per Level */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.quotaTitle}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.quotaReset}
                  </span>
                </div>

                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
                  {AI_LEVELS.map((lvl) => {
                    const limit = serverStatus.limits[lvl.id as AiLevelId];
                    const used = serverStatus.usageToday[String(lvl.id) as keyof UsageCounts] ?? 0;
                    const locked = limit === 0;
                    const remaining = limit === null ? null : Math.max(0, limit - used);
                    const lvlName = levelCopies[lvl.id].name;

                    return (
                      <div
                        key={lvl.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 bg-white/65 dark:bg-slate-950/35"
                      >
                        <div>
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {lvl.id}. {lvlName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            YuFA {lvl.mode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0'} · {lvl.minPlan}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums text-xs sm:text-sm">
                          {locked ? (
                            <span className="text-slate-400 dark:text-slate-500">{t.locked}</span>
                          ) : remaining === null || limit === null ? (
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              {t.unlimited}
                            </span>
                          ) : (
                            <span className="text-slate-900 dark:text-slate-100 font-semibold">
                              {t.remainingOf(remaining, limit)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'upgrade' && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Masukkan Kode Upgrade 8 Karakter
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  Tukarkan kode 8 karakter untuk mengaktifkan paket Max atau Ultra secara langsung.
                </p>
              </div>

              <form onSubmit={handleRedeem} className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      maxLength={8}
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="Contoh: A7K9M2P4"
                      aria-label="Kode upgrade 8 karakter"
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-base tracking-widest uppercase text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={redeemLoading}
                    className="yufa-press min-h-[48px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {redeemLoading ? 'Memeriksa...' : 'Aktifkan Kode'}
                  </button>
                </div>

                {redeemFeedback && (
                  <div
                    role="alert"
                    className={`rounded-xl p-4 border flex items-start gap-3 ${
                      redeemFeedback.ok
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                        : redeemFeedback.errorType === 'ALREADY_USED'
                        ? 'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/70 text-red-900 dark:text-red-100 ring-2 ring-red-500/20'
                        : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {redeemFeedback.ok ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 text-xs sm:text-sm">
                      {redeemFeedback.errorType === 'ALREADY_USED' && (
                        <div className="font-bold tracking-tight">
                          PERINGATAN: KODE SUDAH PERNAH DIGUNAKAN
                        </div>
                      )}
                      <p>{redeemFeedback.message}</p>
                    </div>
                  </div>
                )}
              </form>

              <div className="yufa-liquid-card rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-4 space-y-3 text-xs text-slate-600 dark:text-slate-400">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Perbandingan Paket
                </div>
                <div className="flex items-center gap-3">
                  <PlanEmblem plan="Basic" size="md" />
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">Basic:</strong> YuFA Earth
                    1.0 level Standar tanpa batas harian.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <PlanEmblem plan="Max" size="md" />
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">Max:</strong> Membuka level
                    Kecepatan (750/hari) dan Kepintaran (300/hari) dengan peningkatan kualitas +5%.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <PlanEmblem plan="Ultra" size="md" />
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">Ultra:</strong> Semua
                    kapasitas Max ditambah YuFA Galaxy 1.2 eksklusif untuk Penalaran (2.000/hari)
                    dan Research Mendalam (500/hari).
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-3.5">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt={nickname}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0">
                    {(nickname || 'Y')[0].toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <label
                    htmlFor="prof-photo"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    URL Foto Profil
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="prof-photo"
                      type="url"
                      maxLength={1000}
                      value={photoURL}
                      onChange={(e) => setPhotoURL(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {googlePhotoURL && photoURL !== googlePhotoURL && (
                      <button
                        type="button"
                        onClick={() => setPhotoURL(googlePhotoURL)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                      >
                        Pakai Google
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="prof-nickname"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Nama Panggilan
                </label>
                <input
                  id="prof-nickname"
                  type="text"
                  required
                  maxLength={50}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="prof-dob"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Tanggal Lahir
                  </label>
                  <input
                    id="prof-dob"
                    type="date"
                    required
                    max={new Date().toISOString().split('T')[0]}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="prof-gender"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Gender
                  </label>
                  <select
                    id="prof-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as UserProfile['gender'])}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                <label
                  htmlFor="prof-personality"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Gaya Interaksi
                </label>
                <select
                  id="prof-personality"
                  value={personalityPreset}
                  onChange={(e) => setPersonalityPreset(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {PERSONALITY_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="__custom__">Tulis sendiri...</option>
                </select>
                {personalityPreset === '__custom__' && (
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={customPersonality}
                    onChange={(e) => setCustomPersonality(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}
              </div>

              {profileMessage && (
                <div
                  role="status"
                  className={`rounded-xl px-4 py-2.5 text-xs ${
                    profileMessage.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60'
                  }`}
                >
                  {profileMessage.text}
                </div>
              )}

              <button
                type="submit"
                disabled={profileSaving}
                className="yufa-press min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {profileSaving ? 'Menyimpan...' : 'Simpan Profil'}
              </button>
            </form>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.themeTitle}
                </h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'system', label: t.themeSystem, Icon: Monitor },
                      { id: 'light', label: t.themeLight, Icon: Sun },
                      { id: 'dark', label: t.themeDark, Icon: Moon },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void handleThemeChange(id)}
                      className={`yufa-press min-h-[48px] flex flex-col sm:flex-row items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer ${
                        userProfile.themePreference === id
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 bg-white/65 dark:bg-slate-950/50 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.legalTitle}
                </h3>
                <div className="flex flex-wrap gap-3 text-xs sm:text-sm">
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacy')}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {t.privacyPolicy}
                  </button>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {t.termsOfService}
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <button
                  type="button"
                  onClick={onLogout}
                  className="yufa-press min-h-[44px] flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/75 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.logoutBtn}</span>
                </button>
              </div>

              {!serverStatus.isAdmin && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
                      Hapus Akun
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Penghapusan akun bersifat permanen dan hanya dapat dijalankan setelah pengajuan
                      Anda disetujui (ACC) oleh admin di Panel Admin.
                    </p>
                  </div>

                  {deleteError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
                    >
                      {deleteError}
                    </div>
                  )}

                  {serverStatus.deletionRequest?.status === 'pending' && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 space-y-3">
                      <div className="space-y-1">
                        <div className="text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
                          Menunggu Persetujuan (ACC) Admin
                        </div>
                        <div className="text-xs text-amber-800 dark:text-amber-300 font-mono tabular-nums">
                          Diajukan: {formatJakartaDateTime(serverStatus.deletionRequest.requestedAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={handleCancelDeletionRequest}
                        className="yufa-press min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-950 cursor-pointer disabled:opacity-60"
                      >
                        {deleteBusy ? 'Memproses...' : 'Batalkan Pengajuan'}
                      </button>
                    </div>
                  )}

                  {serverStatus.deletionRequest?.status === 'approved' && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 space-y-3">
                      <div className="space-y-1">
                        <div className="text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                          Pengajuan Hapus Akun Telah Di-ACC Admin
                        </div>
                        <div className="text-xs text-emerald-800 dark:text-emerald-300 font-mono tabular-nums">
                          Disetujui: {formatJakartaDateTime(serverStatus.deletionRequest.reviewedAt)}
                        </div>
                      </div>

                      {!confirmFinalDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmFinalDelete(true)}
                          className="yufa-press min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Hapus Akun Permanen</span>
                        </button>
                      ) : (
                        <div className="space-y-2.5 pt-2 border-t border-emerald-200 dark:border-emerald-800/60">
                          <p className="text-xs text-red-700 dark:text-red-300 font-medium">
                            Semua riwayat percakapan dan data profil Anda akan dihapus permanen. Lanjutkan?
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={deleteBusy}
                              onClick={handleFinalAccountDelete}
                              className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                            >
                              {deleteBusy ? 'Menghapus Akun...' : 'Ya, Hapus Permanen Sekarang'}
                            </button>
                            <button
                              type="button"
                              disabled={deleteBusy}
                              onClick={() => setConfirmFinalDelete(false)}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(!serverStatus.deletionRequest ||
                    serverStatus.deletionRequest.status === 'rejected') && (
                    <div className="space-y-3">
                      {serverStatus.deletionRequest?.status === 'rejected' && (
                        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                          Pengajuan hapus akun sebelumnya ditolak oleh admin pada{' '}
                          <span className="font-mono tabular-nums">
                            {formatJakartaDateTime(serverStatus.deletionRequest.reviewedAt)}
                          </span>
                          .
                        </div>
                      )}

                      {!confirmRequestDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRequestDelete(true)}
                          className="yufa-press min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm font-medium hover:bg-red-100 dark:hover:bg-red-950/60 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Hapus Akun</span>
                        </button>
                      ) : (
                        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 space-y-3">
                          <p className="text-xs sm:text-sm text-red-800 dark:text-red-200">
                            Kirim pengajuan hapus akun ke admin? Akun Anda baru bisa dihapus setelah
                            mendapatkan persetujuan (ACC) dari admin.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={deleteBusy}
                              onClick={handleRequestAccountDelete}
                              className="yufa-press min-h-[38px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                            >
                              {deleteBusy ? 'Mengirim...' : 'Ajukan Hapus Akun'}
                            </button>
                            <button
                              type="button"
                              disabled={deleteBusy}
                              onClick={() => setConfirmRequestDelete(false)}
                              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
