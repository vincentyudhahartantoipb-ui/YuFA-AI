import {
  ArrowUp,
  Check,
  Copy,
  EyeOff,
  ExternalLink,
  Menu,
  Pencil,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AI_LEVELS, STARTER_PROMPTS } from '../lib/constants';
import type {
  AiLevelId,
  AiMode,
  ChatMessage,
  FeedbackState,
  PlanType,
  SourceLink,
  UsageCounts,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModeLevelSelector } from './ModeLevelSelector';

interface ChatWorkspaceProps {
  nickname: string;
  plan: PlanType;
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

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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

  const activeLevelInfo = AI_LEVELS.find((l) => l.id === selectedLevel) ?? AI_LEVELS[0];
  const hasConversation = messages.length > 0 || pendingUserText !== null || isStreaming;

  return (
    <div className="flex-1 min-w-0 flex flex-col h-screen bg-slate-50 dark:bg-[#09101d]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Buka riwayat chat"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <ModeLevelSelector
            isOpen={modeMenuOpen}
            onToggle={() => setModeMenuOpen((v) => !v)}
            onClose={() => setModeMenuOpen(false)}
            plan={plan}
            selectedMode={selectedMode}
            selectedLevel={selectedLevel}
            usageToday={usageToday}
            limits={limits}
            onSelectModeAndLevel={onSelectModeAndLevel}
            onOpenUpgrade={onOpenUpgrade}
          />
        </div>

        <button
          type="button"
          onClick={onToggleTemporaryMode}
          aria-pressed={isTemporaryMode}
          className={`yufa-press min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
            isTemporaryMode
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <EyeOff className="w-4 h-4 shrink-0" />
          <span>Chat Sementara</span>
        </button>
      </header>

      {/* Temporary chat notice bar */}
      {isTemporaryMode && (
        <div className="px-4 py-2 bg-blue-50 dark:bg-blue-950/30 border-b border-blue-200/80 dark:border-blue-900/50 text-center text-xs text-blue-800 dark:text-blue-200">
          Mode Chat Sementara aktif — percakapan ini tidak disimpan ke riwayat dan akan hilang saat
          ditutup.
        </div>
      )}

      {/* Messages Area */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-6">
          {!hasConversation ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="py-10 sm:py-16 flex flex-col items-center text-center space-y-7"
            >
              <div className="space-y-3">
                <div className="flex justify-center">
                  <BrandLogo size="lg" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Halo, {nickname}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Mode aktif: {selectedMode === 'galaxy' ? 'YuFA Galaxy 1.2' : 'YuFA Earth 1.0'} ·{' '}
                  {activeLevelInfo.name}. Apa yang ingin Anda bahas hari ini?
                </p>
              </div>

              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void onSendMessage(prompt)}
                    className="yufa-press p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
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
                          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-500 p-3 space-y-2.5 shadow-sm">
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
                                Batal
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
                                Simpan & Kirim Ulang
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="rounded-2xl rounded-br-md bg-blue-600 text-white px-4 py-3 text-sm sm:text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.content}
                            </div>
                            <div className="flex items-center justify-end gap-1 px-1">
                              <button
                                type="button"
                                onClick={() => void handleCopy(msg.id, msg.content)}
                                aria-label="Salin pesan"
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
                      <div className="w-full space-y-2.5">
                        <div className="flex items-start gap-3">
                          <div className="hidden sm:block pt-0.5">
                            <BrandLogo size="sm" className="!h-7 !w-7" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <MarkdownRenderer content={msg.content} />

                            {msg.sources.length > 0 && (
                              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                                  Tautan Sumber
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
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 text-xs text-blue-600 dark:text-blue-400 max-w-full"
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
                                <span>{copiedId === msg.id ? 'Disalin' : 'Salin'}</span>
                              </button>

                              {!isStreaming && (
                                <button
                                  type="button"
                                  onClick={() => void onRegenerateAssistant(msg.id)}
                                  className="min-h-[34px] px-2.5 py-1 flex items-center gap-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Regenerate</span>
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
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Optimistic pending user bubble while streaming */}
              {pendingUserText && (
                <div className="yufa-enter flex flex-col items-end">
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-md bg-blue-600 text-white px-4 py-3 text-sm sm:text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words">
                    {pendingUserText}
                  </div>
                </div>
              )}

              {/* Streaming assistant response or symbol-only loading indicator */}
              {isStreaming && (
                <div className="flex items-start gap-3">
                  <div className="hidden sm:block pt-0.5">
                    <BrandLogo size="sm" className="!h-7 !w-7" />
                  </div>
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
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-blue-600 dark:text-blue-400"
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
              className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-red-700 dark:text-red-300"
            >
              <span>{chatError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      {/* Input Composer */}
      <div className="px-3 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-[#09101d] dark:via-[#09101d]">
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl mx-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-2 flex items-end gap-2 focus-within:border-blue-500 transition-colors"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tulis pesan untuk YuFA..."
            aria-label="Tulis pesan"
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
              className="yufa-press min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white cursor-pointer shrink-0"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
