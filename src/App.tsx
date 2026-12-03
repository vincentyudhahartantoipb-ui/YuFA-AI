import { deleteUser, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminModal } from './components/AdminModal';
import { BrandLogo } from './components/BrandLogo';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { LegalModal, type LegalDocType } from './components/LegalModal';
import { LoginView } from './components/LoginView';
import { OnboardingView } from './components/OnboardingView';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import {
  confirmApprovedAccountDeletionApi,
  fetchServerAccount,
  isTransientServerError,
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

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerAccountStatus | null>(null);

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
  const [adminModalOpen, setAdminModalOpen] = useState(false);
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
      // Ensure selected level remains accessible after plan change/expiry
      setSelectedLevel((curLevel) => {
        if (canAccessLevel(status.plan, curLevel)) return curLevel;
        setSelectedMode('earth');
        return 1;
      });
    } catch (err) {
      if (isTransientServerError(err)) {
        // Server is restarting or warming up; retry quietly on next sync/action
        return;
      }
      console.warn('Failed to refresh server status:', err);
    }
  }, []);

  // Re-sync account plan/quota/admin status when returning to the tab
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
        setChats([]);
        setActiveChatId(null);
        setPersistedMessages([]);
        setTempMessages([]);
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      setSessionSeed((prev) => prev + 1);
      try {
        const [prof, srv] = await Promise.all([
          getUserProfileDoc(user.uid),
          fetchServerAccount(),
        ]);
        setUserProfile(prof);
        setServerStatus(srv);
        if (prof) {
          void syncProfileToServer({
            nickname: prof.nickname,
            birthDate: prof.birthDate,
            gender: prof.gender,
            personality: prof.personality,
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

  // Subscribe to Firestore chat threads when authenticated and onboarded
  useEffect(() => {
    if (!firebaseUser || !userProfile) return;
    const unsub = subscribeUserChats(firebaseUser.uid, (list) => {
      setChats(list);
    });
    return () => unsub();
  }, [firebaseUser, userProfile]);

  // Subscribe to active chat messages
  useEffect(() => {
    if (!firebaseUser || !userProfile || !activeChatId || isTemporaryMode) {
      setPersistedMessages([]);
      return;
    }
    const unsub = subscribeChatMessages(firebaseUser.uid, activeChatId, (msgs) => {
      setPersistedMessages(msgs);
    });
    return () => unsub();
  }, [firebaseUser, userProfile, activeChatId, isTemporaryMode]);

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
    setSettingsModalTab(null);
    setAdminModalOpen(false);
    setTempMessages([]);
    await signOut(auth);
  };

  const handleExecuteDeleteAccount = async () => {
    if (!firebaseUser || serverStatus?.isAdmin) return;
    stopActiveStream();

    // 1. Server verifies Admin ACC and deletes server-side records
    await confirmApprovedAccountDeletionApi();

    // 2. Delete Firestore chats, messages, and user profile doc while Auth token is valid
    await deleteAllUserDataClient(firebaseUser.uid);

    // 3. Clear client state and delete Firebase Auth user (or sign out if re-auth required)
    setSettingsModalTab(null);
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
    birthDate: string;
    gender: UserProfile['gender'];
    personality: string;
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
    await syncProfileToServer(data);
    const [prof, srv] = await Promise.all([
      getUserProfileDoc(firebaseUser.uid),
      fetchServerAccount(),
    ]);
    setUserProfile(prof);
    setServerStatus(srv);
  };

  const handleUpdateProfile = async (
    patch: Partial<
      Pick<
        UserProfile,
        'nickname' | 'photoURL' | 'birthDate' | 'gender' | 'personality' | 'themePreference'
      >
    >
  ) => {
    if (!firebaseUser || !userProfile) return;
    await updateProfileFieldsDoc(firebaseUser.uid, patch);
    const updated: UserProfile = { ...userProfile, ...patch };
    setUserProfile(updated);
    await syncProfileToServer({
      nickname: updated.nickname,
      birthDate: updated.birthDate,
      gender: updated.gender,
      personality: updated.personality,
    });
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
  }) => {
    if (!userProfile) return;
    setChatError(null);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingSources([]);

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let finalSources: SourceLink[] = [];

    try {
      await streamChatCompletion(
        {
          messages: params.historyForModel,
          mode: selectedMode,
          level: selectedLevel,
          language,
          profileHint: {
            nickname: userProfile.nickname,
            birthDate: userProfile.birthDate,
            personality: userProfile.personality,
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
            if (accumulated.trim()) {
              await params.onFinishSuccess(accumulated, finalSources);
            }
          },
          onError: (msg) => {
            setChatError(msg);
            void refreshServerStatus();
          },
        },
        controller.signal
      );

      if (controller.signal.aborted && accumulated.trim()) {
        await params.onFinishSuccess(accumulated, finalSources);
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
  };

  const handleSendMessage = async (text: string) => {
    if (!firebaseUser || !userProfile || isStreaming) return;
    setPendingUserText(text);

    const historyForModel = [
      ...displayedMessages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: text },
    ];

    if (isTemporaryMode) {
      await executeStreamTurn({
        historyForModel,
        onFinishSuccess: async (fullText, sources) => {
          const now = Date.now();
          const uMsg: ChatMessage = {
            id: generateSafeId(),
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
          setTempMessages((prev) => [...prev, uMsg, aMsg]);
        },
      });
      return;
    }

    const isNewChat = !activeChatId;
    const targetChatId = activeChatId ?? generateSafeId();
    const chatTitle = isNewChat ? deriveAutoChatTitle(text) : '';

    await executeStreamTurn({
      historyForModel,
      onFinishSuccess: async (fullText, sources) => {
        await commitChatTurnBatch({
          uid: firebaseUser.uid,
          chatId: targetChatId,
          isNewChat,
          chatTitle,
          mode: selectedMode,
          level: selectedLevel,
          userMessage: { id: generateSafeId(), content: text },
          assistantMessage: { id: generateSafeId(), content: fullText, sources },
        });
        if (isNewChat) {
          setActiveChatId(targetChatId);
        }
      },
    });
  };

  const handleRegenerateAssistant = async (assistantMsgId: string) => {
    if (!firebaseUser || !userProfile || isStreaming) return;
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#09101d] gap-4">
        <BrandLogo size="lg" />
        <div className="inline-flex items-center gap-1.5" aria-label="Memuat">
          <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-1" />
          <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-2" />
          <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-3" />
        </div>
      </div>
    );
  }

  // Unauthenticated -> Login screen
  if (!firebaseUser) {
    return <LoginView onGoogleLogin={handleGoogleLogin} authError={authError} />;
  }

  // First login -> Mandatory onboarding form
  if (!userProfile) {
    return (
      <OnboardingView
        email={firebaseUser.email ?? ''}
        defaultNickname={firebaseUser.displayName?.split(' ')[0] ?? ''}
        photoURL={firebaseUser.photoURL ?? ''}
        onComplete={handleOnboardingComplete}
        onLogout={handleLogout}
      />
    );
  }

  const effectivePlan = serverStatus?.plan ?? userProfile.plan;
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
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#09101d] text-slate-900 dark:text-slate-100">
      <ChatSidebar
        isOpenMobile={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        chats={chats}
        activeChatId={activeChatId}
        isTemporaryMode={isTemporaryMode}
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
          setSettingsModalTab('plan');
        }}
        onOpenAdmin={() => {
          void refreshServerStatus();
          setAdminModalOpen(true);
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
          setSettingsModalTab('upgrade');
        }}
      />

      <AnimatePresence>
        {settingsModalTab && serverStatus && (
          <SettingsModal
            key="settings-modal"
            initialTab={settingsModalTab}
            language={language}
            userProfile={userProfile}
            googlePhotoURL={firebaseUser.photoURL ?? ''}
            serverStatus={serverStatus}
            onClose={() => setSettingsModalTab(null)}
            onRefreshServerStatus={refreshServerStatus}
            onUpdateProfile={handleUpdateProfile}
            onOpenLegal={(docType) => setLegalDoc(docType)}
            onLogout={handleLogout}
            onExecuteDeleteAccount={handleExecuteDeleteAccount}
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
      </AnimatePresence>
    </div>
  );
}
