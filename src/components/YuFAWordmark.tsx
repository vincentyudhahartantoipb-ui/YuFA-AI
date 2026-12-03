interface YuFAWordmarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'on-dark';
  className?: string;
}

export const YUFA_WORDMARK_SRC = '/assets/aistudio/Picsart_26-12-03_01-14-19-219_0be3d393.png';

/**
 * Renders the official geometric YuFA wordmark image tightly cropped to its letter bounds
 * (source 4095x2302, letter bounding box 3437x671 at x=278, y=947).
 */
export function YuFAWordmark({
  size = 'sm',
  variant = 'default',
  className = '',
}: YuFAWordmarkProps) {
  const sizeClass =
    size === 'xl'
      ? 'h-8 sm:h-9'
      : size === 'lg'
      ? 'h-6'
      : size === 'md'
      ? 'h-4.5'
      : size === 'sm'
      ? 'h-[1em] -translate-y-[0.04em]'
      : 'h-[0.86em] -translate-y-[0.06em]';

  const filterClass =
    variant === 'on-dark'
      ? 'brightness-0 invert'
      : 'brightness-[0.14] contrast-[1.5] dark:brightness-110 dark:contrast-110 dark:drop-shadow-[0_0_6px_rgba(226,232,240,0.16)]';

  return (
    <span
      role="img"
      aria-label="YuFA"
      className={`relative inline-block aspect-[3437/671] overflow-hidden align-middle select-none shrink-0 ${sizeClass} ${className}`}
    >
      <img
        src={YUFA_WORDMARK_SRC}
        alt="YuFA"
        draggable={false}
        style={{
          width: '119.14%',
          height: '343.07%',
          left: '-8.09%',
          top: '-141.13%',
        }}
        className={`absolute max-w-none max-h-none pointer-events-none ${filterClass}`}
      />
    </span>
  );
}
