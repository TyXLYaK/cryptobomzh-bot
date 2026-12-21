import React from 'react';
import { Star, X } from 'lucide-react';
import { getStoreDisplayName } from '../utils/storeReview';

interface StoreReviewModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  onRate: () => void;
  onLater: () => void;
  onNever: () => void;
}

export const StoreReviewModal: React.FC<StoreReviewModalProps> = ({
  open,
  lang,
  onRate,
  onLater,
  onNever,
}) => {
  if (!open) return null;
  const en = lang === 'en';
  const storeName = getStoreDisplayName(lang);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onLater()}
      className="fixed inset-0 z-[125] bg-black/70 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-amber-400/35 shadow-2xl overflow-hidden">
        <div className="px-5 pt-5 pb-4 text-center space-y-3.5 relative">
          <button
            type="button"
            onClick={onLater}
            aria-label={en ? 'Close' : 'Закрыть'}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-amber-500/10 border border-amber-400/25">
            {[0, 1, 2, 3, 4].map((idx) => (
              <Star
                key={idx}
                className="w-5 h-5 text-amber-400 fill-amber-400"
              />
            ))}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-base font-extrabold text-white tracking-tight">
              {en ? 'Enjoying CryptoHobo?' : 'Нравится CryptoHobo?'}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {en
                ? `A quick rating on ${storeName} really helps our indie project grow and bring new updates faster.`
                : `Короткая оценка в ${storeName} очень поможет нашему инди-проекту расти и быстрее выпускать обновления.`}
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={onRate}
              className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            >
              <Star className="w-4 h-4 fill-slate-950" />
              <span>{en ? `Rate on ${storeName}` : `Оценить в ${storeName}`}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onLater}
                className="min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-bold transition"
              >
                {en ? 'Maybe later' : 'Позже'}
              </button>
              <button
                type="button"
                onClick={onNever}
                className="min-h-[38px] rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 text-xs font-semibold transition"
              >
                {en ? "Don't ask again" : 'Не напоминать'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
