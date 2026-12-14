import React, { useEffect, useState } from 'react';
import { getPremiumAvatar } from '../core/donate';

interface AvatarDisplayProps {
  avatar: string;
  sizeClass?: string;
  emojiClassName?: string;
  alt?: string;
  roundedClass?: string;
}

/**
 * Renders either a standard emoji avatar or a premium Telegram Stars avatar
 * (illustrated collector portrait with resilient fallback, or styled collector emblem).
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

  if (!premium) {
    return (
      <span
        className={`${sizeClass} inline-flex items-center justify-center leading-none select-none ${emojiClassName}`}
        aria-hidden={!alt}
      >
        {avatar}
      </span>
    );
  }

  if (premium.imageUrl && !imgFailed) {
    return (
      <span
        className={`${sizeClass} ${roundedClass} ${premium.bgClass} relative block overflow-hidden`}
      >
        <img
          src={premium.imageUrl}
          alt={alt || premium.ruTitle}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-center block"
        />
      </span>
    );
  }

  // Stylized collector emblem (or automatic fallback if portrait fails to load)
  return (
    <span
      className={`${sizeClass} ${roundedClass} ${premium.bgClass} relative inline-flex items-center justify-center overflow-hidden select-none`}
      title={alt || premium.ruTitle}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_22%,rgba(255,255,255,0.22),transparent_58%)]"
      />
      <span className={`relative z-10 leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] ${emojiClassName}`}>
        {premium.emoji}
      </span>
    </span>
  );
};
