import { Check, ChevronDown, Lock, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AI_LEVELS, canAccessLevel } from '../lib/constants';
import { UI_COPY } from '../lib/i18n';
import type { AiLevelId, AiMode, AppLanguage, PlanType, UsageCounts } from '../types';
import { YuFAWordmark } from './YuFAWordmark';

interface ModeLevelSelectorProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  plan: PlanType;
  language: AppLanguage;
  selectedMode: AiMode;
  selectedLevel: AiLevelId;
  usageToday: UsageCounts;
  limits: Record<AiLevelId, number | null>;
  onSelectModeAndLevel: (mode: AiMode, level: AiLevelId) => void;
  onOpenUpgrade: () => void;
}

export function ModeLevelSelector({
  isOpen,
  onToggle,
  onClose,
  plan,
  language,
  selectedMode,
  selectedLevel,
  usageToday,
  limits,
  onSelectModeAndLevel,
  onOpenUpgrade,
}: ModeLevelSelectorProps) {
  const t = UI_COPY[language].modeSelector;
  const activeLevelText = t.levels[selectedLevel];
  const activeModeSuffix = selectedMode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0';
  const isGalaxyLocked = plan !== 'Ultra';
  const activeLimit = limits[selectedLevel];
  const activeUsed = usageToday[String(selectedLevel) as keyof UsageCounts] ?? 0;
  const activeRemaining = activeLimit === null ? null : Math.max(0, activeLimit - activeUsed);

  const handleChooseMode = (mode: AiMode) => {
    if (mode === 'galaxy') {
      if (isGalaxyLocked) {
        onClose();
        onOpenUpgrade();
        return;
      }
      onSelectModeAndLevel('galaxy', selectedLevel >= 4 ? selectedLevel : 4);
      return;
    }
    const nextLevel = selectedLevel <= 3 && canAccessLevel(plan, selectedLevel) ? selectedLevel : 1;
    onSelectModeAndLevel('earth', nextLevel);
  };

  const handleChooseLevel = (levelId: AiLevelId, mode: AiMode) => {
    if (!canAccessLevel(plan, levelId)) {
      onClose();
      onOpenUpgrade();
      return;
    }
    onSelectModeAndLevel(mode, levelId);
    onClose();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="yufa-press yufa-liquid-card min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 text-left cursor-pointer"
      >
        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap inline-flex items-center gap-1.5">
          <YuFAWordmark size="xs" />
          <span>{activeModeSuffix}</span>
        </span>
        <span className="hidden sm:inline text-slate-400 dark:text-slate-500" aria-hidden="true">
          ·
        </span>
        <span className="hidden sm:inline text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap">
          {activeLevelText.name}
        </span>
        {activeRemaining !== null && (
          <span className="hidden md:inline font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            ({activeRemaining}/{activeLimit})
          </span>
        )}
        <ChevronDown
          className={`w-4 h-4 text-slate-500 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="fixed inset-0 z-30 bg-slate-950/25 sm:bg-transparent"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, y: 5, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.985 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="yufa-liquid-glass fixed inset-x-3 top-16 sm:inset-x-auto sm:left-0 sm:top-12 z-40 sm:w-[680px] max-h-[82vh] overflow-y-auto rounded-2xl p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <span>{t.chooseTitle}</span>
                  <YuFAWordmark size="xs" />
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pemilih mode"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Two Mode Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Earth 1.0 Card */}
                <div
                  onClick={() => handleChooseMode('earth')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleChooseMode('earth');
                  }}
                  className={`yufa-press yufa-liquid-card rounded-2xl p-4 border text-left cursor-pointer space-y-2.5 ${
                    selectedMode === 'earth'
                      ? 'border-blue-600 ring-1 ring-blue-500/20'
                      : 'border-slate-200/80 dark:border-slate-800/80 hover:border-blue-300 dark:hover:border-blue-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      YuFA Earth 1.0
                    </h3>
                    {selectedMode === 'earth' && (
                      <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.earthSubtitle}
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {t.earthBullets.map((b) => (
                      <li key={b} className="flex items-start gap-1.5">
                        <span className="text-blue-600 dark:text-blue-400 mt-0.5">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Galaxy 1.2 Card */}
                <div
                  onClick={() => !isGalaxyLocked && handleChooseMode('galaxy')}
                  role={isGalaxyLocked ? undefined : 'button'}
                  tabIndex={isGalaxyLocked ? -1 : 0}
                  onKeyDown={(e) => {
                    if (!isGalaxyLocked && (e.key === 'Enter' || e.key === ' ')) {
                      handleChooseMode('galaxy');
                    }
                  }}
                  className={`yufa-press yufa-liquid-card rounded-2xl p-4 border text-left space-y-2.5 ${
                    isGalaxyLocked
                      ? 'border-slate-200/80 dark:border-slate-800/80 opacity-90'
                      : selectedMode === 'galaxy'
                      ? 'border-blue-600 ring-1 ring-blue-500/20 cursor-pointer'
                      : 'border-slate-200/80 dark:border-slate-800/80 hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      YuFA {t.galaxyTitleSuffix}
                    </h3>
                    {isGalaxyLocked ? (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : selectedMode === 'galaxy' ? (
                      <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    ) : null}
                  </div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.galaxySubtitle}
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {t.galaxyBullets.map((b) => (
                      <li key={b} className="flex items-start gap-1.5">
                        <span className="text-blue-600 dark:text-blue-400 mt-0.5">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>

                  {isGalaxyLocked && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                        onOpenUpgrade();
                      }}
                      className="yufa-press w-full min-h-[40px] mt-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                    >
                      {t.unlockUltra}
                    </button>
                  )}
                </div>
              </div>

              {/* 5 Level Selector */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.intelligenceLevel}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.activePlan} {plan}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {AI_LEVELS.map((lvl) => {
                    const unlocked = canAccessLevel(plan, lvl.id);
                    const isActive = selectedLevel === lvl.id;
                    const limit = limits[lvl.id];
                    const used = usageToday[String(lvl.id) as keyof UsageCounts] ?? 0;
                    const remaining = limit === null ? null : Math.max(0, limit - used);
                    const lvlCopy = t.levels[lvl.id];

                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => handleChooseLevel(lvl.id, lvl.mode)}
                        className={`yufa-press w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left cursor-pointer ${
                          !unlocked
                            ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-950/40 opacity-80 hover:opacity-100'
                            : isActive
                            ? 'border-blue-600 bg-blue-50/75 dark:bg-blue-950/45'
                            : 'border-slate-200/70 dark:border-slate-800/70 bg-white/60 dark:bg-slate-950/40 hover:bg-slate-50/80 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                            <span>
                              {lvl.id}. {lvlCopy.name}
                            </span>
                            <span className="text-slate-400 font-normal" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              {lvl.mode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {lvlCopy.summary}
                          </p>
                        </div>

                        <div className="shrink-0 flex items-center gap-2 text-xs">
                          {unlocked ? (
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {remaining === null ? 'Unlimited' : `${remaining}/${limit}`}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              <Lock className="w-3.5 h-3.5" />
                              <span>{t.unlockAt(lvl.minPlan)}</span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
