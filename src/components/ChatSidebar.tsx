import {
  Check,
  Globe,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { useState } from 'react';
import { LANGUAGE_OPTIONS, UI_COPY } from '../lib/i18n';
import type { AppLanguage, ChatThread, PlanType } from '../types';
import { PlanEmblem } from './PlanEmblem';
import { YuFAWordmark } from './YuFAWordmark';

interface ChatSidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
  isTemporaryMode: boolean;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onRenameChat: (chatId: string, newTitle: string) => Promise<void>;
  onDeleteChat: (chatId: string) => Promise<void>;
  nickname: string;
  photoURL: string;
  plan: PlanType;
  isAdmin: boolean;
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  onOpenSettings: () => void;
  onOpenAdmin: () => void;
}

export function ChatSidebar({
  isOpenMobile,
  onCloseMobile,
  chats,
  activeChatId,
  isTemporaryMode,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onDeleteChat,
  nickname,
  photoURL,
  plan,
  isAdmin,
  language,
  onChangeLanguage,
  onOpenSettings,
  onOpenAdmin,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const t = UI_COPY[language].sidebar;

  const filtered = chats.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const handleSaveRename = async (chatId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      await onRenameChat(chatId, trimmed);
    }
    setEditingChatId(null);
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -70 || info.velocity.x < -300) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-r border-slate-200/80 dark:border-slate-800/80">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-2 min-w-0">
          <YuFAWordmark size="md" />
          <PlanEmblem plan={plan} size="sm" />
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup sidebar"
          className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* New Chat & Search */}
      <div className="p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="yufa-press w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t.newChat}</span>
        </button>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-transparent focus:border-blue-500 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            {searchQuery.trim() ? t.searchEmpty : t.historyEmpty}
          </div>
        ) : (
          filtered.map((chat) => {
            const isActive = !isTemporaryMode && activeChatId === chat.id;
            const isEditing = editingChatId === chat.id;
            const isDeleting = confirmDeleteId === chat.id;

            return (
              <div
                key={chat.id}
                className={`group rounded-xl transition-colors duration-150 ${
                  isActive
                    ? 'bg-blue-50/90 dark:bg-blue-950/45 text-blue-900 dark:text-blue-200'
                    : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/65 text-slate-700 dark:text-slate-300'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1 p-1.5">
                    <input
                      type="text"
                      maxLength={120}
                      autoFocus
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveRename(chat.id);
                        if (e.key === 'Escape') setEditingChatId(null);
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-blue-500 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveRename(chat.id)}
                      aria-label="Simpan nama"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  </div>
                ) : isDeleting ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="text-red-600 dark:text-red-400 font-medium truncate">
                      {t.deleteConfirm}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteChat(chat.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-red-600 text-white font-medium cursor-pointer"
                      >
                        {t.deleteBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {t.cancelBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 pr-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(chat.id);
                        onCloseMobile();
                      }}
                      className="flex-1 min-w-0 min-h-[42px] flex items-center gap-2.5 px-3 py-2 text-left text-xs sm:text-sm cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4 shrink-0 opacity-60" />
                      <span className="truncate font-medium">{chat.title}</span>
                    </button>
                    <div className="flex items-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity duration-150 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingChatId(chat.id);
                          setEditingTitle(chat.title);
                          setConfirmDeleteId(null);
                        }}
                        aria-label="Ganti nama chat"
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(chat.id);
                          setEditingChatId(null);
                        }}
                        aria-label="Hapus chat"
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer: Language Switcher + Admin + Settings/Profile */}
      <div className="p-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2.5">
        {/* Language selector above Settings */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>{t.languageLabel}</span>
          </div>
          <div
            role="group"
            aria-label={t.languageLabel}
            className="yufa-liquid-card grid grid-cols-3 gap-1 p-1 rounded-xl border border-slate-200/80 dark:border-slate-800/80"
          >
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = language === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeLanguage(opt.id)}
                  aria-pressed={active}
                  className={`min-h-[32px] px-1.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              onOpenAdmin();
              onCloseMobile();
            }}
            className="yufa-press yufa-liquid-card w-full min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-800/70 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{t.adminPanel}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          aria-label={t.settingsLabel}
          className="yufa-press w-full min-h-[48px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {photoURL ? (
              <img
                src={photoURL}
                alt={nickname}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white text-sm font-semibold flex items-center justify-center shrink-0">
                {(nickname || 'Y')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {nickname}
              </div>
              <div className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                {t.planPrefix} {plan}
              </div>
            </div>
          </div>
          <Settings className="w-4 h-4 text-slate-500 shrink-0" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile swipeable drawer */}
      <AnimatePresence>
        {isOpenMobile && (
          <div className="lg:hidden fixed inset-0 z-40 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              drag="x"
              dragConstraints={{ left: -280, right: 0 }}
              dragElastic={0.06}
              onDragEnd={handleDragEnd}
              className="yufa-liquid-glass relative z-50 w-[280px] max-w-[85vw] h-full overflow-hidden"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
