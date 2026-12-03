import {
  ArrowUp,
  Check,
  Copy,
  EyeOff,
  ExternalLink,
  Menu,
  Pencil,
  RefreshCw,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  ChatMessage,
  FeedbackState,
  PlanType,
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
  onSendMessage: (text: string) => Promise<void>;
  onStopStreaming: () => void;
  onRegenerateAssistant: (assistantMsgId: string) => Promise<void>;
  onEditUserMessage: (userMsgId: string, newContent: string) => Promise<void>;
  onSetFeedback: (msgId: string, feedback: FeedbackState) => Promise<void>;
  onOpenMobileSidebar: () => void;
  onOpenUpgrade: () => void;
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
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  // Time-of-day greeting state (Morning / Noon / Afternoon / Night)
  const [dayPeriod, setDayPeriod] = useState<DayPeriod>(() => getDayPeriod());
  // Rotating starter prompt templates (refreshed on login, new chat, language switch, and periodically)
  const [starterPrompts, setStarterPrompts] = useState<string[]>(() =>
    pickRotatingStarterPrompts(language)
  );
  const [promptBatchKey, setPromptBatchKey] = useState(0);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const t = UI_COPY[language].workspace;
  const levelText = UI_COPY[language].modeSelector.levels[selectedLevel];
  const hasConversation = messages.length > 0 || pendingUserText !== null || isStreaming;

  // Update dayPeriod every 60 seconds so greeting always matches local time
  useEffect(() => {
    setDayPeriod(getDayPeriod());
    const interval = window.setInterval(() => {
      setDayPeriod(getDayPeriod());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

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
    setStarterPrompts((prev) => pickRotatingStarterPrompts(language, prev));
    setPromptBatchKey((k) => k + 1);
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, pendingUserText, streamingText, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    const trimmed = input.trim();
    if (!trimmed) return;
    setInput('');
    await onSendMessage(trimmed);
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
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col h-screen bg-slate-50 dark:bg-[#09101d]">
      {/* Liquid Glass Top Bar */}
      <header className="yufa-liquid-bar sticky top-0 z-20 h-14 px-3 sm:px-5 flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Buka riwayat chat"
            className="yufa-press lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <ModeLevelSelector
            isOpen={modeMenuOpen}
            onToggle={() => setModeMenuOpen((v) => !v)}
            onClose={() => setModeMenuOpen(false)}
            plan={plan}
            language={language}
            selectedMode={selectedMode}
            selectedLevel={selectedLevel}
            usageToday={usageToday}
            limits={limits}
            onSelectModeAndLevel={onSelectModeAndLevel}
            onOpenUpgrade={onOpenUpgrade}
          />
        </div>

        {/* Icon-only Temporary Chat button */}
        <button
          type="button"
          onClick={onToggleTemporaryMode}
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
      </header>

      {/* Temporary chat notice bar */}
      <AnimatePresence>
        {isTemporaryMode && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="px-4 py-2 bg-blue-50/90 dark:bg-blue-950/35 border-b border-blue-200/70 dark:border-blue-900/50 text-center text-xs text-blue-800 dark:text-blue-200"
          >
            {t.temporaryNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Messages Area */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-6">
          {!hasConversation ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="py-8 sm:py-14 flex flex-col items-center text-center space-y-7"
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
                        onClick={() => void onSendMessage(prompt)}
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
                                className="min-h-[32px] px-2 flex items-center gap-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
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
                                  className="min-h-[32px] px-2 flex items-center gap-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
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
                            className="min-h-[34px] px-2.5 py-1 flex items-center gap-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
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
                              onClick={() => void onRegenerateAssistant(msg.id)}
                              className="min-h-[34px] px-2.5 py-1 flex items-center gap-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{t.regenerate}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void onSetFeedback(
                                msg.id,
                                msg.feedback === 'like' ? 'none' : 'like'
                              )
                            }
                            aria-label="Suka"
                            className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
                              msg.feedback === 'like'
                                ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void onSetFeedback(
                                msg.id,
                                msg.feedback === 'dislike' ? 'none' : 'dislike'
                              )
                            }
                            aria-label="Tidak suka"
                            className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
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

              {/* Optimistic pending user bubble while streaming */}
              {pendingUserText && (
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

          <div ref={bottomRef} />
        </div>
      </main>

      {/* Input Composer with enhanced liquid glass */}
      <div className="px-3 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-slate-50 via-slate-50/90 to-transparent dark:from-[#09101d] dark:via-[#09101d]/90">
        <form
          onSubmit={handleSubmit}
          className="yufa-liquid-card max-w-3xl mx-auto rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-2 flex items-end gap-2 focus-within:border-blue-500 transition-colors"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.promptInputPlaceholder}
            aria-label={t.promptInputPlaceholder}
            className="flex-1 max-h-[180px] min-h-[44px] px-3 py-2.5 bg-transparent text-sm sm:text-[0.95rem] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              aria-label="Hentikan"
              className="yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 dark:bg-slate-700 text-white cursor-pointer shrink-0"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Kirim pesan"
              className="yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white cursor-pointer shrink-0 shadow-sm"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
