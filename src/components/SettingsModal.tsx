import {
  AlertTriangle,
  Bell,
  BookOpenText,
  Brain,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  User,
  Vibrate,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, useState, type ChangeEvent, type FormEvent, type TouchEvent } from 'react';
import {
  cancelDeletionRequestApi,
  cancelOwnPlanApi,
  clearReflectionApi,
  deleteMemoryItemApi,
  redeemUpgradeCodeApi,
  submitDeletionRequestApi,
  updateChatLockApi,
} from '../lib/api';
import {
  AI_LEVELS,
  formatJakartaDateTime,
  GENDER_OPTIONS,
  PERSONALITY_PRESETS,
} from '../lib/constants';
import { triggerHaptic } from '../lib/haptics';
import { UI_COPY } from '../lib/i18n';
import type {
  AdaptationLevel,
  AdaptationStyle,
  AiLevelId,
  AppLanguage,
  RestReminderSettings,
  ServerAccountStatus,
  ThemePreference,
  UsageCounts,
  UserProfile,
} from '../types';
import type { LegalDocType } from './LegalModal';
import { PlanEmblem } from './PlanEmblem';

export type SettingsTab =
  | 'profile'
  | 'billing'
  | 'reflection'
  | 'reminders'
  | 'privacy'
  | 'capabilities'
  | 'appearance';

const SETTINGS_TAB_ORDER: SettingsTab[] = [
  'profile',
  'billing',
  'reflection',
  'reminders',
  'privacy',
  'capabilities',
  'appearance',
];

const ADAPTATION_LEVEL_OPTIONS: Array<{
  id: AdaptationLevel;
  title: string;
  desc: string;
}> = [
  {
    id: 'light',
    title: 'Ringan',
    desc: 'Mengikuti profil dasar dan gaya sapaan tanpa banyak menyesuaikan nada.',
  },
  {
    id: 'medium',
    title: 'Menengah',
    desc: 'Menyesuaikan ritme penjelasan, contoh, dan gaya bahasa sesuai kebiasaan Anda.',
  },
  {
    id: 'deep',
    title: 'Mendalam',
    desc: 'Mengintegrasikan konteks percakapan, tingkat pemahaman, dan preferensi kerja secara menyeluruh.',
  },
];

const ADAPTATION_STYLE_OPTIONS: Array<{
  id: AdaptationStyle;
  title: string;
  desc: string;
}> = [
  {
    id: 'balanced',
    title: 'Seimbang & Adaptif',
    desc: 'Menyesuaikan ritme obrolan, kehangatan, dan kedalaman secara natural.',
  },
  {
    id: 'empathetic',
    title: 'Hangat & Mengenal',
    desc: 'Lebih akrab, peka terhadap konteks pribadi, dan mengingat preferensi sapaan.',
  },
  {
    id: 'concise',
    title: 'Ringkas & Efisien',
    desc: 'Langsung ke inti tanpa basa-basi, padat, dan cepat dibaca.',
  },
  {
    id: 'analytical',
    title: 'Terstruktur & Kritis',
    desc: 'Penjelasan sistematis, bertahap, berbasis alasan, dan teliti.',
  },
  {
    id: 'creative',
    title: 'Eksploratif & Kreatif',
    desc: 'Kaya analogi segar, gagasan baru, dan sudut pandang luas.',
  },
];

async function compressGalleryImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar dari galeri (JPG, PNG, atau WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar dari galeri.'));
      el.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) {
      throw new Error('Ukuran gambar tidak valid.');
    }

    const side = Math.min(srcWidth, srcHeight);
    const sx = Math.floor((srcWidth - side) / 2);
    const sy = Math.floor((srcHeight - side) / 2);

    const attempts: Array<{ size: number; quality: number }> = [
      { size: 160, quality: 0.82 },
      { size: 128, quality: 0.74 },
      { size: 96, quality: 0.65 },
    ];

    for (const attempt of attempts) {
      const canvas = document.createElement('canvas');
      canvas.width = attempt.size;
      canvas.height = attempt.size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');
      ctx.drawImage(img, sx, sy, side, side, 0, 0, attempt.size, attempt.size);
      const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      if (dataUrl.length <= 28000) {
        return dataUrl;
      }
    }

    throw new Error('Ukuran gambar terlalu besar setelah dikompresi. Pilih gambar lain.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface SettingsModalProps {
  initialTab?: SettingsTab;
  language: AppLanguage;
  userProfile: UserProfile;
  serverStatus: ServerAccountStatus;
  onClose: () => void;
  onRefreshServerStatus: () => Promise<void>;
  onUpdateProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        | 'nickname'
        | 'fullName'
        | 'photoURL'
        | 'birthDate'
        | 'gender'
        | 'personality'
        | 'themePreference'
        | 'adaptationEnabled'
        | 'adaptationLevel'
        | 'adaptationStyle'
        | 'adaptationFocus'
        | 'learnFromChat'
        | 'memoryEnabled'
        | 'sensitiveMemoryEnabled'
        | 'hapticEnabled'
        | 'reminders'
      >
    >
  ) => Promise<void>;
  onOpenLegal: (docType: LegalDocType) => void;
  onOpenUpgradePopup: () => void;
  onOpenPlanSpotlight?: () => void;
  onPlanRedeemed?: (plan: 'Max' | 'Ultra', planExpiresAt: string | null, message: string) => void;
  onLockChatNow?: () => void;
  onLogout: () => Promise<void>;
  onExecuteDeleteAccount: () => Promise<void>;
}

export function SettingsModal({
  initialTab = 'profile',
  language,
  userProfile,
  serverStatus,
  onClose,
  onRefreshServerStatus,
  onUpdateProfile,
  onOpenLegal,
  onOpenUpgradePopup,
  onOpenPlanSpotlight,
  onPlanRedeemed,
  onLockChatNow,
  onLogout,
  onExecuteDeleteAccount,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [swipeDir, setSwipeDir] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const t = UI_COPY[language].settings;
  const levelCopies = UI_COPY[language].modeSelector.levels;
  const hapticEnabled = userProfile.hapticEnabled ?? serverStatus.hapticEnabled ?? true;

  // === Tab 1: Profile + AI Adaptation ===
  const [nickname, setNickname] = useState(userProfile.nickname);
  const [fullName, setFullName] = useState(userProfile.fullName ?? serverStatus.fullName ?? '');
  const [photoURL, setPhotoURL] = useState(userProfile.photoURL);
  const [photoBusy, setPhotoBusy] = useState(false);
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
  const [adaptationEnabled, setAdaptationEnabled] = useState<boolean>(
    userProfile.adaptationEnabled ?? true
  );
  const [adaptationLevel, setAdaptationLevel] = useState<AdaptationLevel>(
    userProfile.adaptationLevel ?? serverStatus.adaptationLevel ?? 'medium'
  );
  const [adaptationStyle, setAdaptationStyle] = useState<AdaptationStyle>(
    userProfile.adaptationStyle ?? 'balanced'
  );
  const [learnFromChat, setLearnFromChat] = useState<boolean>(
    userProfile.learnFromChat ?? true
  );
  const [adaptationFocus, setAdaptationFocus] = useState<string>(
    userProfile.adaptationFocus ?? ''
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // === Tab 2: Billing ===
  const [codeInput, setCodeInput] = useState('');
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    ok: boolean;
    message: string;
    errorType?: string;
  } | null>(null);
  const [confirmCancelPlan, setConfirmCancelPlan] = useState(false);
  const [cancelingPlan, setCancelingPlan] = useState(false);
  const [cancelPlanNotice, setCancelPlanNotice] = useState<string | null>(null);

  // === Tab 3: Reflection ===
  const [clearingReflection, setClearingReflection] = useState(false);

  // === Tab 4: Reminders ===
  const [remState, setRemState] = useState<RestReminderSettings>(
    userProfile.reminders ??
      serverStatus.reminders ?? {
        enabled: false,
        intervalMinutes: 60,
        dailyTime: '',
        note: '',
      }
  );
  const [remSaving, setRemSaving] = useState(false);
  const [remMessage, setRemMessage] = useState<string | null>(null);

  // === Tab 5: Privacy & Security ===
  const [chatLockCurrentCode, setChatLockCurrentCode] = useState('');
  const [chatLockNewCode, setChatLockNewCode] = useState('');
  const [showLockCodes, setShowLockCodes] = useState(false);
  const [chatLockBusy, setChatLockBusy] = useState(false);
  const [chatLockFeedback, setChatLockFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [confirmRequestDelete, setConfirmRequestDelete] = useState(false);
  const [confirmFinalDelete, setConfirmFinalDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // === Tab 6: Capabilities & Memory ===
  const [memoryBusy, setMemoryBusy] = useState(false);

  // Handlers
  const handleGalleryFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileMessage(null);
    setPhotoBusy(true);
    try {
      const compressed = await compressGalleryImage(file);
      setPhotoURL(compressed);
      setProfileMessage({
        ok: true,
        text: 'Foto galeri dipilih. Tekan "Simpan Profil & Adaptasi" untuk menerapkan.',
      });
    } catch (err) {
      setProfileMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memproses foto galeri.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSaveProfileAndAdaptation = async (e: FormEvent) => {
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
        fullName: fullName.trim(),
        photoURL: photoURL.trim(),
        birthDate,
        gender,
        personality: cleanPers,
        adaptationEnabled,
        adaptationLevel,
        adaptationStyle,
        adaptationFocus: adaptationFocus.trim().slice(0, 300),
        learnFromChat,
      });
      triggerHaptic(hapticEnabled, 'success');
      setProfileMessage({ ok: true, text: 'Profil dan pengaturan adaptasi berhasil disimpan.' });
    } catch (err) {
      setProfileMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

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
        triggerHaptic(hapticEnabled, 'success');
        setCodeInput('');
        await onRefreshServerStatus();
        if (res.plan === 'Max' || res.plan === 'Ultra') {
          onPlanRedeemed?.(res.plan, res.planExpiresAt ?? null, res.message);
        }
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
    setCancelPlanNotice(null);
    try {
      await cancelOwnPlanApi();
      triggerHaptic(hapticEnabled, 'medium');
      setConfirmCancelPlan(false);
      await onRefreshServerStatus();
      setCancelPlanNotice(
        'Langganan dibatalkan. Masa berlaku paket Anda tetap aktif hingga tanggal berakhir yang tertera.'
      );
    } finally {
      setCancelingPlan(false);
    }
  };

  const handleClearReflection = async () => {
    setClearingReflection(true);
    try {
      await clearReflectionApi();
      triggerHaptic(hapticEnabled, 'light');
      await onRefreshServerStatus();
    } finally {
      setClearingReflection(false);
    }
  };

  const handleSaveReminders = async (e: FormEvent) => {
    e.preventDefault();
    setRemSaving(true);
    setRemMessage(null);
    try {
      await onUpdateProfile({ reminders: remState });
      triggerHaptic(hapticEnabled, 'success');
      setRemMessage('Pengaturan pengingat & waktu istirahat berhasil disimpan.');
    } catch (err) {
      setRemMessage(err instanceof Error ? err.message : 'Gagal menyimpan pengingat.');
    } finally {
      setRemSaving(false);
    }
  };

  const handleChatLockAction = async (enabled: boolean) => {
    setChatLockFeedback(null);
    const cleanNew = chatLockNewCode.trim();
    const cleanCurrent = chatLockCurrentCode.trim();

    if (enabled && !serverStatus.chatLockEnabled && !/^[a-zA-Z0-9]{6}$/.test(cleanNew)) {
      setChatLockFeedback({
        ok: false,
        text: 'Masukkan tepat 6 karakter berupa angka, huruf, atau kombinasi alfanumerik.',
      });
      return;
    }

    if (cleanNew && !/^[a-zA-Z0-9]{6}$/.test(cleanNew)) {
      setChatLockFeedback({
        ok: false,
        text: 'Kode kunci baru harus tepat 6 karakter angka/alfabet/alfanumerik.',
      });
      return;
    }

    setChatLockBusy(true);
    try {
      const res = await updateChatLockApi({
        enabled,
        newCode: cleanNew || undefined,
        currentCode: cleanCurrent || undefined,
      });
      triggerHaptic(hapticEnabled, 'success');
      setChatLockCurrentCode('');
      setChatLockNewCode('');
      await onRefreshServerStatus();
      setChatLockFeedback({
        ok: true,
        text: res.chatLockEnabled
          ? 'Kunci Chat aktif. Setiap sesi login baru perlu memasukkan kode 6 karakter Anda.'
          : 'Kunci Chat telah dinonaktifkan.',
      });
    } catch (err) {
      setChatLockFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memperbarui Kunci Chat.',
      });
    } finally {
      setChatLockBusy(false);
    }
  };

  const handleDeleteMemory = async (id?: string) => {
    setMemoryBusy(true);
    try {
      await deleteMemoryItemApi(id);
      triggerHaptic(hapticEnabled, 'light');
      await onRefreshServerStatus();
    } finally {
      setMemoryBusy(false);
    }
  };

  const handleToggleCapability = async (
    key: 'memoryEnabled' | 'sensitiveMemoryEnabled' | 'hapticEnabled',
    nextVal: boolean
  ) => {
    if (key === 'hapticEnabled' && nextVal) {
      triggerHaptic(true, 'medium');
    } else {
      triggerHaptic(hapticEnabled, 'light');
    }
    await onUpdateProfile({ [key]: nextVal });
  };

  const handleThemeChange = async (theme: ThemePreference) => {
    triggerHaptic(hapticEnabled, 'light');
    try {
      await onUpdateProfile({ themePreference: theme });
    } catch (err) {
      console.warn('Theme update failed:', err);
    }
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

  const tabs: Array<{ id: SettingsTab; label: string; Icon: typeof User }> = [
    { id: 'profile', label: t.tabs.profile, Icon: User },
    { id: 'billing', label: t.tabs.billing, Icon: CreditCard },
    { id: 'reflection', label: t.tabs.reflection, Icon: BookOpenText },
    { id: 'reminders', label: t.tabs.reminders, Icon: Bell },
    { id: 'privacy', label: t.tabs.privacy, Icon: ShieldCheck },
    { id: 'capabilities', label: t.tabs.capabilities, Icon: Brain },
    { id: 'appearance', label: t.tabs.appearance, Icon: Sun },
  ];

  const selectTab = (nextTab: SettingsTab) => {
    triggerHaptic(hapticEnabled, 'light');
    const currentIdx = SETTINGS_TAB_ORDER.indexOf(activeTab);
    const nextIdx = SETTINGS_TAB_ORDER.indexOf(nextTab);
    setSwipeDir(nextIdx >= currentIdx ? 1 : -1);
    setActiveTab(nextTab);
    if (nextTab === 'billing' || nextTab === 'reflection' || nextTab === 'capabilities') {
      void onRefreshServerStatus();
    }
  };

  const handleBodyTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select')) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.changedTouches[0];
    if (touch) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleBodyTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.25) return;

    const currentIdx = SETTINGS_TAB_ORDER.indexOf(activeTab);
    if (dx < 0 && currentIdx < SETTINGS_TAB_ORDER.length - 1) {
      selectTab(SETTINGS_TAB_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      selectTab(SETTINGS_TAB_ORDER[currentIdx - 1]);
    }
  };

  const memories = serverStatus.memories ?? [];
  const reflection = serverStatus.reflection30d;
  const memoryEnabled = userProfile.memoryEnabled ?? serverStatus.memoryEnabled ?? true;
  const sensitiveMemoryEnabled =
    userProfile.sensitiveMemoryEnabled ?? serverStatus.sensitiveMemoryEnabled ?? true;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        className="yufa-liquid-glass w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-800/70">
          <div className="min-w-0">
            <h2 id="settings-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.title}
            </h2>
            <p className="sm:hidden text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Geser kiri atau kanan untuk berpindah kategori
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="yufa-tap min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grouped Navigation Tabs */}
        <div className="flex items-center gap-1 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto bg-slate-50/85 dark:bg-slate-950/50">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectTab(id)}
              className={`yufa-tap inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Swipeable Body */}
        <div
          onTouchStart={handleBodyTouchStart}
          onTouchEnd={handleBodyTouchEnd}
          className="flex-1 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5"
        >
          <motion.div
            key={activeTab}
            initial={swipeDir === 0 ? false : { opacity: 0, x: swipeDir * 14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: 'transform, opacity' }}
            className="space-y-5"
          >
            {/* 1. PROFIL & ADAPTASI */}
            {activeTab === 'profile' && (
              <form onSubmit={handleSaveProfileAndAdaptation} className="space-y-5">
                {/* Photo */}
                <div className="flex items-center gap-3.5">
                  {photoURL ? (
                    <img
                      src={photoURL}
                      alt={nickname}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0">
                      {(nickname || 'Y')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Foto Profil (Edit / Ubah / Hapus)
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleGalleryFileChange(e)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="yufa-press min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{photoBusy ? 'Memproses...' : 'Ubah dari Galeri'}</span>
                      </button>
                      {photoURL && (
                        <button
                          type="button"
                          disabled={photoBusy}
                          onClick={() => {
                            setPhotoURL('');
                            setProfileMessage({
                              ok: true,
                              text: 'Foto dihapus. Simpan profil untuk menerapkan.',
                            });
                          }}
                          className="yufa-tap min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Foto</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="prof-nickname"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Nama Panggilan *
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

                  <div className="space-y-1.5">
                    <label
                      htmlFor="prof-fullname"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Nama Lengkap (Opsional)
                    </label>
                    <input
                      id="prof-fullname"
                      type="text"
                      maxLength={100}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Opsional"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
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
                    Gaya Interaksi Dasar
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

                {/* Adaptasi Pengguna dengan AI */}
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
                  <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Adaptasi Pengguna dengan AI</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          Menyelaraskan gaya bahasa, tingkat kedalaman, dan pola pembahasan YuFA dengan
                          kebutuhan Anda.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={adaptationEnabled}
                        onClick={() => setAdaptationEnabled((prev) => !prev)}
                        className={`yufa-tap relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors cursor-pointer ${
                          adaptationEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                            adaptationEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Pelajari Konteks Percakapan
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Menangkap pola diskusi dan preferensi Anda selama percakapan berlangsung.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={learnFromChat}
                        disabled={!adaptationEnabled}
                        onClick={() => setLearnFromChat((prev) => !prev)}
                        className={`yufa-tap relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer disabled:opacity-45 ${
                          learnFromChat && adaptationEnabled
                            ? 'bg-blue-600'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                            learnFromChat && adaptationEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Level Tingkatan Adaptasi */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tingkat Adaptasi
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {ADAPTATION_LEVEL_OPTIONS.map((opt) => {
                        const selected = adaptationLevel === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!adaptationEnabled}
                            onClick={() => setAdaptationLevel(opt.id)}
                            className={`yufa-tap text-left rounded-xl border p-3 cursor-pointer disabled:opacity-50 ${
                              selected
                                ? 'border-blue-600 bg-blue-50/90 dark:bg-blue-950/45 text-blue-900 dark:text-blue-100'
                                : 'yufa-liquid-card border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <div className="text-xs font-semibold">{opt.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Karakter Adaptasi */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Karakter Adaptasi
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ADAPTATION_STYLE_OPTIONS.map((opt) => {
                        const selected = adaptationStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!adaptationEnabled}
                            onClick={() => setAdaptationStyle(opt.id)}
                            className={`yufa-tap text-left rounded-xl border p-3 cursor-pointer disabled:opacity-50 ${
                              selected
                                ? 'border-blue-600 bg-blue-50/90 dark:bg-blue-950/45 text-blue-900 dark:text-blue-100'
                                : 'yufa-liquid-card border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <div className="text-xs sm:text-sm font-semibold">{opt.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="adapt-focus"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Catatan Preferensi Khusus (Opsional)
                      </label>
                      <span className="text-[11px] font-mono text-slate-400">
                        {adaptationFocus.length}/300
                      </span>
                    </div>
                    <textarea
                      id="adapt-focus"
                      rows={2}
                      maxLength={300}
                      disabled={!adaptationEnabled}
                      value={adaptationFocus}
                      onChange={(e) => setAdaptationFocus(e.target.value)}
                      placeholder="Contoh: Jelaskan secara bertahap dengan contoh konkret sebelum istilah teknis."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-55"
                    />
                  </div>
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
                  {profileSaving ? 'Menyimpan...' : 'Simpan Profil & Adaptasi'}
                </button>
              </form>
            )}

            {/* 2. PENAGIHAN / LANGGANAN */}
            {activeTab === 'billing' && (
              <div className="space-y-5">
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <PlanEmblem
                        plan={serverStatus.plan}
                        size="lg"
                        onTrigger={onOpenPlanSpotlight}
                      />
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {t.activePlanLabel}
                        </div>
                        <div className="text-xl font-bold text-blue-600 dark:text-blue-400">
                          {serverStatus.plan}
                        </div>
                        {serverStatus.plan !== 'Basic' && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 space-y-0.5">
                            <div>
                              {serverStatus.planCancelledPendingExpiry
                                ? 'Status: Dibatalkan (Tetap aktif hingga)'
                                : t.expiresLabel}{' '}
                              <span className="font-mono tabular-nums font-medium">
                                {formatJakartaDateTime(serverStatus.planExpiresAt)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenUpgradePopup}
                        className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium cursor-pointer"
                      >
                        {t.upgradeBtn}
                      </button>

                      {serverStatus.plan !== 'Basic' &&
                        !serverStatus.planCancelledPendingExpiry &&
                        !confirmCancelPlan && (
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
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 space-y-3">
                      <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
                        Konfirmasi pembatalan paket {serverStatus.plan}. Sisa masa berlaku paket Anda
                        tetap dapat digunakan penuh sampai tanggal berakhir (
                        <span className="font-mono">
                          {formatJakartaDateTime(serverStatus.planExpiresAt)}
                        </span>
                        ) sebelum kembali ke Basic.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={cancelingPlan}
                          onClick={handleCancelPlan}
                          className="yufa-press px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {cancelingPlan ? 'Memproses...' : 'Ya, Batalkan Perpanjangan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelPlan(false)}
                          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>
                  )}

                  {cancelPlanNotice && (
                    <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/35 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200">
                      {cancelPlanNotice}
                    </div>
                  )}
                </div>

                {/* Upgrade via 8-digit Random Code */}
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3.5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Aktifkan Plan dengan Kode 8 Digit
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Masukkan kode acak 8 karakter dari admin atau mitra resmi untuk mengaktifkan
                      paket Max maupun Ultra.
                    </p>
                  </div>

                  <form onSubmit={handleRedeem} className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          maxLength={8}
                          value={codeInput}
                          onChange={(e) =>
                            setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                          }
                          placeholder="Contoh: A7K9M2P4"
                          aria-label="Kode upgrade 8 karakter"
                          className="w-full min-h-[46px] pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-base tracking-widest uppercase text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={redeemLoading}
                        className="yufa-press min-h-[46px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {redeemLoading ? 'Memeriksa...' : 'Aktifkan Kode'}
                      </button>
                    </div>

                    {redeemFeedback && (
                      <div
                        role="alert"
                        className={`rounded-xl p-3.5 border flex items-start gap-3 ${
                          redeemFeedback.ok
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                            : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {redeemFeedback.ok ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <p className="text-xs sm:text-sm">{redeemFeedback.message}</p>
                      </div>
                    )}
                  </form>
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
                              YuFA {lvl.mode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0'} ·{' '}
                              {lvl.minPlan}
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

            {/* 3. REFLEKSI 30 HARI */}
            {activeTab === 'reflection' && (
              <div className="space-y-4">
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Ringkasan Refleksi 30 Hari Terakhir
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Disusun secara padat dari percakapan reguler agar hemat kapasitas cloud.
                      </p>
                    </div>
                    {reflection?.updatedAt && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatJakartaDateTime(reflection.updatedAt)}
                      </span>
                    )}
                  </div>

                  {reflection?.summary ? (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-white/75 dark:bg-slate-950/45 border border-slate-200/70 dark:border-slate-800/70 p-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {reflection.summary}
                      </div>

                      {reflection.topTopics.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Topik Utama:
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {reflection.topTopics.join(' · ')}
                          </p>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={clearingReflection}
                        onClick={() => void handleClearReflection()}
                        className="yufa-tap min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{clearingReflection ? 'Membersihkan...' : 'Bersihkan Ringkasan'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada ringkasan 30 hari. Ringkasan akan diperbarui otomatis setelah Anda
                      melakukan percakapan reguler dengan YuFA.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. PENGINGAT & WAKTU ISTIRAHAT */}
            {activeTab === 'reminders' && (
              <form onSubmit={handleSaveReminders} className="space-y-4">
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Pengingat & Waktu Istirahat
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Saat aktif, ruang chat akan memberi notifikasi ringan sesuai interval dan YuFA
                        turut mengingatkan jadwal istirahat Anda.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={remState.enabled}
                      onClick={() => setRemState((prev) => ({ ...prev, enabled: !prev.enabled }))}
                      className={`yufa-tap relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors cursor-pointer ${
                        remState.enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          remState.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="rem-interval"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Interval Pengingat Istirahat
                      </label>
                      <select
                        id="rem-interval"
                        disabled={!remState.enabled}
                        value={remState.intervalMinutes}
                        onChange={(e) =>
                          setRemState((prev) => ({
                            ...prev,
                            intervalMinutes: Number(e.target.value),
                          }))
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-55"
                      >
                        <option value={15}>Setiap 15 menit</option>
                        <option value={30}>Setiap 30 menit</option>
                        <option value={45}>Setiap 45 menit</option>
                        <option value={60}>Setiap 60 menit</option>
                        <option value={90}>Setiap 90 menit</option>
                        <option value={120}>Setiap 2 jam</option>
                        <option value={180}>Setiap 3 jam</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="rem-time"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Jadwal Harian Khusus (Opsional)
                      </label>
                      <input
                        id="rem-time"
                        type="time"
                        disabled={!remState.enabled}
                        value={remState.dailyTime}
                        onChange={(e) =>
                          setRemState((prev) => ({ ...prev, dailyTime: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-55"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="rem-note"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Pesan Pengingat
                    </label>
                    <input
                      id="rem-note"
                      type="text"
                      maxLength={160}
                      disabled={!remState.enabled}
                      value={remState.note}
                      onChange={(e) => setRemState((prev) => ({ ...prev, note: e.target.value }))}
                      placeholder="Contoh: Minum air putih dan istirahatkan mata 5 menit"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-55"
                    />
                  </div>
                </div>

                {remMessage && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                    {remMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={remSaving}
                  className="yufa-press min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {remSaving ? 'Menyimpan...' : 'Simpan Pengingat'}
                </button>
              </form>
            )}

            {/* 5. PRIVASI & KEAMANAN AKUN */}
            {activeTab === 'privacy' && (
              <div className="space-y-6">
                {/* Chat Lock (6-char alphanumeric) */}
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Kunci Chat (Kode 6 Karakter)</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Lindungi percakapan dengan kode 6 karakter (angka, alfabet, atau alfanumerik).
                        Siapa pun yang login dengan akun ini harus memasukkan kode untuk membuka chat.
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        serverStatus.chatLockEnabled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {serverStatus.chatLockEnabled ? 'Status: Aktif' : 'Status: Nonaktif'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {serverStatus.chatLockEnabled && (
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Kode Kunci Saat Ini (wajib untuk ubah / nonaktifkan)
                        </label>
                        <input
                          type={showLockCodes ? 'text' : 'password'}
                          maxLength={6}
                          value={chatLockCurrentCode}
                          onChange={(e) =>
                            setChatLockCurrentCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                          }
                          placeholder="Masukkan 6 karakter saat ini"
                          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-sm tracking-widest text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {serverStatus.chatLockEnabled
                          ? 'Kode Kunci Baru (opsional jika hanya ingin menonaktifkan)'
                          : 'Buat Kode Kunci Baru (6 karakter angka/huruf)'}
                      </label>
                      <div className="relative">
                        <input
                          type={showLockCodes ? 'text' : 'password'}
                          maxLength={6}
                          value={chatLockNewCode}
                          onChange={(e) =>
                            setChatLockNewCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                          }
                          placeholder="Contoh: Yf2026"
                          className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-sm tracking-widest text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLockCodes((v) => !v)}
                          aria-label={showLockCodes ? 'Sembunyikan sandi' : 'Lihat sandi'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showLockCodes ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {chatLockFeedback && (
                      <div
                        className={`rounded-xl px-3.5 py-2.5 text-xs ${
                          chatLockFeedback.ok
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60'
                            : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60'
                        }`}
                      >
                        {chatLockFeedback.text}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={chatLockBusy}
                        onClick={() => void handleChatLockAction(true)}
                        className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {serverStatus.chatLockEnabled ? 'Perbarui Kunci Chat' : 'Aktifkan Kunci Chat'}
                      </button>

                      {serverStatus.chatLockEnabled && (
                        <>
                          <button
                            type="button"
                            disabled={chatLockBusy}
                            onClick={() => void handleChatLockAction(false)}
                            className="yufa-press min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Nonaktifkan Kunci
                          </button>

                          {onLockChatNow && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onLockChatNow();
                              }}
                              className="yufa-tap min-h-[40px] px-3.5 py-2 rounded-xl border border-blue-300 dark:border-blue-800 text-xs font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                            >
                              Kunci Sesi Sekarang
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Policy & Privacy Consent */}
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.legalTitle}
                  </h3>
                  {serverStatus.policyAcceptedAt && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Persetujuan dicatat pada{' '}
                      <span className="font-mono tabular-nums">
                        {formatJakartaDateTime(serverStatus.policyAcceptedAt)}
                      </span>
                    </p>
                  )}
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

                {/* Logout */}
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

                {/* Account Deletion (non-admin only) */}
                {!serverStatus.isAdmin && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
                        Penghapusan Akun
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Penghapusan akun bersifat permanen dan baru dapat dijalankan setelah disetujui
                        (ACC) oleh admin melalui Panel Admin.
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
                              Semua riwayat percakapan dan data profil Anda akan dihapus permanen.
                              Lanjutkan?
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
                              Kirim pengajuan hapus akun ke admin? Akun Anda baru bisa dihapus
                              setelah mendapatkan persetujuan (ACC) dari admin.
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

            {/* 6. KEMAMPUAN & KECERDASAN */}
            {activeTab === 'capabilities' && (
              <div className="space-y-4">
                <div className="yufa-liquid-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {/* Memory ON/OFF */}
                  <div className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Pembuatan Memory dari Chat
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Menyimpan fakta penting dan preferensi ringkas dari percakapan reguler secara
                        otomatis (tidak berlaku pada Pesan Sementara).
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={memoryEnabled}
                      onClick={() => void handleToggleCapability('memoryEnabled', !memoryEnabled)}
                      className={`yufa-tap relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors cursor-pointer ${
                        memoryEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          memoryEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Sensitive Topics ON/OFF */}
                  <div className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Sertakan Topik Sensitif ke Memori
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Bila aktif, YuFA dapat menyimpan informasi sensitif seperti kondisi kesehatan
                        atau keyakinan/agama ke memori agar jawaban tetap relevan dan peka konteks.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sensitiveMemoryEnabled}
                      disabled={!memoryEnabled}
                      onClick={() =>
                        void handleToggleCapability('sensitiveMemoryEnabled', !sensitiveMemoryEnabled)
                      }
                      className={`yufa-tap relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors cursor-pointer disabled:opacity-45 ${
                        sensitiveMemoryEnabled && memoryEnabled
                          ? 'bg-blue-600'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          sensitiveMemoryEnabled && memoryEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Haptic Feedback ON/OFF */}
                  <div className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Vibrate className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Umpan Balik Haptic</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Memberikan getaran sentuhan halus pada perangkat yang mendukung saat menekan
                        tombol kirim, pengingat, atau aksi penting.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hapticEnabled}
                      onClick={() => void handleToggleCapability('hapticEnabled', !hapticEnabled)}
                      className={`yufa-tap relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors cursor-pointer ${
                        hapticEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          hapticEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Compact Saved Memory List */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Memori Tersimpan ({memories.length})
                    </h3>
                    {memories.length > 0 && (
                      <button
                        type="button"
                        disabled={memoryBusy}
                        onClick={() => void handleDeleteMemory()}
                        className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Hapus Semua
                      </button>
                    )}
                  </div>

                  {memories.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada catatan memori tersimpan.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {memories.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/40 px-3.5 py-2.5 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                              {item.text}
                            </p>
                            {item.sensitive && (
                              <div className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                                Topik Sensitif
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={memoryBusy}
                            onClick={() => void handleDeleteMemory(item.id)}
                            aria-label="Hapus memori"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 7. TEMA */}
            {activeTab === 'appearance' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.themeTitle}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Pilih tampilan mengikuti perangkat, mode gelap bernuansa biru dengan sentuhan
                    Liquid Glass, atau mode putih terang.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'system',
                        label: t.themeSystem,
                        sub: 'Menyesuaikan tema perangkat otomatis',
                        Icon: Monitor,
                      },
                      {
                        id: 'dark',
                        label: t.themeDark,
                        sub: 'Nuansa biru malam · Liquid Glass',
                        Icon: Moon,
                      },
                      {
                        id: 'light',
                        label: t.themeLight,
                        sub: 'Bersih, cerah, dan kontras tinggi',
                        Icon: Sun,
                      },
                    ] as const
                  ).map(({ id, label, sub, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void handleThemeChange(id)}
                      className={`yufa-press min-h-[68px] flex flex-col items-start justify-center gap-1 p-3.5 rounded-2xl border text-left cursor-pointer ${
                        userProfile.themePreference === id
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/20'
                          : 'yufa-liquid-card border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-blue-400/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{label}</span>
                      </div>
                      <span className="text-[11px] opacity-80">{sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
