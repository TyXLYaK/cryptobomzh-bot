import React, { Suspense, useEffect, useState } from 'react';
import { getPremiumAvatar } from '../core/donate';
import type { AvatarRarity } from '../types/game';
import { lazyRetry } from '../utils/lazyRetry';

const StarterAvatarArt = lazyRetry(() =>
  import('./StarterAvatarArt').then((m) => ({ default: m.StarterAvatarArt }))
);
const PremiumAvatarArt = lazyRetry(() =>
  import('./PremiumAvatarArt').then((m) => ({ default: m.PremiumAvatarArt }))
);

const STARTER_AVATAR_KEYS = new Set([
  '🥷',
  '🐸',
  '🦊',
  '🤖',
  '👑',
  '🤡',
  '🐋',
  '👻',
  '🦥',
  '😎',
]);

interface AvatarDisplayProps {
  avatar: string;
  sizeClass?: string;
  emojiClassName?: string;
  alt?: string;
  roundedClass?: string;
}

const PORTRAIT_RARITY_RIM: Record<AvatarRarity, string> = {
  rare: 'ring-1 ring-inset ring-sky-300/60 shadow-[inset_0_0_12px_rgba(56,189,248,0.28)]',
  epic: 'ring-1 ring-inset ring-fuchsia-300/65 shadow-[inset_0_0_14px_rgba(217,70,239,0.32)]',
  legend: 'ring-[1.5px] ring-inset ring-amber-300/80 shadow-[inset_0_0_16px_rgba(251,191,36,0.38)]',
  mythic: 'ring-[1.5px] ring-inset ring-rose-300/90 shadow-[inset_0_0_18px_rgba(251,113,133,0.45)]',
};

/**
 * Renders either a clean vector starter portrait, a luxury vector Stars collector portrait,
 * or a painterly WebP collector portrait with rarity rim sheen.
 * Vector portrait catalogs are lazy-loaded so initial App boot stays lean.
 */
export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  avatar,
  sizeClass = 'w-full h-full',
  emojiClassName = 'text-xl',
  alt,
  roundedClass = 'rounded-[inherit]',
}) => {
  const premium = getPremiumAvatar(avatar);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatar]);

  const emojiFallback = (
    <span
      className={`${sizeClass} inline-flex items-center justify-center leading-none select-none ${emojiClassName}`}
      aria-hidden={!alt}
    >
      {avatar}
    </span>
  );

  if (!premium) {
    if (STARTER_AVATAR_KEYS.has(avatar)) {
      return (
        <span
          className={`${sizeClass} ${roundedClass} relative block overflow-hidden select-none`}
          aria-hidden={!alt}
          title={alt}
        >
          <Suspense fallback={emojiFallback}>
            <StarterAvatarArt avatar={avatar} className="w-full h-full block" />
          </Suspense>
        </span>
      );
    }
    return emojiFallback;
  }

  if (premium.imageUrl && !imgFailed) {
    return (
      <span
        className={`${sizeClass} ${roundedClass} ${premium.bgClass} relative block overflow-hidden select-none`}
        title={alt || premium.ruTitle}
      >
        <img
          src={premium.imageUrl}
          alt={alt || premium.ruTitle}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-center block"
        />
        {/* Subtle rarity prestige inner bevel + specular highlight so paid portraits pop */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-[inherit] ${PORTRAIT_RARITY_RIM[premium.rarity]}`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.22)_0%,transparent_34%,transparent_72%,rgba(251,191,36,0.14)_100%)]"
        />
      </span>
    );
  }

  // Luxury multi-layered vector portrait for collector donate avatars (and resilient fallback)
  return (
    <span
      className={`${sizeClass} ${roundedClass} ${premium.bgClass} relative block overflow-hidden select-none`}
      title={alt || premium.ruTitle}
    >
      <Suspense fallback={<span className="w-full h-full block" />}>
        <PremiumAvatarArt
          avatarId={premium.id}
          rarity={premium.rarity}
          className="w-full h-full block"
        />
      </Suspense>
    </span>
  );
};
