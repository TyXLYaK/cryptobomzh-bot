import React, { useId } from 'react';
import type { SideJobId } from '../../types/game';

export const SideJobArt: React.FC<{ jobId: SideJobId; className?: string }> = ({
  jobId,
  className = 'w-9 h-9',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (jobId) {
    case 'dogwalk':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-dog`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          {/* Ears */}
          <path d="M16 26l4-13 10 9M48 26l-4-13-10 9" fill="#d97706" stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          {/* Shiba head */}
          <ellipse cx="32" cy="35" rx="18" ry="15" fill={`url(#${uid}-dog)`} stroke="#090d16" strokeWidth="2" />
          {/* Cream cheeks */}
          <ellipse cx="32" cy="40" rx="13" ry="8" fill="#fef3c7" />
          {/* Eyes & nose */}
          <circle cx="25" cy="32" r="2.4" fill="#0f172a" />
          <circle cx="39" cy="32" r="2.4" fill="#0f172a" />
          <ellipse cx="32" cy="38" rx="3.2" ry="2.2" fill="#0f172a" />
          {/* Red collar + tag */}
          <path d="M20 48c4 3 20 3 24 0" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" />
          <circle cx="32" cy="52" r="3" fill="#fde047" stroke="#090d16" strokeWidth="1.2" />
        </svg>
      );

    case 'courier':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Speed lines */}
          <path d="M6 25h10M8 33h8" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          {/* Delivery thermal box */}
          <rect x="18" y="13" width="28" height="28" rx="5" fill="#0284c7" stroke="#7dd3fc" strokeWidth="2" />
          <path d="M18 22h28" stroke="#38bdf8" strokeWidth="2.5" />
          {/* Lightning delivery mark */}
          <path d="M34 25l-6 8h5l-1 6 6-8h-5l1-6Z" fill="#fde047" />
          {/* Wheels */}
          <circle cx="22" cy="49" r="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
          <circle cx="44" cy="49" r="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
        </svg>
      );

    case 'barista':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Espresso portafilter pouring */}
          <rect x="24" y="10" width="16" height="8" rx="2.5" fill="#cbd5e1" stroke="#090d16" strokeWidth="1.8" />
          <line x1="40" y1="14" x2="54" y2="14" stroke="#f59e0b" strokeWidth="4.5" strokeLinecap="round" />
          {/* Golden stream */}
          <path d="M32 18v12" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
          {/* Cup */}
          <path d="M18 30h28l-3 18a5 5 0 0 1-5 4H26a5 5 0 0 1-5-4l-3-18Z" fill="#f97316" stroke="#090d16" strokeWidth="2" />
          <path d="M45 34h4a4.5 4.5 0 0 1 0 9h-4.5" stroke="#fb923c" strokeWidth="3.2" strokeLinecap="round" />
          <ellipse cx="32" cy="30" rx="14" ry="3.5" fill="#78350f" stroke="#fde68a" strokeWidth="1.5" />
        </svg>
      );

    case 'promo':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Megaphone */}
          <path d="M14 27h10l20-12v32L24 35H14a4 4 0 0 1-4-4v0a4 4 0 0 1 4-4Z" fill="#c026d3" stroke="#f0abfc" strokeWidth="2" strokeLinejoin="round" />
          <path d="M19 35l4 13h6l-3-13" fill="#4c1d95" stroke="#c084fc" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Sound waves */}
          <path d="M49 23c3 3 3 13 0 16M54 18c5 5 5 21 0 26" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );

    case 'loader':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Heavy reinforced cargo crate */}
          <rect x="12" y="14" width="40" height="36" rx="4" fill="#312e81" stroke="#818cf8" strokeWidth="2.2" />
          <path d="M12 24h40M12 40h40" stroke="#6366f1" strokeWidth="2" />
          <path d="M22 24v16M42 24v16" stroke="#818cf8" strokeWidth="2" />
          {/* Caution tape */}
          <rect x="24" y="28" width="16" height="8" rx="1.5" fill="#f59e0b" />
          <path d="M27 36l3-8M33 36l3-8" stroke="#090d16" strokeWidth="2" />
        </svg>
      );

    case 'qa_test':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Terminal laptop + bug check */}
          <rect x="10" y="13" width="44" height="30" rx="4" fill="#0f172a" stroke="#34d399" strokeWidth="2" />
          <path d="M6 47h52" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
          {/* Code lines */}
          <path d="M17 22h12M17 28h18M17 34h10" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          {/* Verified green check badge */}
          <circle cx="43" cy="31" r="8" fill="#10b981" stroke="#090d16" strokeWidth="1.8" />
          <path d="M39 31l3 3 5-6" stroke="#090d16" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
};
