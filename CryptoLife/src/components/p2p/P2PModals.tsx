import React from 'react';
import { MessageSquare, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import type { RemoteP2PDeal, RemoteP2PReviewsResponse } from '../../utils/api/p2pApi';
import { formatCoinQty, formatUsd } from '../../utils/gameEngine';
import { AvatarDisplay } from '../AvatarDisplay';

const QUICK_REVIEW_TAGS = {
  ru: ['Быстро ⚡', 'Чётко 🤝', 'Вежливый 👌', 'Долго отвечал 🐢'],
  en: ['Fast ⚡', 'Smooth 🤝', 'Polite 👌', 'Slow reply 🐢'],
} as const;

interface P2PModalsProps {
  en: boolean;
  reviewDeal: RemoteP2PDeal | null;
  reviewSentiment: 'like' | 'dislike';
  reviewComment: string;
  busyAction: string | null;
  reviewsModal: { loading: boolean; data: RemoteP2PReviewsResponse | null } | null;
  onDismissReviewDeal: (dealId: number) => void;
  onSetReviewSentiment: (sentiment: 'like' | 'dislike') => void;
  onSetReviewComment: React.Dispatch<React.SetStateAction<string>>;
  onSubmitReview: () => void;
  onCloseReviewsModal: () => void;
}

export const P2PModals: React.FC<P2PModalsProps> = ({
  en,
  reviewDeal,
  reviewSentiment,
  reviewComment,
  busyAction,
  reviewsModal,
  onDismissReviewDeal,
  onSetReviewSentiment,
  onSetReviewComment,
  onSubmitReview,
  onCloseReviewsModal,
}) => {
  return (
    <>
      {reviewDeal && (
        <div className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1220] border border-sky-400/45 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-black text-white flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <span>{en ? 'Leave Counterparty Review' : 'Отзыв о контрагенте'}</span>
              </div>
              <button
                type="button"
                onClick={() => onDismissReviewDeal(reviewDeal.id)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-xs">
              <div className="font-bold text-white flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 inline-flex items-center justify-center shrink-0">
                  <AvatarDisplay
                    avatar={reviewDeal.counterpartyAvatar}
                    emojiClassName="text-sm"
                    alt={reviewDeal.counterpartyNick}
                  />
                </span>
                <span className="truncate">{reviewDeal.counterpartyNick}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {en ? `Deal #${reviewDeal.id}` : `Сделка #${reviewDeal.id}`} |{' '}
                {formatCoinQty(reviewDeal.qty, reviewDeal.coinId)} {reviewDeal.coinId} (
                {formatUsd(reviewDeal.usdTotal)})
              </div>
            </div>

            <div className="rounded-xl bg-sky-500/10 border border-sky-400/25 px-2.5 py-1.5 text-[11px] text-sky-200">
              {en
                ? 'Saved on player profile for others to read. Does NOT affect rating, limits, or buffs.'
                : 'Сохраняется в профиле игрока для чтения. Не влияет на рейтинг, лимиты и бафы.'}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSetReviewSentiment('like')}
                className={`py-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition ${
                  reviewSentiment === 'like'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800 text-slate-400'
                }`}
              >
                <ThumbsUp className="w-4 h-4" />
                <span>{en ? 'Like' : 'Лайк'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSetReviewSentiment('dislike')}
                className={`py-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition ${
                  reviewSentiment === 'dislike'
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#070a12] border-slate-800 text-slate-400'
                }`}
              >
                <ThumbsDown className="w-4 h-4" />
                <span>{en ? 'Dislike' : 'Дизлайк'}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(en ? QUICK_REVIEW_TAGS.en : QUICK_REVIEW_TAGS.ru).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    onSetReviewComment((prev) => {
                      const next = prev ? `${prev} | ${tag}` : tag;
                      return next.slice(0, 120);
                    })
                  }
                  className="px-2 py-1 rounded-lg bg-[#070a12] border border-slate-800 hover:border-sky-400/50 text-[10px] font-bold text-slate-300"
                >
                  {tag}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={reviewComment}
              onChange={(e) => onSetReviewComment(e.target.value)}
              maxLength={120}
              placeholder={
                en ? 'Short note (optional, up to 120 chars)...' : 'Короткий комментарий (до 120 симв.)...'
              }
              className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />

            <button
              type="button"
              disabled={busyAction === `review_${reviewDeal.id}`}
              onClick={onSubmitReview}
              className="w-full py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 font-black text-xs"
            >
              {en ? 'Save Review' : 'Сохранить отзыв'}
            </button>
          </div>
        </div>
      )}

      {reviewsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1220] border border-slate-700 p-4 space-y-3 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="text-sm font-black text-white flex items-center gap-2 truncate">
                <span className="w-7 h-7 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 inline-flex items-center justify-center shrink-0">
                  <AvatarDisplay
                    avatar={reviewsModal.data?.avatar || '🥷'}
                    emojiClassName="text-base"
                    alt={reviewsModal.data?.nick}
                  />
                </span>
                <span className="truncate">
                  {reviewsModal.data?.nick || (en ? 'Player Reviews' : 'Отзывы игрока')}
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseReviewsModal}
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewsModal.loading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                {en ? 'Loading reviews...' : 'Загружаем отзывы...'}
              </div>
            ) : !reviewsModal.data ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {en ? 'Failed to load reviews' : 'Не удалось загрузить отзывы'}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2 text-xs shrink-0">
                  <div className="flex items-center gap-3 font-bold">
                    <span className="text-emerald-300">👍 {reviewsModal.data.likesCount}</span>
                    <span className="text-rose-300">👎 {reviewsModal.data.dislikesCount}</span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {en ? 'Informational only' : 'Не влияет на рейтинг'}
                  </span>
                </div>

                <div className="overflow-y-auto space-y-1.5 pr-0.5">
                  {reviewsModal.data.reviews.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      {en ? 'No written reviews yet' : 'Письменных отзывов пока нет'}
                    </div>
                  ) : (
                    reviewsModal.data.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="font-bold text-slate-200 truncate flex items-center gap-1.5 min-w-0">
                            <span className="w-5 h-5 rounded-md overflow-hidden bg-slate-900 inline-flex items-center justify-center shrink-0">
                              <AvatarDisplay
                                avatar={rev.reviewerAvatar}
                                emojiClassName="text-xs"
                                alt={rev.reviewerNick}
                              />
                            </span>
                            <span className="truncate">{rev.reviewerNick}</span>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${
                              rev.sentiment === 'like'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {rev.sentiment === 'like' ? '👍' : '👎'}
                          </span>
                        </div>
                        {rev.comment && (
                          <div className="text-xs text-slate-300 break-words">{rev.comment}</div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
