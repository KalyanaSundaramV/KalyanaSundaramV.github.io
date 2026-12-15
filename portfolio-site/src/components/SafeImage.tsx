import { useState } from 'react';

interface SafeImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  fallbackSubtitle?: string;
  className?: string;
}

export function SafeImage({
  src,
  alt,
  fallbackTitle,
  fallbackSubtitle,
  className = '',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col justify-end bg-[#E2E8F0] p-6 text-[#0F172A] ${className}`}
      >
        <p className="font-display text-lg font-semibold tracking-tight">{fallbackTitle}</p>
        {fallbackSubtitle ? (
          <p className="mt-1 text-xs text-[#475569]">{fallbackSubtitle}</p>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
