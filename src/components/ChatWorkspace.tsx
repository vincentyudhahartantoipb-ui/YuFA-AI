import {
  ArrowUp,
  Ban,
  BellRing,
  Check,
  Copy,
  EyeOff,
  ExternalLink,
  Layers,
  Lock,
  Menu,
  Pencil,
  RefreshCw,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type TouchEvent,
} from 'react';
import { AI_LEVELS, canAccessLevel } from '../lib/constants';
import { triggerHaptic } from '../lib/haptics';
import {
  getDayPeriod,
  pickRotatingStarterPrompts,
  UI_COPY,
  type DayPeriod,
} from '../lib/i18n';
import type {
  AiLevelId,
  AiMode,
  AppLanguage,
  BanInfo,
  ChatMessage,
  FeedbackState,
  PlanType,
  RestReminderSettings,
  SourceLink,
  UsageCounts,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModeLevelSelector } from './ModeLevelSelector';

interface ChatWorkspaceProps {
  nickname: string;
  plan: PlanType;
  language: AppLanguage;
  sessionSeed: number;
  usageToday: UsageCounts;
  limits: Record<AiLevelId, number | null>;
  selectedMode: AiMode;
  selectedLevel: AiLevelId;
  hapticEnabled?: boolean;
  reminders?: RestReminderSettings;
  onSelectModeAndLevel: (mode: AiMode, level: AiLevelId) => void;
  isTemporaryMode: boolean;
  onToggleTemporaryMode: () => void;
  messages: ChatMessage[];
  pendingUserText: string | null;
  streamingText: string;
  streamingSources: SourceLink[];
  isStreaming: boolean;
  chatError: string | null;
  onDismissError: () => void;
  onSendMessage: (text: string) => Promise<boolean>;
  onStopStreaming: () => void;
  onRegenerateAssistant: (assistantMsgId: string) => Promise<void>;
  onEditUserMessage: (userMsgId: string, newContent: string) => Promise<void>;
  onSetFeedback: (msgId: string, feedback: FeedbackState) => Promise<void>;
  onOpenMobileSidebar: () => void;
  onOpenUpgrade: () => void;
  banInfo?: BanInfo | null;
  onOpenBanModal?: () => void;
}

export function ChatWorkspace({
  nickname,
  plan,
  language,
  sessionSeed,
  usageToday,
  limits,
  selectedMode,
  selectedLevel,
  hapticEnabled = true,
  reminders,
  onSelectModeAndLevel,
  isTemporaryMode,
  onToggleTemporaryMode,
  messages,
  pendingUserText,
  streamingText,
  streamingSources,
  isStreaming,
  chatError,
  onDismissError,
  onSendMessage,
  onStopStreaming,
  onRegenerateAssistant,
  onEditUserMessage,
  onSetFeedback,
  onOpenMobileSidebar,
  onOpenUpgrade,
  banInfo = null,
  onOpenBanModal,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [restNotice, setRestNotice] = useState<string | null>(null);
  const [powerBurst, setPowerBurst] = useState<{
    key: number;
    kind: 'galaxy' | 'deep-search';
  } | null>(null);
  const [deepSearchTapKey, setDeepSearchTapKey] = useState(0);
  const levelCloseDelayRef = useRef<number | null>(null);

  // Time-of-day greeting state (Morning / Noon / Afternoon / Night)
  const [dayPeriod, setDayPeriod] = useState<DayPeriod>(() => getDayPeriod());
  // Rotating starter prompt templates (refreshed on login, new chat, language switch, and periodically)
  const [starterPrompts, setStarterPrompts] = useState<string[]>(() =>
    pickRotatingStarterPrompts(language)
  );
  const [promptBatchKey, setPromptBatchKey] = useState(0);

  const mainRef = useRef<HTMLElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const edgeSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastDailyTriggerRef = useRef<string>('');

  const t = UI_COPY[language].workspace;
  const modeT = UI_COPY[language].modeSelector;
  const levelText = modeT.levels[selectedLevel];
  const hasConversation = messages.length > 0 || pendingUserText !== null || isStreaming;

  // Update dayPeriod every 60 seconds so greeting always matches local time
  useEffect(() => {
    setDayPeriod(getDayPeriod());
    const interval = window.setInterval(() => {
      setDayPeriod(getDayPeriod());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  // Rest & Break Reminder interval + daily clock check
  useEffect(() => {
    if (!reminders?.enabled) {
      setRestNotice(null);
      return;
    }

    const intervalMs = Math.max(15, reminders.intervalMinutes || 60) * 60_000;
    const noteSuffix = reminders.note?.trim() ? ` — ${reminders.note.trim()}` : '';

    const intervalTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      triggerHaptic(hapticEnabled, 'medium');
      setRestNotice(
        `Pengingat istirahat (${reminders.intervalMinutes} menit): luangkan waktu sejenak untuk minum atau meregangkan mata${noteSuffix}.`
      );
    }, intervalMs);

    const dailyClockTimer = window.setInterval(() => {
      if (!reminders.dailyTime) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const dayKey = `${now.toDateString()}_${hhmm}`;
      if (hhmm === reminders.dailyTime && lastDailyTriggerRef.current !== dayKey) {
        lastDailyTriggerRef.current = dayKey;
        triggerHaptic(hapticEnabled, 'medium');
        setRestNotice(
          `Jadwal pengingat pukul ${reminders.dailyTime} telah tiba${noteSuffix}.`
        );
      }
    }, 30_000);

    return () => {
      window.clearInterval(intervalTimer);
      window.clearInterval(dailyClockTimer);
    };
  }, [reminders?.enabled, reminders?.intervalMinutes, reminders?.dailyTime, reminders?.note, hapticEnabled]);

  // Rotate starter templates on login/sessionSeed or language change
  useEffect(() => {
    setStarterPrompts((prev) => pickRotatingStarterPrompts(language, prev));
    setPromptBatchKey((k) => k + 1);
  }, [language, sessionSeed]);

  // Periodically refresh starter templates every 45 seconds when viewing the welcome screen
  useEffect(() => {
    if (hasConversation) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setStarterPrompts((prev) => pickRotatingStarterPrompts(language, prev));
      setPromptBatchKey((k) => k + 1);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [hasConversation, language]);

  const handleShufflePrompts = () => {
    triggerHaptic(hapticEnabled, 'light');
    setStarterPrompts((prev) => pickRotatingStarterPrompts(language, prev));
    setPromptBatchKey((k) => k + 1);
  };

  useEffect(() => {
    if (!hasConversation) {
      if (mainRef.current) {
        mainRef.current.scrollTop = 0;
      }
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [hasConversation, messages.length, pendingUserText, streamingText, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    if (banInfo) {
      triggerHaptic(hapticEnabled, 'medium');
      setLevelMenuOpen(false);
      onOpenBanModal?.();
      return;
    }
    const trimmed = input.trim();
    if (!trimmed) return;
    triggerHaptic(hapticEnabled, 'light');
    setLevelMenuOpen(false);
    setInput('');
    const sent = await onSendMessage(trimmed);
    if (!sent) {
      setInput((cur) => (cur.trim() ? cur : trimmed));
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic(hapticEnabled, 'light');
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!powerBurst) return;
    const timer = window.setTimeout(() => {
      setPowerBurst(null);
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [powerBurst]);

  useEffect(() => {
    return () => {
      if (levelCloseDelayRef.current !== null) {
        window.clearTimeout(levelCloseDelayRef.current);
      }
    };
  }, []);

  const triggerPowerBurst = (kind: 'galaxy' | 'deep-search') => {
    setPowerBurst({ key: Date.now(), kind });
  };

  const handleChooseLevel = (levelId: AiLevelId, mode: AiMode) => {
    if (levelCloseDelayRef.current !== null) {
      window.clearTimeout(levelCloseDelayRef.current);
      levelCloseDelayRef.current = null;
    }
    if (!canAccessLevel(plan, levelId)) {
      triggerHaptic(hapticEnabled, 'light');
      setLevelMenuOpen(false);
      onOpenUpgrade();
      return;
    }
    if (levelId === 5) {
      triggerHaptic(hapticEnabled, 'medium');
      setDeepSearchTapKey((k) => k + 1);
      triggerPowerBurst('deep-search');
      onSelectModeAndLevel(mode, levelId);
      levelCloseDelayRef.current = window.setTimeout(() => {
        levelCloseDelayRef.current = null;
        setLevelMenuOpen(false);
      }, 175);
      return;
    }
    if (mode === 'galaxy' && selectedMode !== 'galaxy') {
      triggerHaptic(hapticEnabled, 'medium');
      triggerPowerBurst('galaxy');
    } else {
      triggerHaptic(hapticEnabled, 'light');
    }
    onSelectModeAndLevel(mode, levelId);
    setLevelMenuOpen(false);
  };

  const handleEdgeTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const touch = e.changedTouches[0];
    if (touch && touch.clientX <= 36) {
      edgeSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
    } else {
      edgeSwipeStartRef.current = null;
    }
  };

  const handleEdgeTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = edgeSwipeStartRef.current;
    edgeSwipeStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (dx > 52 && dx > dy * 1.4) {
      triggerHaptic(hapticEnabled, 'light');
      onOpenMobileSidebar();
    }
  };

  return (
    <div
      onTouchStart={handleEdgeTouchStart}
      onTouchEnd={handleEdgeTouchEnd}
      className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-slate-50 dark:bg-[#09101d]"
    >
      {/* Liquid Glass Top Bar */}
      <header className="yufa-liquid-bar relative shrink-0 z-20 min-h-14 pt-[env(safe-area-inset-top)] px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(hapticEnabled, 'light');
              onOpenMobileSidebar();
            }}
            aria-label="Buka riwayat chat"
            className="yufa-press lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <ModeLevelSelector
            isOpen={modeMenuOpen}
            onToggle={() => {
              setLevelMenuOpen(false);
              setModeMenuOpen((v) => !v);
            }}
            onClose={() => setModeMenuOpen(false)}
            plan={plan}
            language={language}
            selectedMode={selectedMode}
            selectedLevel={selectedLevel}
            usageToday={usageToday}
            limits={limits}
            hapticEnabled={hapticEnabled}
            powerBurstKey={powerBurst?.key ?? 0}
            onPowerTrigger={triggerPowerBurst}
            onSelectModeAndLevel={onSelectModeAndLevel}
            onOpenUpgrade={onOpenUpgrade}
          />
        </div>

        {/* Icon-only Temporary Chat button */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(hapticEnabled, 'light');
            onToggleTemporaryMode();
          }}
          aria-pressed={isTemporaryMode}
          aria-label={isTemporaryMode ? t.temporaryChatOffTooltip : t.temporaryChatTooltip}
          title={isTemporaryMode ? t.temporaryChatOffTooltip : t.temporaryChatTooltip}
          className={`yufa-press min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
            isTemporaryMode
              ? 'border-blue-500/80 bg-blue-600/15 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 shadow-sm'
              : 'yufa-liquid-card border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-blue-400/60'
          }`}
        >
          <EyeOff className="w-4 h-4" />
        </button>

        {/* Razor-thin luminous beam on Galaxy 1.2 / Research Mendalam activation */}
        {powerBurst && (
          <div
            key={`top-beam-${powerBurst.key}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] yufa-power-beam"
          />
        )}
      </header>

      {/* Temporary chat notice bar */}
      <AnimatePresence>
        {isTemporaryMode && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="shrink-0 px-4 py-2 bg-blue-50/90 dark:bg-blue-950/35 border-b border-blue-200/70 dark:border-blue-900/50 text-center text-xs text-blue-800 dark:text-blue-200"
          >
            {t.temporaryNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rest / Break Reminder Banner */}
      <AnimatePresence>
        {restNotice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14 }}
            className="shrink-0 px-4 py-2 bg-amber-50/95 dark:bg-amber-950/40 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center justify-center gap-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>{restNotice}</span>
            <button
              type="button"
              onClick={() => setRestNotice(null)}
              aria-label="Tutup pengingat"
              className="p-1 rounded-lg hover:bg-amber-200/50 dark:hover:bg-amber-900/40 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Messages Area */}
      <main
        ref={mainRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col"
      >
        <div
          className={`w-full max-w-3xl mx-auto ${
            !hasConversation ? 'my-auto py-2 sm:py-6 space-y-6' : 'space-y-6'
          }`}
        >
          {!hasConversation ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center text-center space-y-5 sm:space-y-7"
            >
              <div className="space-y-2.5 max-w-lg">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                  {t.greetings[dayPeriod](nickname)}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.subtitles[dayPeriod]}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.activeModePrefix} YuFA {selectedMode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0'} ·{' '}
                  {levelText.name}
                </p>
              </div>

              <div className="w-full space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t.promptSectionLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleShufflePrompts}
                    aria-label={t.promptRefreshTooltip}
                    title={t.promptRefreshTooltip}
                    className="yufa-press min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${language}-${promptBatchKey}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                    className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left"
                  >
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={isStreaming}
                        onClick={async () => {
                          if (banInfo) {
                            triggerHaptic(hapticEnabled, 'medium');
                            onOpenBanModal?.();
                            return;
                          }
                          triggerHaptic(hapticEnabled, 'light');
                          const sent = await onSendMessage(prompt);
                          if (!sent) {
                            setInput((cur) => (cur.trim() ? cur : prompt));
                          }
                        }}
                        className="yufa-press yufa-liquid-card p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 hover:border-blue-400/70 dark:hover:border-blue-500/70 disabled:opacity-50 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          ) : (
            <>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isEditingThis = editingMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`yufa-enter flex flex-col ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    {isUser ? (
                      <div className="max-w-[88%] sm:max-w-[78%] space-y-1.5">
                        {isEditingThis ? (
                          <div className="yufa-liquid-card rounded-2xl border border-blue-500 p-3 space-y-2.5 shadow-sm">
                            <textarea
                              rows={3}
                              value={editingDraft}
                              onChange={(e) => setEditingDraft(e.target.value)}
                              className="w-full min-w-[240px] sm:min-w-[340px] bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {t.editCancel}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const next = editingDraft.trim();
                                  setEditingMsgId(null);
                                  if (next) {
                                    triggerHaptic(hapticEnabled, 'light');
                                    await onEditUserMessage(msg.id, next);
                                  }
                                }}
                                className="yufa-press px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                {t.editSave}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="rounded-2xl rounded-br-md bg-blue-600 text-white px-4 py-3 text-sm sm:text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words shadow-sm">
                              {msg.content}
                            </div>
                            <div className="flex items-center justify-end gap-1 px-1">
                              <button
                                type="button"
                                onClick={() => void handleCopy(msg.id, msg.content)}
                                aria-label={t.copy}
                                className="yufa-tap min-h-[32px] px-2 flex items-center gap-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {!isStreaming && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingDraft(msg.content);
                                  }}
                                  aria-label="Edit pesan"
                                  className="yufa-tap min-h-[32px] px-2 flex items-center gap-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="w-full min-w-0 space-y-2.5">
                        <MarkdownRenderer content={msg.content} />

                        {msg.sources.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                              {t.sourcesLabel}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.sources
                                .filter(
                                  (s) =>
                                    s.url.startsWith('https://') ||
                                    s.url.startsWith('http://')
                                )
                                .map((s) => (
                                  <a
                                    key={s.url}
                                    href={s.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="yufa-liquid-card inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 hover:border-blue-400 text-xs text-blue-600 dark:text-blue-400 max-w-full"
                                  >
                                    <span className="truncate max-w-[220px]">{s.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                ))}
                            </div>
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.content)}
                            className="yufa-tap min-h-[34px] px-2.5 py-1 flex items-center gap-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedId === msg.id ? t.copied : t.copy}</span>
                          </button>

                          {!isStreaming && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(hapticEnabled, 'light');
                                void onRegenerateAssistant(msg.id);
                              }}
                              className="yufa-tap min-h-[34px] px-2.5 py-1 flex items-center gap-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{t.regenerate}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(hapticEnabled, 'light');
                              void onSetFeedback(
                                msg.id,
                                msg.feedback === 'like' ? 'none' : 'like'
                              );
                            }}
                            aria-label="Suka"
                            className={`yufa-tap min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
                              msg.feedback === 'like'
                                ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(hapticEnabled, 'light');
                              void onSetFeedback(
                                msg.id,
                                msg.feedback === 'dislike' ? 'none' : 'dislike'
                              );
                            }}
                            aria-label="Tidak suka"
                            className={`yufa-tap min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
                              msg.feedback === 'dislike'
                                ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Optimistic pending user bubble while streaming (hidden once committed to messages) */}
              {pendingUserText &&
                !messages
                  .slice(-2)
                  .some((m) => m.role === 'user' && m.content === pendingUserText) && (
                <div className="yufa-enter flex flex-col items-end">
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-md bg-blue-600 text-white px-4 py-3 text-sm sm:text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words shadow-sm">
                    {pendingUserText}
                  </div>
                </div>
              )}

              {/* Streaming assistant response or symbol-only loading indicator */}
              {isStreaming && (
                <div className="w-full">
                  <div className="flex-1 min-w-0">
                    {streamingText ? (
                      <>
                        <MarkdownRenderer content={streamingText} />
                        {streamingSources.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {streamingSources.map((s) => (
                              <a
                                key={s.url}
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="yufa-liquid-card inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-xs text-blue-600 dark:text-blue-400"
                              >
                                <span className="truncate max-w-[200px]">{s.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      /* Animated loading symbol ONLY, zero text */
                      <div
                        className="inline-flex items-center gap-1.5 py-3 px-1"
                        aria-label="Memuat"
                      >
                        <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-1" />
                        <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-2" />
                        <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 yufa-dot-3" />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {chatError && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/40 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-red-700 dark:text-red-300"
            >
              <span>{chatError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                {t.closeError}
              </button>
            </div>
          )}

          {hasConversation && <div ref={bottomRef} />}
        </div>
      </main>

      {/* Input Composer with Level Kecerdasan Selector next to Send button */}
      <div className="shrink-0 px-3 sm:px-6 lg:px-8 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-slate-50 via-slate-50/90 to-transparent dark:from-[#09101d] dark:via-[#09101d]/90">
        <div className="relative max-w-3xl mx-auto">
          <AnimatePresence>
            {levelMenuOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                  className="fixed inset-0 z-30 bg-slate-950/25 sm:bg-transparent"
                  onClick={() => setLevelMenuOpen(false)}
                />
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  style={{ willChange: 'transform, opacity' }}
                  className="yufa-liquid-glass absolute bottom-[calc(100%+0.625rem)] right-0 z-40 w-full sm:w-[440px] max-h-[min(70dvh,480px)] overflow-y-auto overscroll-contain rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-2xl"
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800/70">
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {t.intelligenceLevelLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {modeT.activePlan} {plan}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLevelMenuOpen(false)}
                      aria-label="Tutup pilihan level"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {AI_LEVELS.map((lvl) => {
                      const unlocked = canAccessLevel(plan, lvl.id);
                      const isActive = selectedLevel === lvl.id;
                      const limit = limits[lvl.id];
                      const used = usageToday[String(lvl.id) as keyof UsageCounts] ?? 0;
                      const remaining = limit === null ? null : Math.max(0, limit - used);
                      const lvlCopy = modeT.levels[lvl.id];

                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => handleChooseLevel(lvl.id, lvl.mode)}
                          className={`relative overflow-hidden yufa-tap w-full flex items-start justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left cursor-pointer ${
                            !unlocked
                              ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-950/40 opacity-85 hover:opacity-100'
                              : isActive
                              ? lvl.id === 5
                                ? 'border-indigo-500 dark:border-sky-400/80 bg-indigo-50/75 dark:bg-sky-950/35'
                                : 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50'
                              : 'border-slate-200/70 dark:border-slate-800/70 bg-white/60 dark:bg-slate-950/40 hover:bg-slate-50/90 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          {unlocked && isActive && lvl.id === 5 && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-400 to-transparent opacity-90"
                            />
                          )}
                          {lvl.id === 5 && deepSearchTapKey > 0 && (
                            <span
                              key={`deep-search-flash-${deepSearchTapKey}`}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-xl yufa-power-tap-flash"
                            />
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              <span>
                                {lvl.id}. {lvlCopy.name}
                              </span>
                              <span className="text-slate-400 font-normal" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                {lvl.mode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0'}
                              </span>
                            </div>
                            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {lvlCopy.summary}
                            </p>
                          </div>

                          <div className="shrink-0 pt-0.5 text-[11px] font-medium">
                            {unlocked ? (
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {remaining === null ? 'Unlimited' : `${remaining}/${limit}`}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                <Lock className="w-3 h-3" />
                                <span>{modeT.unlockAt(lvl.minPlan)}</span>
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>

          {banInfo && (
            <button
              type="button"
              onClick={() => onOpenBanModal?.()}
              className="w-full mb-2 px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/40 text-left flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 hover:bg-red-100/80 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-medium">
                  {banInfo.banSource === 'admin'
                    ? 'Akun dibatasi oleh Admin — tidak dapat mengirim pesan.'
                    : 'Akun dibatasi otomatis oleh Sistem — tidak dapat mengirim pesan.'}
                </span>
              </span>
              <span className="shrink-0 font-semibold underline">Lihat Alasan</span>
            </button>
          )}

          <form
            onSubmit={handleSubmit}
            className={`relative overflow-hidden yufa-liquid-card rounded-2xl border p-2 flex items-end gap-1.5 sm:gap-2 focus-within:border-blue-500 transition-colors ${
              banInfo
                ? 'border-red-300/80 dark:border-red-900/60 opacity-90'
                : selectedMode === 'galaxy' || selectedLevel === 5
                ? 'border-indigo-400/60 dark:border-sky-400/35'
                : 'border-slate-200/80 dark:border-slate-800/80'
            }`}
          >
            {powerBurst && (
              <>
                <span
                  key={`composer-beam-${powerBurst.key}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] yufa-power-beam"
                />
                <span
                  key={`composer-halo-${powerBurst.key}`}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl yufa-power-halo"
                />
              </>
            )}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                banInfo
                  ? 'Akun sedang dibatasi — ketuk untuk melihat alasan'
                  : t.promptInputPlaceholder
              }
              aria-label={t.promptInputPlaceholder}
              className="flex-1 min-w-0 max-h-[180px] min-h-[44px] px-2.5 sm:px-3 py-2.5 bg-transparent text-sm sm:text-[0.95rem] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none"
            />

            {/* Icon-only Intelligence Level Selector positioned right beside the Send button */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(hapticEnabled, 'light');
                setModeMenuOpen(false);
                setLevelMenuOpen((v) => !v);
              }}
              aria-expanded={levelMenuOpen}
              aria-label={`${t.intelligenceLevelLabel}: ${levelText.name}`}
              title={`${t.intelligenceLevelLabel}: ${levelText.name}`}
              className={`relative overflow-hidden yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border shrink-0 cursor-pointer ${
                levelMenuOpen
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300'
                  : selectedLevel === 5
                  ? 'border-sky-400/80 dark:border-sky-400/60 bg-indigo-50/80 dark:bg-sky-950/45 text-indigo-600 dark:text-sky-300 shadow-[0_0_12px_-3px_rgba(56,189,248,0.45)]'
                  : 'border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 text-slate-600 dark:text-slate-300 hover:border-blue-400/60'
              }`}
            >
              {powerBurst && selectedLevel === 5 && (
                <span
                  key={`level-halo-${powerBurst.key}`}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl yufa-power-halo"
                />
              )}
              <Layers className="w-4 h-4 shrink-0" />
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(hapticEnabled, 'medium');
                  onStopStreaming();
                }}
                aria-label="Hentikan"
                className="yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 dark:bg-slate-700 text-white cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && !banInfo}
                aria-label={t.promptInputPlaceholder}
                title={t.promptInputPlaceholder}
                className={`yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white cursor-pointer shrink-0 shadow-sm ${
                  banInfo
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed'
                }`}
              >
                {banInfo ? <Ban className="w-4 h-4" /> : <ArrowUp className="w-5 h-5" />}
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
