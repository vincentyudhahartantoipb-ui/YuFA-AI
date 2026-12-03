import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import type { PlanType } from '../types';

export const PLAN_EMBLEM_ASSETS: Record<
  PlanType,
  { src: string; label: string; ringColor: string }
> = {
  Basic: {
    src: '/assets/aistudio/Picsart_26-12-03_00-34-02-658_ef1aa262.png',
    label: 'Paket Basic',
    ringColor: 'border-slate-400/65 dark:border-slate-300/55',
  },
  Max: {
    src: '/assets/aistudio/Picsart_26-12-03_00-34-37-807_7384b3b1.png',
    label: 'Paket Max',
    ringColor: 'border-sky-400/75 dark:border-sky-300/65',
  },
  Ultra: {
    src: '/assets/aistudio/Picsart_26-12-03_00-35-13-711_b57b61d5.png',
    label: 'Paket Ultra',
    ringColor: 'border-indigo-400/75 dark:border-indigo-300/70',
  },
};

interface PlanEmblemProps {
  plan: PlanType;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onTrigger?: () => void;
  interactive?: boolean;
}

export function PlanEmblem({
  plan,
  size = 'sm',
  className = '',
  onTrigger,
  interactive = true,
}: PlanEmblemProps) {
  const [pulseKey, setPulseKey] = useState(0);
  const shouldReduceMotion = useReducedMotion();
  const asset = PLAN_EMBLEM_ASSETS[plan];

  const sizeClass =
    size === 'lg'
      ? 'h-16 w-16'
      : size === 'md'
      ? 'h-12 w-12'
      : 'h-9 w-9';

  const handleClick = () => {
    setPulseKey((prev) => prev + 1);
    onTrigger?.();
  };

  const getEmblemMotion = () => {
    if (pulseKey === 0) return undefined;
    if (shouldReduceMotion) {
      return {
        opacity: [1, 0.72, 1],
        transition: { duration: 0.24 },
      };
    }
    if (plan === 'Basic') {
      return {
        scale: [1, 1.15, 1],
        rotate: [0, 90, 0],
        transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const },
      };
    }
    if (plan === 'Max') {
      return {
        scale: [1, 1.18, 1],
        rotate: [0, 180],
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const },
      };
    }
    return {
      y: [0, -4, 0],
      scale: [1, 1.16, 1],
      rotate: [0, -6, 5, 0],
      transition: { duration: 0.44, ease: [0.22, 1, 0.36, 1] as const },
    };
  };

  const innerContent = (
    <>
      {/* Lightweight compositor-only ring pulse on tap */}
      {pulseKey > 0 && !shouldReduceMotion && (
        <motion.span
          key={`ring-${plan}-${pulseKey}`}
          initial={{ scale: 0.65, opacity: 0.8 }}
          animate={{
            scale: plan === 'Ultra' ? 1.42 : 1.32,
            opacity: 0,
          }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          className={`pointer-events-none absolute inset-0 rounded-full border-2 ${asset.ringColor}`}
        />
      )}

      <motion.div
        key={`emblem-${plan}-${pulseKey}`}
        animate={getEmblemMotion()}
        className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-xl will-change-transform"
      >
        <img
          src={asset.src}
          alt={asset.label}
          draggable={false}
          className="w-full h-full object-contain brightness-[0.34] contrast-[1.35] dark:brightness-110 dark:contrast-110"
        />

        {pulseKey > 0 && !shouldReduceMotion && (
          <motion.span
            key={`sheen-${plan}-${pulseKey}`}
            initial={{ x: '-120%', opacity: 0 }}
            animate={{ x: '120%', opacity: [0, 0.7, 0] }}
            transition={{ duration: 0.36, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/70 to-transparent"
          />
        )}
      </motion.div>
    </>
  );

  if (!interactive) {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center shrink-0 rounded-xl select-none ${sizeClass} ${className}`}
      >
        {innerContent}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`${asset.label}`}
      title={asset.label}
      className={`relative inline-flex items-center justify-center shrink-0 rounded-xl select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-transform duration-150 hover:scale-105 active:scale-95 ${sizeClass} ${className}`}
    >
      {innerContent}
    </button>
  );
}
