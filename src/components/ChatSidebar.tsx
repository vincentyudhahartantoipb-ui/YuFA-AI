import {
  Check,
  ChevronDown,
  Folder,
  FolderInput,
  FolderPlus,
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
import { useState, type FormEvent } from 'react';
import { triggerHaptic } from '../lib/haptics';
import { LANGUAGE_OPTIONS, UI_COPY } from '../lib/i18n';
import type { AppLanguage, ChatProject, ChatThread, PlanType } from '../types';
import { PlanEmblem } from './PlanEmblem';
import { YuFAWordmark } from './YuFAWordmark';

interface ChatSidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
  isTemporaryMode: boolean;
  projects: ChatProject[];
  chatProjectMap: Record<string, string>;
  hapticEnabled?: boolean;
  onCreateProject: (name: string) => Promise<void>;
  onRenameProject: (id: string, name: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onAssignChatProject: (chatId: string, projectId: string | null) => Promise<void>;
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
  onOpenPlanSpotlight?: () => void;
}

export function ChatSidebar({
  isOpenMobile,
  onCloseMobile,
  chats,
  activeChatId,
  isTemporaryMode,
  projects,
  chatProjectMap,
  hapticEnabled = true,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onAssignChatProject,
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
  onOpenPlanSpotlight,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [assigningChatId, setAssigningChatId] = useState<string | null>(null);

  // Proyek folder state
  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<'all' | 'ungrouped' | string>(
    'all'
  );
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState('');

  const t = UI_COPY[language].sidebar;
  const projectMapById = new Map(projects.map((p) => [p.id, p]));

  const filtered = chats.filter((c) => {
    const matchesSearch = c.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
    if (!matchesSearch) return false;
    const assignedProjId = chatProjectMap[c.id];
    const hasValidProj = Boolean(assignedProjId && projectMapById.has(assignedProjId));

    if (selectedProjectFilter === 'all') return true;
    if (selectedProjectFilter === 'ungrouped') return !hasValidProj;
    return assignedProjId === selectedProjectFilter;
  });

  const handleSaveRename = async (chatId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      await onRenameChat(chatId, trimmed);
    }
    setEditingChatId(null);
  };

  const handleCreateProjectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newProjectName.trim();
    if (!cleaned) return;
    triggerHaptic(hapticEnabled, 'light');
    await onCreateProject(cleaned);
    setNewProjectName('');
    setAddingProject(false);
  };

  const handleSaveProjectRename = async (projId: string) => {
    const cleaned = editingProjectName.trim();
    if (cleaned) {
      await onRenameProject(projId, cleaned);
    }
    setEditingProjectId(null);
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -55 || info.velocity.x < -250) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 lg:bg-white/95 lg:dark:bg-slate-900/95 border-r border-slate-200/80 dark:border-slate-800/80">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-2 min-w-0">
          <YuFAWordmark size="md" />
          <PlanEmblem
            plan={plan}
            size="sm"
            onTrigger={() => {
              onCloseMobile();
              onOpenPlanSpotlight?.();
            }}
          />
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup sidebar"
          className="yufa-tap lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* New Chat & Search */}
      <div className="p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(hapticEnabled, 'light');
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

      {/* Scrollable Proyek Folders + Chat List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-3 touch-pan-y overscroll-contain">
        {/* Proyek Folders Section */}
        <div className="space-y-1.5 border-b border-slate-200/70 dark:border-slate-800/70 pb-2.5">
          <div className="flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => setProjectsExpanded((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  projectsExpanded ? '' : '-rotate-90'
                }`}
              />
              <span>{t.projectsLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectsExpanded(true);
                setAddingProject((v) => !v);
              }}
              aria-label="Tambah folder proyek"
              title="Tambah folder proyek"
              className="yufa-tap min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {addingProject && (
            <form onSubmit={handleCreateProjectSubmit} className="flex items-center gap-1 px-1">
              <input
                type="text"
                maxLength={48}
                autoFocus
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder={t.newProjectPlaceholder}
                className="flex-1 min-w-0 min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-blue-500 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Simpan proyek"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-blue-600 text-white cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {projectsExpanded && (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(hapticEnabled, 'light');
                  setSelectedProjectFilter('all');
                }}
                className={`yufa-tap w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                  selectedProjectFilter === 'all'
                    ? 'bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="truncate">{t.allChatsLabel}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-75">
                  {chats.length}
                </span>
              </button>

              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(hapticEnabled, 'light');
                    setSelectedProjectFilter('ungrouped');
                  }}
                  className={`yufa-tap w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                    selectedProjectFilter === 'ungrouped'
                      ? 'bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="truncate">{t.ungroupedChatsLabel}</span>
                </button>
              )}

              {projects.map((proj) => {
                const count = chats.filter((c) => chatProjectMap[c.id] === proj.id).length;
                const isEditingProj = editingProjectId === proj.id;
                const isSelectedProj = selectedProjectFilter === proj.id;

                if (isEditingProj) {
                  return (
                    <div key={proj.id} className="flex items-center gap-1 px-1 py-0.5">
                      <input
                        type="text"
                        maxLength={48}
                        autoFocus
                        value={editingProjectName}
                        onChange={(e) => setEditingProjectName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveProjectRename(proj.id);
                          if (e.key === 'Escape') setEditingProjectId(null);
                        }}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-blue-500 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveProjectRename(proj.id)}
                        aria-label="Simpan nama proyek"
                        className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-blue-600 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={proj.id}
                    className={`group flex items-center gap-1 pr-1 rounded-lg ${
                      isSelectedProj
                        ? 'bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(hapticEnabled, 'light');
                        setSelectedProjectFilter(proj.id);
                      }}
                      className="yufa-tap flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-left text-xs cursor-pointer"
                    >
                      <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span className="truncate font-medium">{proj.name}</span>
                      <span className="ml-auto font-mono tabular-nums text-[10px] opacity-70">
                        {count}
                      </span>
                    </button>
                    <div className="flex items-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProjectId(proj.id);
                          setEditingProjectName(proj.name);
                        }}
                        aria-label="Ubah nama proyek"
                        className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedProjectFilter === proj.id) {
                            setSelectedProjectFilter('all');
                          }
                          void onDeleteProject(proj.id);
                        }}
                        aria-label="Hapus proyek"
                        className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chat Threads */}
        <div className="space-y-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
              {searchQuery.trim() ? t.searchEmpty : t.historyEmpty}
            </div>
          ) : (
            filtered.map((chat) => {
              const isActive = !isTemporaryMode && activeChatId === chat.id;
              const isEditing = editingChatId === chat.id;
              const isDeleting = confirmDeleteId === chat.id;
              const isAssigning = assigningChatId === chat.id;
              const assignedProjId = chatProjectMap[chat.id];
              const assignedProj = assignedProjId ? projectMapById.get(assignedProjId) : undefined;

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
                    <>
                      <div className="flex items-center gap-1 pr-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(hapticEnabled, 'light');
                            onSelectChat(chat.id);
                            onCloseMobile();
                          }}
                          className="yufa-tap flex-1 min-w-0 min-h-[42px] flex items-center gap-2.5 px-3 py-2 text-left text-xs sm:text-sm cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4 shrink-0 opacity-60" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{chat.title}</div>
                            {assignedProj && selectedProjectFilter === 'all' && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                Proyek · {assignedProj.name}
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity duration-150 shrink-0">
                          {projects.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssigningChatId((cur) => (cur === chat.id ? null : chat.id));
                                setEditingChatId(null);
                                setConfirmDeleteId(null);
                              }}
                              aria-label={t.moveToProjectLabel}
                              title={t.moveToProjectLabel}
                              className="yufa-tap min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingChatId(chat.id);
                              setEditingTitle(chat.title);
                              setConfirmDeleteId(null);
                              setAssigningChatId(null);
                            }}
                            aria-label="Ganti nama chat"
                            className="yufa-tap min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(chat.id);
                              setEditingChatId(null);
                              setAssigningChatId(null);
                            }}
                            aria-label="Hapus chat"
                            className="yufa-tap min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isAssigning && (
                        <div className="px-3 pb-2 pt-1 flex items-center gap-1.5">
                          <select
                            value={assignedProjId ?? ''}
                            onChange={(e) => {
                              const nextProj = e.target.value || null;
                              void onAssignChatProject(chat.id, nextProj);
                              setAssigningChatId(null);
                            }}
                            aria-label={t.moveToProjectLabel}
                            className="w-full min-h-[32px] px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                          >
                            <option value="">{t.ungroupedChatsLabel}</option>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer: Language Switcher + Admin + Settings/Profile */}
      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200/70 dark:border-slate-800/70 space-y-2.5">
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
                  onClick={() => {
                    triggerHaptic(hapticEnabled, 'light');
                    onChangeLanguage(opt.id);
                  }}
                  aria-pressed={active}
                  className={`yufa-tap min-h-[32px] px-1.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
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
              triggerHaptic(hapticEnabled, 'light');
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
            triggerHaptic(hapticEnabled, 'light');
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
      <aside className="hidden lg:block w-[272px] xl:w-[288px] shrink-0 h-full">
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
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="fixed inset-0 bg-slate-950/50"
              style={{ willChange: 'opacity' }}
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: -280, right: 0 }}
              dragElastic={0.02}
              dragMomentum={false}
              onDragEnd={handleDragEnd}
              style={{ willChange: 'transform' }}
              className="relative z-50 w-[280px] max-w-[85vw] h-full overflow-hidden shadow-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
