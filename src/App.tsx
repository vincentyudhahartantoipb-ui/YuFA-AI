import { deleteUser, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminModal } from './components/AdminModal';
import { BannedModal } from './components/BannedModal';
import { BrandLogo } from './components/BrandLogo';
import { ChatLockGate } from './components/ChatLockGate';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { LegalModal, type LegalDocType } from './components/LegalModal';
import { LoginView } from './components/LoginView';
import { OnboardingView } from './components/OnboardingView';
import { PlanSpotlightModal, type PlanSpotlightData } from './components/PlanSpotlightModal';
import { PlanUpgradeModal } from './components/PlanUpgradeModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { YuFAWordmark } from './components/YuFAWordmark';
import {
  assignChatProjectApi,
  confirmApprovedAccountDeletionApi,
  createProjectApi,
  deleteProjectApi,
  fetchServerAccount,
  isTransientServerError,
  renameProjectApi,
  streamChatCompletion,
  syncProfileToServer,
} from './lib/api';
import { canAccessLevel } from './lib/constants';
import { auth, googleProvider } from './lib/firebase';
import {
  commitChatTurnBatch,
  createOnboardingProfileDoc,
  deleteAllUserDataClient,
  deleteChatWithMessagesDoc,
  deriveAutoChatTitle,
  generateOrderedMessageId,
  generateSafeId,
  getUserProfileDoc,
  renameChatDoc,
  subscribeChatMessages,
  subscribeUserChats,
  updateMessageFeedbackDoc,
  updateProfileFieldsDoc,
  updateRegeneratedTurnBatch,
} from './lib/firestoreChats';
import type {
  AiLevelId,
  AiMode,
  AppLanguage,
  BanInfo,
  ChatMessage,
  ChatThread,
  FeedbackState,
  ServerAccountStatus,
  SourceLink,
  ThemePreference,
  UserProfile,
} from './types';

function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'id';
  const saved = window.localStorage.getItem('yufa_language');
  if (saved === 'en' || saved === 'zh' || saved === 'id') return saved;
  return 'id';
}

function getChatLockSessionKey(uid: string): string {
  return `yufa_chatlock_unlocked_${uid}`;
}

function readChatLockUnlocked(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getChatLockSessionKey(uid)) === '1';
  } catch {
    return false;
  }
}

function writeChatLockUnlocked(uid: string, unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(getChatLockSessionKey(uid), '1');
    } else {
      window.sessionStorage.removeItem(getChatLockSessionKey(uid));
    }
  } catch {
    // Ignore
  }
}

function applyThemePreference(pref: ThemePreference) {
  const root = document.documentElement;
  if (pref === 'dark') {
    root.classList.add('dark');
  } else if (pref === 'light') {
    root.classList.remove('dark');
  } else {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', prefersDark);
  }
}

function mergeProfileWithServer(
  prof: UserProfile | null,
  srv: ServerAccountStatus | null
): UserProfile | null {
  if (!prof) return null;
  if (!srv) return prof;
  return {
    ...prof,
    fullName: typeof srv.fullName === 'string' ? srv.fullName : prof.fullName,
    photoURL:
      typeof srv.photoURL === 'string' && srv.photoURL.length > 0
        ? srv.photoURL
        : prof.photoURL,
    themePreference: srv.themePreference ?? prof.themePreference,
    adaptationEnabled:
      typeof srv.adaptationEnabled === 'boolean' ? srv.adaptationEnabled : prof.adaptationEnabled,
    adaptationLevel: srv.adaptationLevel ?? prof.adaptationLevel ?? 'medium',
    adaptationStyle: srv.adaptationStyle ?? prof.adaptationStyle,
    adaptationFocus:
      typeof srv.adaptationFocus === 'string' ? srv.adaptationFocus : prof.adaptationFocus,
    learnFromChat:
      typeof srv.learnFromChat === 'boolean' ? srv.learnFromChat : prof.learnFromChat,
    memoryEnabled:
      typeof srv.memoryEnabled === 'boolean' ? srv.memoryEnabled : (prof.memoryEnabled ?? true),
    sensitiveMemoryEnabled:
      typeof srv.sensitiveMemoryEnabled === 'boolean'
        ? srv.sensitiveMemoryEnabled
        : (prof.sensitiveMemoryEnabled ?? true),
    hapticEnabled:
      typeof srv.hapticEnabled === 'boolean' ? srv.hapticEnabled : (prof.hapticEnabled ?? true),
    reminders: srv.reminders ?? prof.reminders,
    policyAcceptedAt: srv.policyAcceptedAt ?? prof.policyAcceptedAt ?? null,
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerAccountStatus | null>(null);
  const [chatUnlocked, setChatUnlocked] = useState(false);

  // Chat state
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [persistedMessages, setPersistedMessages] = useState<ChatMessage[]>([]);
  const [isTemporaryMode, setIsTemporaryMode] = useState(false);
  const [tempMessages, setTempMessages] = useState<ChatMessage[]>([]);

  // Mode & Level
  const [selectedMode, setSelectedMode] = useState<AiMode>('earth');
  const [selectedLevel, setSelectedLevel] = useState<AiLevelId>(1);

  // Streaming state
  const [isStreaming, setIsStreaming] = useState(false);
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingSources, setStreamingSources] = useState<SourceLink[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Modals, Language & Mobile Drawer
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);
  const [upgradePopupOpen, setUpgradePopupOpen] = useState(false);
  const [planSpotlight, setPlanSpotlight] = useState<PlanSpotlightData | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [banModalOpen, setBanModalOpen] = useState(false);
  const lastAutoPoppedBanKeyRef = useRef<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [language, setLanguage] = useState<AppLanguage>(readStoredLanguage);
  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());

  const handleChangeLanguage = useCallback((nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('yufa_language', nextLang);
    }
  }, []);

  // System theme synchronization
  useEffect(() => {
    const pref = userProfile?.themePreference ?? 'system';
    applyThemePreference(pref);

    if (pref === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => applyThemePreference('system');
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
  }, [userProfile?.themePreference]);

  const refreshServerStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const status = await fetchServerAccount();
      setServerStatus(status);
      setUserProfile((prev) => mergeProfileWithServer(prev, status));
      setSelectedLevel((curLevel) => {
        if (canAccessLevel(status.plan, curLevel)) return curLevel;
        setSelectedMode('earth');
        return 1;
      });
    } catch (err) {
      if (isTransientServerError(err)) {
        return;
      }
      console.warn('Failed to refresh server status:', err);
    }
  }, []);

  // Re-sync account status on focus/visibility
  useEffect(() => {
    const handleSync = () => {
      if (document.visibilityState === 'visible' && auth.currentUser) {
        void refreshServerStatus();
      }
    };
    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [refreshServerStatus]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setUserProfile(null);
        setServerStatus(null);
        setChatUnlocked(false);
        setBanModalOpen(false);
        lastAutoPoppedBanKeyRef.current = null;
        setChats([]);
        setActiveChatId(null);
        setPersistedMessages([]);
        setTempMessages([]);
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      setSessionSeed((prev) => prev + 1);
      setChatUnlocked(readChatLockUnlocked(user.uid));
      try {
        const [prof, srv] = await Promise.all([
          getUserProfileDoc(user.uid),
          fetchServerAccount(),
        ]);
        const merged = mergeProfileWithServer(prof, srv);
        setUserProfile(merged);
        setServerStatus(srv);
        if (merged) {
          void syncProfileToServer({
            nickname: merged.nickname,
            fullName: merged.fullName,
            birthDate: merged.birthDate,
            gender: merged.gender,
            personality: merged.personality,
            photoURL: merged.photoURL,
            themePreference: merged.themePreference,
            adaptationEnabled: merged.adaptationEnabled,
            adaptationLevel: merged.adaptationLevel,
            adaptationStyle: merged.adaptationStyle,
            adaptationFocus: merged.adaptationFocus,
            learnFromChat: merged.learnFromChat,
            memoryEnabled: merged.memoryEnabled,
            sensitiveMemoryEnabled: merged.sensitiveMemoryEnabled,
            hapticEnabled: merged.hapticEnabled,
            reminders: merged.reminders,
            policyAcceptedAt: merged.policyAcceptedAt,
          }).catch(() => undefined);
        }
      } catch (err) {
        if (!isTransientServerError(err)) {
          console.warn('Initialization error:', err);
        }
        const detail = err instanceof Error ? err.message : String(err);
        setAuthError(`Gagal memuat profil pengguna (${detail}). Silakan coba muat ulang.`);
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to Firestore chat threads when authenticated, onboarded & unlocked
  const lockBlocked = Boolean(serverStatus?.chatLockEnabled && !chatUnlocked);

  const activeBanInfo: BanInfo | null =
    serverStatus &&
    !serverStatus.isAdmin &&
    serverStatus.bannedUntil &&
    new Date(serverStatus.bannedUntil).getTime() > Date.now()
      ? {
          bannedUntil: serverStatus.bannedUntil,
          banReason:
            serverStatus.banReason ||
            'Akun Anda sedang dibatasi karena pelanggaran kebijakan penggunaan YuFA.',
          banSource: serverStatus.banSource ?? 'system',
          warningCount: serverStatus.warningCount ?? 0,
        }
      : null;

  useEffect(() => {
    if (!firebaseUser || !userProfile || lockBlocked) return;
    if (!activeBanInfo) {
      lastAutoPoppedBanKeyRef.current = null;
      setBanModalOpen(false);
      return;
    }
    const banKey = `${firebaseUser.uid}:${activeBanInfo.bannedUntil}:${activeBanInfo.banReason}`;
    if (lastAutoPoppedBanKeyRef.current !== banKey) {
      lastAutoPoppedBanKeyRef.current = banKey;
      setBanModalOpen(true);
    }
  }, [firebaseUser, userProfile, lockBlocked, activeBanInfo]);

  useEffect(() => {
    if (!firebaseUser || !userProfile || lockBlocked) return;
    const unsub = subscribeUserChats(firebaseUser.uid, (list) => {
      setChats(list);
    });
    return () => unsub();
  }, [firebaseUser, userProfile, lockBlocked]);

  useEffect(() => {
    if (!firebaseUser || !userProfile || !activeChatId || isTemporaryMode || lockBlocked) {
      setPersistedMessages([]);
      return;
    }
    const unsub = subscribeChatMessages(firebaseUser.uid, activeChatId, (msgs) => {
      setPersistedMessages(msgs);
    });
    return () => unsub();
  }, [firebaseUser, userProfile, activeChatId, isTemporaryMode, lockBlocked]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code.includes('popup-closed-by-user') || msg.includes('popup-closed-by-user')) return;
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      if (code.includes('unauthorized-domain') || msg.includes('unauthorized-domain')) {
        setAuthError(
          `Domain "${host}" belum diotorisasi untuk Masuk dengan Google. Tambahkan domain tersebut di Firebase Console > Authentication > Settings > Authorized domains.`
        );
      } else if (code.includes('popup-blocked') || msg.includes('popup-blocked')) {
        setAuthError(
          'Popup login diblokir oleh browser. Izinkan popup untuk situs ini atau buka aplikasi di tab browser baru lalu coba lagi.'
        );
      } else {
        setAuthError(`Gagal masuk dengan Google (${code || msg}). Silakan coba lagi.`);
      }
    }
  };

  const stopActiveStream = useCallback(() => {
    const ctrl = abortRef.current;
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort('USER_ABORTED');
    }
  }, []);

  const handleLogout = async () => {
    stopActiveStream();
    if (firebaseUser) {
      writeChatLockUnlocked(firebaseUser.uid, false);
    }
    setSettingsModalTab(null);
    setUpgradePopupOpen(false);
    setAdminModalOpen(false);
    setBanModalOpen(false);
    lastAutoPoppedBanKeyRef.current = null;
    setTempMessages([]);
    setChatUnlocked(false);
    await signOut(auth);
  };

  const handleExecuteDeleteAccount = async () => {
    if (!firebaseUser || serverStatus?.isAdmin) return;
    stopActiveStream();

    await confirmApprovedAccountDeletionApi();
    await deleteAllUserDataClient(firebaseUser.uid);

    writeChatLockUnlocked(firebaseUser.uid, false);
    setSettingsModalTab(null);
    setUpgradePopupOpen(false);
    setAdminModalOpen(false);
    setChats([]);
    setActiveChatId(null);
    setPersistedMessages([]);
    setTempMessages([]);
    setUserProfile(null);
    setServerStatus(null);

    try {
      await deleteUser(firebaseUser);
    } catch {
      await signOut(auth);
    }
  };

  const handleOnboardingComplete = async (data: {
    nickname: string;
    fullName?: string;
    birthDate: string;
    gender: UserProfile['gender'];
    personality: string;
    policyAcceptedAt: string;
  }) => {
    if (!firebaseUser) return;
    const photoURL = firebaseUser.photoURL ?? '';
    const email = firebaseUser.email ?? '';
    await createOnboardingProfileDoc({
      uid: firebaseUser.uid,
      email,
      photoURL,
      nickname: data.nickname,
      birthDate: data.birthDate,
      gender: data.gender,
      personality: data.personality,
      themePreference: 'system',
    });
    await syncProfileToServer({
      nickname: data.nickname,
      fullName: data.fullName,
      birthDate: data.birthDate,
      gender: data.gender,
      personality: data.personality,
      photoURL,
      themePreference: 'system',
      policyAcceptedAt: data.policyAcceptedAt,
    });
    const [prof, srv] = await Promise.all([
      getUserProfileDoc(firebaseUser.uid),
      fetchServerAccount(),
    ]);
    setUserProfile(mergeProfileWithServer(prof, srv));
    setServerStatus(srv);
  };

  const handleUpdateProfile = async (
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
  ) => {
    if (!firebaseUser || !userProfile) return;
    await updateProfileFieldsDoc(firebaseUser.uid, patch);
    const updated: UserProfile = { ...userProfile, ...patch };
    await syncProfileToServer({
      nickname: updated.nickname,
      fullName: updated.fullName,
      birthDate: updated.birthDate,
      gender: updated.gender,
      personality: updated.personality,
      photoURL: updated.photoURL,
      themePreference: updated.themePreference,
      adaptationEnabled: updated.adaptationEnabled,
      adaptationLevel: updated.adaptationLevel,
      adaptationStyle: updated.adaptationStyle,
      adaptationFocus: updated.adaptationFocus,
      learnFromChat: updated.learnFromChat,
      memoryEnabled: updated.memoryEnabled,
      sensitiveMemoryEnabled: updated.sensitiveMemoryEnabled,
      hapticEnabled: updated.hapticEnabled,
      reminders: updated.reminders,
    });
    setUserProfile(updated);
    setServerStatus((prev) =>
      prev
        ? {
            ...prev,
            fullName: updated.fullName,
            adaptationEnabled: updated.adaptationEnabled,
            adaptationLevel: updated.adaptationLevel,
            adaptationStyle: updated.adaptationStyle,
            adaptationFocus: updated.adaptationFocus,
            learnFromChat: updated.learnFromChat,
            memoryEnabled: updated.memoryEnabled,
            sensitiveMemoryEnabled: updated.sensitiveMemoryEnabled,
            hapticEnabled: updated.hapticEnabled,
            reminders: updated.reminders,
          }
        : prev
    );
  };

  const handleCreateProject = async (name: string) => {
    const res = await createProjectApi(name);
    setServerStatus((prev) =>
      prev ? { ...prev, projects: res.projects, chatProjectMap: res.chatProjectMap } : prev
    );
  };

  const handleRenameProject = async (id: string, name: string) => {
    const res = await renameProjectApi(id, name);
    setServerStatus((prev) =>
      prev ? { ...prev, projects: res.projects, chatProjectMap: res.chatProjectMap } : prev
    );
  };

  const handleDeleteProject = async (id: string) => {
    const res = await deleteProjectApi(id);
    setServerStatus((prev) =>
      prev ? { ...prev, projects: res.projects, chatProjectMap: res.chatProjectMap } : prev
    );
  };

  const handleAssignChatProject = async (chatId: string, projectId: string | null) => {
    const res = await assignChatProjectApi(chatId, projectId);
    setServerStatus((prev) =>
      prev ? { ...prev, projects: res.projects, chatProjectMap: res.chatProjectMap } : prev
    );
  };

  const handleToggleTemporaryMode = () => {
    if (isStreaming) return;
    setChatError(null);
    setTempMessages([]);
    setIsTemporaryMode((prev) => !prev);
  };

  const handleNewChat = () => {
    if (isStreaming) return;
    setChatError(null);
    setTempMessages([]);
    setActiveChatId(null);
    setSessionSeed((prev) => prev + 1);
  };

  const handleSelectChat = (chatId: string) => {
    if (isStreaming) return;
    setChatError(null);
    setIsTemporaryMode(false);
    setTempMessages([]);
    setActiveChatId(chatId);
    const found = chats.find((c) => c.id === chatId);
    if (found && serverStatus && canAccessLevel(serverStatus.plan, found.lastLevel)) {
      setSelectedMode(found.lastMode);
      setSelectedLevel(found.lastLevel);
    }
  };

  const displayedMessages = isTemporaryMode ? tempMessages : persistedMessages;

  const executeStreamTurn = async (params: {
    historyForModel: Array<{ role: 'user' | 'assistant'; content: string }>;
    onFinishSuccess: (fullText: string, sources: SourceLink[]) => Promise<void>;
  }): Promise<boolean> => {
    if (!userProfile) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setChatError('Tidak ada koneksi internet. Pesan tidak dikirim.');
      return false;
    }

    setChatError(null);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingSources([]);

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let finalSources: SourceLink[] = [];
    let succeeded = false;
    let hadStreamError = false;

    try {
      await streamChatCompletion(
        {
          messages: params.historyForModel,
          mode: selectedMode,
          level: selectedLevel,
          language,
          isTemporary: isTemporaryMode,
          profileHint: {
            nickname: userProfile.nickname,
            fullName: userProfile.fullName,
            birthDate: userProfile.birthDate,
            personality: userProfile.personality,
            adaptationEnabled: userProfile.adaptationEnabled,
            adaptationLevel: userProfile.adaptationLevel,
            adaptationStyle: userProfile.adaptationStyle,
            adaptationFocus: userProfile.adaptationFocus,
            learnFromChat: userProfile.learnFromChat,
          },
        },
        {
          onDelta: (chunk) => {
            accumulated += chunk;
            setStreamingText(accumulated);
          },
          onDone: async ({ sources, usageToday }) => {
            finalSources = sources;
            setStreamingSources(sources);
            if (usageToday) {
              setServerStatus((prev) => (prev ? { ...prev, usageToday } : prev));
            } else {
              void refreshServerStatus();
            }
            if (!accumulated.trim()) {
              hadStreamError = true;
              setChatError('Respons AI kosong atau bermasalah. Pesan tidak dikirim.');
              return;
            }
            await params.onFinishSuccess(accumulated, finalSources);
            succeeded = true;
          },
          onError: (msg) => {
            hadStreamError = true;
            setChatError(msg);
            void refreshServerStatus();
          },
          onBanned: (banInfo, msg) => {
            hadStreamError = true;
            setChatError(msg);
            setServerStatus((prev) =>
              prev
                ? {
                    ...prev,
                    bannedUntil: banInfo.bannedUntil,
                    banReason: banInfo.banReason,
                    banSource: banInfo.banSource,
                    warningCount: banInfo.warningCount ?? prev.warningCount,
                  }
                : prev
            );
            if (firebaseUser) {
              lastAutoPoppedBanKeyRef.current = `${firebaseUser.uid}:${banInfo.bannedUntil}:${banInfo.banReason}`;
            }
            setBanModalOpen(true);
            void refreshServerStatus();
          },
        },
        controller.signal
      );

      if (controller.signal.aborted && !hadStreamError) {
        if (accumulated.trim()) {
          await params.onFinishSuccess(accumulated, finalSources);
          succeeded = true;
        } else {
          setChatError('Pengiriman dibatalkan sebelum ada jawaban. Pesan tidak dikirim.');
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setChatError(
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses pesan.'
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setPendingUserText(null);
      setStreamingText('');
      setStreamingSources([]);
      setIsStreaming(false);
    }

    return succeeded;
  };

  const handleSendMessage = async (text: string): Promise<boolean> => {
    if (!firebaseUser || !userProfile || isStreaming) return false;
    if (activeBanInfo) {
      setBanModalOpen(true);
      return false;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setChatError('Tidak ada koneksi internet. Pesan tidak dikirim.');
      return false;
    }

    setPendingUserText(text);

    const historyForModel = [
      ...displayedMessages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: text },
    ];

    if (isTemporaryMode) {
      return executeStreamTurn({
        historyForModel,
        onFinishSuccess: async (fullText, sources) => {
          const now = Date.now();
          const uMsg: ChatMessage = {
            id: generateOrderedMessageId('user'),
            chatId: 'temp',
            userId: firebaseUser.uid,
            role: 'user',
            content: text,
            mode: selectedMode,
            level: selectedLevel,
            feedback: 'none',
            sources: [],
            createdAtMs: now,
            updatedAtMs: now,
          };
          const aMsg: ChatMessage = {
            id: generateOrderedMessageId('assistant'),
            chatId: 'temp',
            userId: firebaseUser.uid,
            role: 'assistant',
            content: fullText,
            mode: selectedMode,
            level: selectedLevel,
            feedback: 'none',
            sources,
            createdAtMs: now + 1,
            updatedAtMs: now + 1,
          };
          setTempMessages((prev) => [...prev, uMsg, aMsg]);
        },
      });
    }

    const isNewChat = !activeChatId;
    const targetChatId = activeChatId ?? generateSafeId();
    const chatTitle = isNewChat ? deriveAutoChatTitle(text) : '';

    return executeStreamTurn({
      historyForModel,
      onFinishSuccess: async (fullText, sources) => {
        await commitChatTurnBatch({
          uid: firebaseUser.uid,
          chatId: targetChatId,
          isNewChat,
          chatTitle,
          mode: selectedMode,
          level: selectedLevel,
          userMessage: { id: generateOrderedMessageId('user'), content: text },
          assistantMessage: { id: generateOrderedMessageId('assistant'), content: fullText, sources },
        });
        if (isNewChat) {
          setActiveChatId(targetChatId);
        }
      },
    });
  };

  const handleRegenerateAssistant = async (assistantMsgId: string) => {
    if (!firebaseUser || !userProfile || isStreaming) return;
    if (activeBanInfo) {
      setBanModalOpen(true);
      return;
    }
    const idx = displayedMessages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;

    const historySlice = displayedMessages
      .slice(0, idx)
      .map((m) => ({ role: m.role, content: m.content }));

    await executeStreamTurn({
      historyForModel: historySlice,
      onFinishSuccess: async (fullText, sources) => {
        if (isTemporaryMode) {
          setTempMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: fullText,
                    mode: selectedMode,
                    level: selectedLevel,
                    sources,
                    feedback: 'none',
                    updatedAtMs: Date.now(),
                  }
                : m
            )
          );
        } else if (activeChatId) {
          await updateRegeneratedTurnBatch({
            chatId: activeChatId,
            mode: selectedMode,
            level: selectedLevel,
            assistantMessage: { id: assistantMsgId, content: fullText, sources },
          });
        }
      },
    });
  };

  const handleEditUserMessage = async (userMsgId: string, newContent: string) => {
    if (!firebaseUser || !userProfile || isStreaming) return;
    if (activeBanInfo) {
      setBanModalOpen(true);
      return;
    }
    const idx = displayedMessages.findIndex((m) => m.id === userMsgId);
    if (idx === -1) return;

    const historySlice = [
      ...displayedMessages.slice(0, idx).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: newContent },
    ];
    const nextAssistant = displayedMessages[idx + 1];

    await executeStreamTurn({
      historyForModel: historySlice,
      onFinishSuccess: async (fullText, sources) => {
        if (isTemporaryMode) {
          const now = Date.now();
          setTempMessages((prev) => {
            const prefix = prev.slice(0, idx);
            const editedUser: ChatMessage = {
              ...prev[idx],
              content: newContent,
              updatedAtMs: now,
            };
            const updatedAssistant: ChatMessage = nextAssistant
              ? {
                  ...nextAssistant,
                  content: fullText,
                  mode: selectedMode,
                  level: selectedLevel,
                  sources,
                  feedback: 'none',
                  updatedAtMs: now + 1,
                }
              : {
                  id: generateSafeId(),
                  chatId: 'temp',
                  userId: firebaseUser.uid,
                  role: 'assistant',
                  content: fullText,
                  mode: selectedMode,
                  level: selectedLevel,
                  feedback: 'none',
                  sources,
                  createdAtMs: now + 1,
                  updatedAtMs: now + 1,
                };
            return [...prefix, editedUser, updatedAssistant];
          });
        } else if (activeChatId && nextAssistant && nextAssistant.role === 'assistant') {
          await updateRegeneratedTurnBatch({
            chatId: activeChatId,
            mode: selectedMode,
            level: selectedLevel,
            editedUserMessage: { id: userMsgId, content: newContent },
            assistantMessage: { id: nextAssistant.id, content: fullText, sources },
          });
        }
      },
    });
  };

  const handleSetFeedback = async (msgId: string, feedback: FeedbackState) => {
    if (isTemporaryMode) {
      setTempMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, feedback } : m))
      );
      return;
    }
    if (!activeChatId) return;
    await updateMessageFeedbackDoc(activeChatId, msgId, feedback);
  };

  const handleDeleteChat = async (chatId: string) => {
    if (!firebaseUser) return;
    await deleteChatWithMessagesDoc(firebaseUser.uid, chatId);
    if (activeChatId === chatId) {
      setActiveChatId(null);
    }
  };

  // Loading gate
  if (!authReady || profileLoading) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 dark:bg-[#09101d] gap-5 px-4">
          <div className="flex flex-col items-center gap-3">
            <BrandLogo size="xl" className="yufa-logo-pulse" />
            <YuFAWordmark size="md" />
          </div>
          <div className="inline-flex items-center gap-1.5" aria-label="Memuat">
            <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-1" />
            <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-2" />
            <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-3" />
          </div>
        </div>
      </MotionConfig>
    );
  }

  // Unauthenticated -> Login screen
  if (!firebaseUser) {
    return (
      <MotionConfig reducedMotion="user">
        <LoginView onGoogleLogin={handleGoogleLogin} authError={authError} />
      </MotionConfig>
    );
  }

  // First login -> Mandatory onboarding form
  if (!userProfile) {
    return (
      <MotionConfig reducedMotion="user">
        <OnboardingView
          email={firebaseUser.email ?? ''}
          defaultNickname={firebaseUser.displayName?.split(' ')[0] ?? ''}
          photoURL={firebaseUser.photoURL ?? ''}
          onComplete={handleOnboardingComplete}
          onLogout={handleLogout}
        />
      </MotionConfig>
    );
  }

  // Chat Lock verification gate
  if (lockBlocked) {
    return (
      <MotionConfig reducedMotion="user">
        <ChatLockGate
          nickname={userProfile.nickname}
          email={firebaseUser.email ?? userProfile.email}
          hapticEnabled={userProfile.hapticEnabled ?? serverStatus?.hapticEnabled ?? true}
          onUnlocked={() => {
            writeChatLockUnlocked(firebaseUser.uid, true);
            setChatUnlocked(true);
          }}
          onLogout={handleLogout}
        />
      </MotionConfig>
    );
  }

  const effectivePlan = serverStatus?.plan ?? userProfile.plan;
  const effectiveHaptic = userProfile.hapticEnabled ?? serverStatus?.hapticEnabled ?? true;
  const effectiveUsage = serverStatus?.usageToday ?? {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };
  const effectiveLimits = serverStatus?.limits ?? {
    1: null,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-dvh w-full overflow-hidden flex bg-slate-50 dark:bg-[#09101d] text-slate-900 dark:text-slate-100">
        <ChatSidebar
          isOpenMobile={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          chats={chats}
          activeChatId={activeChatId}
          isTemporaryMode={isTemporaryMode}
          projects={serverStatus?.projects ?? []}
          chatProjectMap={serverStatus?.chatProjectMap ?? {}}
          hapticEnabled={effectiveHaptic}
          onCreateProject={handleCreateProject}
          onRenameProject={handleRenameProject}
          onDeleteProject={handleDeleteProject}
          onAssignChatProject={handleAssignChatProject}
          onSelectChat={handleSelectChat}
          onNewChat={handleNewChat}
          onRenameChat={renameChatDoc}
          onDeleteChat={handleDeleteChat}
          nickname={userProfile.nickname}
          photoURL={userProfile.photoURL}
          plan={effectivePlan}
          isAdmin={Boolean(serverStatus?.isAdmin)}
          language={language}
          onChangeLanguage={handleChangeLanguage}
          onOpenSettings={() => {
            void refreshServerStatus();
            setSettingsModalTab('profile');
          }}
          onOpenAdmin={() => {
            void refreshServerStatus();
            setAdminModalOpen(true);
          }}
          onOpenPlanSpotlight={() => {
            void refreshServerStatus();
            setPlanSpotlight({
              plan: effectivePlan,
              planExpiresAt: serverStatus?.planExpiresAt ?? userProfile.planExpiresAt,
              mode: 'emblem',
            });
          }}
        />

        <ChatWorkspace
          nickname={userProfile.nickname}
          plan={effectivePlan}
          language={language}
          sessionSeed={sessionSeed}
          usageToday={effectiveUsage}
          limits={effectiveLimits}
          selectedMode={selectedMode}
          selectedLevel={selectedLevel}
          hapticEnabled={effectiveHaptic}
          reminders={userProfile.reminders ?? serverStatus?.reminders}
          onSelectModeAndLevel={(mode, level) => {
            setSelectedMode(mode);
            setSelectedLevel(level);
          }}
          isTemporaryMode={isTemporaryMode}
          onToggleTemporaryMode={handleToggleTemporaryMode}
          messages={displayedMessages}
          pendingUserText={pendingUserText}
          streamingText={streamingText}
          streamingSources={streamingSources}
          isStreaming={isStreaming}
          chatError={chatError}
          onDismissError={() => setChatError(null)}
          onSendMessage={handleSendMessage}
          onStopStreaming={stopActiveStream}
          onRegenerateAssistant={handleRegenerateAssistant}
          onEditUserMessage={handleEditUserMessage}
          onSetFeedback={handleSetFeedback}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onOpenUpgrade={() => {
            void refreshServerStatus();
            setUpgradePopupOpen(true);
          }}
          banInfo={activeBanInfo}
          onOpenBanModal={() => setBanModalOpen(true)}
        />

        <AnimatePresence>
          {settingsModalTab && serverStatus && (
            <SettingsModal
              key="settings-modal"
              initialTab={settingsModalTab}
              language={language}
              userProfile={userProfile}
              serverStatus={serverStatus}
              onClose={() => setSettingsModalTab(null)}
              onRefreshServerStatus={refreshServerStatus}
              onUpdateProfile={handleUpdateProfile}
              onOpenLegal={(docType) => setLegalDoc(docType)}
              onOpenUpgradePopup={() => {
                setSettingsModalTab(null);
                setUpgradePopupOpen(true);
              }}
              onOpenPlanSpotlight={() => {
                setPlanSpotlight({
                  plan: serverStatus.plan,
                  planExpiresAt: serverStatus.planExpiresAt,
                  mode: 'emblem',
                });
              }}
              onPlanRedeemed={(redeemedPlan, expiresAt, message) => {
                setSettingsModalTab(null);
                setPlanSpotlight({
                  plan: redeemedPlan,
                  planExpiresAt: expiresAt,
                  mode: 'redeem',
                  customMessage: message,
                });
              }}
              onLockChatNow={() => {
                writeChatLockUnlocked(firebaseUser.uid, false);
                setChatUnlocked(false);
              }}
              onLogout={handleLogout}
              onExecuteDeleteAccount={handleExecuteDeleteAccount}
            />
          )}

          {upgradePopupOpen && (
            <PlanUpgradeModal
              key="plan-upgrade-modal"
              currentPlan={effectivePlan}
              onClose={() => setUpgradePopupOpen(false)}
              onSwitchToRedeemCode={() => {
                void refreshServerStatus();
                setSettingsModalTab('billing');
              }}
            />
          )}

          {planSpotlight && (
            <PlanSpotlightModal
              key={`plan-spotlight-${planSpotlight.mode}-${planSpotlight.plan}`}
              spotlight={planSpotlight}
              nickname={userProfile.nickname}
              onClose={() => setPlanSpotlight(null)}
              onOpenUpgrade={() => {
                void refreshServerStatus();
                setUpgradePopupOpen(true);
              }}
            />
          )}

          {adminModalOpen && serverStatus?.isAdmin && (
            <AdminModal
              key="admin-modal"
              storageMode={serverStatus.storageMode}
              adminEmail={serverStatus.email}
              firestoreProjectId={serverStatus.firestoreProjectId}
              firestoreDatabaseId={serverStatus.firestoreDatabaseId}
              onClose={() => setAdminModalOpen(false)}
              onRefreshServerStatus={refreshServerStatus}
            />
          )}

          {legalDoc && <LegalModal key="legal-modal" docType={legalDoc} onClose={() => setLegalDoc(null)} />}

          {banModalOpen && activeBanInfo && (
            <BannedModal
              key="banned-modal"
              banInfo={activeBanInfo}
              email={firebaseUser.email ?? userProfile.email}
              onClose={() => setBanModalOpen(false)}
              onLogout={handleLogout}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
