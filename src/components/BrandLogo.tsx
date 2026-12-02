import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';

  const radius = size === 'lg' ? 'rounded-2xl' : 'rounded-xl';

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
    <div className={`${dims} ${radius} ${className} overflow-hidden bg-[#030712] shrink-0`}>
      <img
        src="/logo.png"
        alt="YuFA"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-full h-full object-cover scale-[1.15]"
      />
    </div>
  );
}
