import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const YUFA_LOGO_SRC =
  '/assets/aistudio/file_00000000c3c48211a44099fbe1a5ecea_8bcbbebf.png';

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'sm'
      ? 'h-8 w-8'
      : size === 'lg'
      ? 'h-14 w-14'
      : size === 'xl'
      ? 'h-20 w-20'
      : 'h-10 w-10';

  const radius =
    size === 'xl' ? 'rounded-[22px]' : size === 'lg' ? 'rounded-2xl' : 'rounded-xl';

  if (imgError) {
    return (
      <div
        className={`${dims} ${radius} ${className} bg-blue-600 text-white font-display font-bold flex items-center justify-center shrink-0 select-none`}
        aria-label="YuFA"
      >
        Y
      </div>
    );
  }

  return (
    <div
      className={`${dims} ${radius} ${className} overflow-hidden bg-black shrink-0 shadow-[0_10px_28px_-10px_rgba(37,99,235,0.45)]`}
    >
      <img
        src={YUFA_LOGO_SRC}
        alt="YuFA"
        loading="eager"
        decoding="sync"
        draggable={false}
        onError={() => setImgError(true)}
        className="w-full h-full object-cover scale-[1.18] select-none"
      />
    </div>
  );
}
