import { Check, ChevronDown, Lock, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { canAccessLevel } from '../lib/constants';
import { triggerHaptic } from '../lib/haptics';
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
  hapticEnabled?: boolean;
  powerBurstKey?: number;
  onPowerTrigger?: (kind: 'galaxy' | 'deep-search') => void;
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
  hapticEnabled = true,
  powerBurstKey = 0,
  onPowerTrigger,
  onSelectModeAndLevel,
  onOpenUpgrade,
}: ModeLevelSelectorProps) {
  const [galaxyTapKey, setGalaxyTapKey] = useState(0);
  const closeDelayRef = useRef<number | null>(null);

  const t = UI_COPY[language].modeSelector;
  const activeLevelText = t.levels[selectedLevel];
  const activeModeSuffix = selectedMode === 'galaxy' ? 'Galaxy 1.2' : 'Earth 1.0';
  const isGalaxyLocked = plan !== 'Ultra';
  const activeLimit = limits[selectedLevel];
  const activeUsed = usageToday[String(selectedLevel) as keyof UsageCounts] ?? 0;
  const activeRemaining = activeLimit === null ? null : Math.max(0, activeLimit - activeUsed);

  useEffect(() => {
    return () => {
      if (closeDelayRef.current !== null) {
        window.clearTimeout(closeDelayRef.current);
      }
    };
  }, []);

  const handleChooseMode = (mode: AiMode) => {
    if (closeDelayRef.current !== null) {
      window.clearTimeout(closeDelayRef.current);
      closeDelayRef.current = null;
    }
    if (mode === 'galaxy') {
      if (isGalaxyLocked) {
        triggerHaptic(hapticEnabled, 'light');
        onClose();
        onOpenUpgrade();
        return;
      }
      triggerHaptic(hapticEnabled, 'medium');
      setGalaxyTapKey((k) => k + 1);
      onPowerTrigger?.('galaxy');
      onSelectModeAndLevel('galaxy', selectedLevel >= 4 ? selectedLevel : 4);
      closeDelayRef.current = window.setTimeout(() => {
        closeDelayRef.current = null;
        onClose();
      }, 175);
      return;
    }
    triggerHaptic(hapticEnabled, 'light');
    const nextLevel = selectedLevel <= 3 && canAccessLevel(plan, selectedLevel) ? selectedLevel : 1;
    onSelectModeAndLevel('earth', nextLevel);
    onClose();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          triggerHaptic(hapticEnabled, 'light');
          onToggle();
        }}
        aria-expanded={isOpen}
        className={`relative overflow-hidden yufa-press yufa-liquid-card min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-left cursor-pointer ${
          selectedMode === 'galaxy'
            ? 'border-indigo-400/75 dark:border-sky-400/50'
            : 'border-slate-200/80 dark:border-slate-700/80'
        }`}
      >
        {powerBurstKey > 0 && selectedMode === 'galaxy' && (
          <span
            key={`mode-halo-${powerBurstKey}`}
            aria-hidden="true"
            className="absolute inset-0 rounded-xl yufa-power-halo"
          />
        )}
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
              transition={{ duration: 0.13 }}
              className="fixed inset-0 z-30 bg-slate-950/30 sm:bg-transparent"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              style={{ willChange: 'transform, opacity' }}
              className="yufa-liquid-glass fixed inset-x-3 top-[max(4rem,calc(env(safe-area-inset-top)+3.75rem))] sm:inset-x-auto sm:left-0 sm:top-12 z-40 sm:w-[620px] max-h-[min(80dvh,calc(100dvh-5.5rem))] overflow-y-auto overscroll-contain rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <span>{t.chooseTitle}</span>
                    <YuFAWordmark size="xs" />
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.activePlan} {plan}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pemilih model"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Two Model Cards (Levels moved next to Send button in composer) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Earth 1.0 Card */}
                <div
                  onClick={() => handleChooseMode('earth')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleChooseMode('earth');
                  }}
                  className={`yufa-tap yufa-liquid-card rounded-2xl p-4 border text-left cursor-pointer space-y-2.5 ${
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
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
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
                  className={`relative overflow-hidden yufa-tap yufa-liquid-card rounded-2xl p-4 border text-left space-y-2.5 ${
                    isGalaxyLocked
                      ? 'border-slate-200/80 dark:border-slate-800/80 opacity-90'
                      : selectedMode === 'galaxy'
                      ? 'border-indigo-500 dark:border-sky-400/75 ring-1 ring-indigo-500/25 cursor-pointer'
                      : 'border-slate-200/80 dark:border-slate-800/80 hover:border-indigo-400/70 dark:hover:border-sky-400/60 cursor-pointer'
                  }`}
                >
                  {!isGalaxyLocked && selectedMode === 'galaxy' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-400 to-transparent opacity-90"
                    />
                  )}
                  {galaxyTapKey > 0 && (
                    <span
                      key={`galaxy-card-flash-${galaxyTapKey}`}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl yufa-power-tap-flash"
                    />
                  )}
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
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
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
                        triggerHaptic(hapticEnabled, 'light');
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
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
