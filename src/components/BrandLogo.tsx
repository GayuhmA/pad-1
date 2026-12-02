'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useActiveLogo } from '@/hooks/use-active-logo';

interface BrandLogoProps {
  width: number;
  height: number;
  className?: string;
  alt?: string;
  priority?: boolean;
}

export function BrandLogo({
  width,
  height,
  className,
  alt,
  priority = false,
}: BrandLogoProps) {
  const { logoUrl, logoAlt, isLoading } = useActiveLogo();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const src = logoUrl && logoUrl !== failedUrl ? logoUrl : null;

  if (!src) {
    if (isLoading) {
      return (
        <span
          aria-hidden="true"
          style={{ width, height }}
          className={`inline-block rounded-xl bg-neutral-100 animate-pulse ${className ?? ''}`}
        />
      );
    }
    return (
      <span className="inline-flex items-center justify-center rounded-xl bg-primary-600 px-3.5 py-2 text-sm font-bold tracking-wider text-white">
        PAD
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt={alt ?? logoAlt}
      width={width}
      height={height}
      unoptimized
      priority={priority}
      className={className}
      onError={() => {
        setFailedUrl(src);
      }}
    />
  );
}
