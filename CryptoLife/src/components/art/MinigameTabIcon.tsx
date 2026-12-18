import React from 'react';
import type { MinigameId } from '../../types/game';

export const MinigameTabIcon: React.FC<{ game: MinigameId; className?: string }> = ({
  game,
  className = 'w-5 h-5 shrink-0',
}) => {
  switch (game) {
    case 'mafia':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Noir fedora + crimson mask */}
          <path d="M5 14h22" stroke="#f43f5e" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9 14l2-7h10l2 7" fill="#1e1b4b" stroke="#fda4af" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M7 17c4 2 14 2 18 0l-1 5c-4 3-12 3-16 0l-1-5Z" fill="#e11d48" stroke="#090d16" strokeWidth="1.4" />
          <circle cx="12.5" cy="20" r="1.7" fill="#fff" />
          <circle cx="19.5" cy="20" r="1.7" fill="#fff" />
        </svg>
      );
    case 'battleship':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Tactical naval sonar crosshair */}
          <circle cx="16" cy="16" r="11" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
          <circle cx="16" cy="16" r="5.5" stroke="#7dd3fc" strokeWidth="1.4" strokeDasharray="2 2" />
          <path d="M16 3v5M16 24v5M3 16h5M24 16h5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 16l6-6" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="16" r="2" fill="#34d399" />
        </svg>
      );
    case 'race':
    default:
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Checkered Grand Prix racing flag + emerald speed arc */}
          <path d="M8 26V7" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9 8h16l-3 5 3 5H9V8Z" fill="#10b981" stroke="#fde047" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="11" y="9.5" width="3.5" height="3.5" fill="#090d16" />
          <rect x="18" y="9.5" width="3.5" height="3.5" fill="#090d16" />
          <rect x="14.5" y="13" width="3.5" height="3.5" fill="#090d16" />
        </svg>
      );
  }
};
