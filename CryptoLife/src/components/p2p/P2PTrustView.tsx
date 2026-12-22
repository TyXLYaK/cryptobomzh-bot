import React from 'react';
import { Award, Clock, ShieldCheck } from 'lucide-react';
import {
  getP2PTrustProfile,
  P2P_TRUST_TIERS,
  type P2PTrustSummary,
} from '../../core/p2pTrust';
import type { RemoteP2PDeal } from '../../utils/api/p2pApi';
import { formatCoinQty, formatUsd } from '../../utils/gameEngine';
import { InfoNotePopover } from '../InfoNotePopover';
import { AvatarDisplay } from '../AvatarDisplay';

export interface P2PTrustViewProps {
  en: boolean;
  myUserId?: number;
  currentTrust: P2PTrustSummary;
  myProfile: ReturnType<typeof getP2PTrustProfile>;
  finishedDeals: RemoteP2PDeal[];
  onOpenReviews: (userId: number) => void;
  onOpenReviewDeal: (deal: RemoteP2PDeal) => void;
}

export const P2PTrustView: React.FC<P2PTrustViewProps> = ({
  en,
  myUserId,
  currentTrust,
  myProfile,
  finishedDeals,
  onOpenReviews,
  onOpenReviewDeal,
}) => {
  return (
    <div className="space-y-3">
      {/* Visual Formula Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-sky-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
            </span>
            <span>{en ? 'Trust Formula' : 'Формула рейтинга'}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {myUserId && (
              <button
                type="button"
                onClick={() => onOpenReviews(myUserId)}
                className="px-2 py-0.5 rounded-lg bg-[#070a12] border border-slate-800 text-[10px] font-bold text-slate-200 hover:border-sky-400/50 transition"
              >
                👍 {currentTrust.likesCount ?? 0} / 👎 {currentTrust.dislikesCount ?? 0}
              </button>
            )}
            <InfoNotePopover
              title={en ? 'How Trust Is Calculated' : 'Как считается рейтинг доверия'}
              body={
                en
                  ? '65% comes from completed deal share, 35% from fast response speed (≤5m gives 100%), and each scam/lost dispute deducts 15%. Calibration takes 5 rated deals.'
                  : '65% — доля успешно закрытых сделок, 35% — скорость отклика (≤5 мин даёт максимум 100%), -15% за каждый скам или проигранный спор. Калибровка — 5 оценённых сделок.'
              }
              tip={
                en
                  ? 'Resets every 21 days with the season; ≥75% unlocks a $1,200 carryover limit next season.'
                  : 'Сбрасывается каждые 21 день с сезоном; рейтинг ≥75% повышает стартовый лимит до $1,200 в следующем сезоне.'
              }
              ariaLabel={en ? 'Trust formula info' : 'Подробнее о формуле рейтинга'}
              tone="emerald"
            />
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 divide-x divide-slate-800/80 rounded-xl bg-[#070a12] py-2 text-center font-mono-num">
            <div className="px-2">
              <div className="text-sm font-black text-emerald-300">65%</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{en ? 'Deals' : 'Сделки'}</div>
            </div>
            <div className="px-2">
              <div className="text-sm font-black text-sky-300">+35%</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{en ? 'Speed' : 'Скорость'}</div>
            </div>
            <div className="px-2">
              <div className="text-sm font-black text-rose-400">-15%</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{en ? 'Scam' : 'Скам'}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono-num text-slate-400 px-0.5">
            <span>{en ? 'Reply ≤5m: 100%' : 'Отклик ≤5м: 100%'}</span>
            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
            <span>{en ? '2h / step' : '2ч / шаг'}</span>
            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
            <span>{en ? '21d | ≥75%→$1.2k' : '21д | ≥75%→$1.2k'}</span>
          </div>
        </div>
      </div>

      {/* Trust Tiers */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-emerald-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
              <Award className="w-3.5 h-3.5" />
            </span>
            <span>{en ? 'Trust Tiers' : 'Уровни доверия'}</span>
          </div>
          <InfoNotePopover
            title={en ? 'Global P2P Buffs & Penalties' : 'Бафы и штрафы уровней'}
            body={
              en
                ? 'Higher trust lowers Spot & P2P fees, reduces stress gain, and increases bank loan limits. Scammer status severely cuts deal limits, raises fees/slippage, and caps futures leverage.'
                : 'Высокий уровень снижает комиссии Спота и P2P, уменьшает стресс и расширяет лимит кредита. Низкий уровень (Скам) режет лимиты, повышает комиссии и ограничивает плечо фьючерсов.'
            }
            ariaLabel={en ? 'Trust tiers info' : 'Подробнее об уровнях доверия'}
            tone="emerald"
          />
        </div>
        <div className="divide-y divide-slate-800/70">
          {(['elite', 'trusted', 'standard', 'newbie', 'shaky', 'scammer'] as const).map((tid) => {
            const tier = P2P_TRUST_TIERS[tid];
            const isMine = myProfile.tier === tid;
            const spotPct = Math.round((tier.spotFeeMult - 1) * 100);
            const stressPct = Math.round((tier.stressGainMult - 1) * 100);
            const bankPct = Math.round((tier.bankLoanMult - 1) * 100);

            return (
              <div
                key={tid}
                className={`px-3.5 py-2.5 text-[11px] space-y-1 ${
                  isMine ? 'bg-emerald-500/[0.07]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="text-white truncate">
                    {tier.icon} {en ? tier.enLabel : tier.ruLabel}
                    {isMine && (
                      <span className="ml-1.5 text-[10px] text-emerald-300">
                        ({en ? 'You' : 'Вы'})
                      </span>
                    )}
                  </span>
                  <span className="font-mono-num text-slate-300 shrink-0">
                    ≤${tier.maxDealUsd.toLocaleString('en-US')}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{tier.maxDealsPerDay}/{en ? 'd' : 'д'} |{' '}
                    <span className="text-amber-300">{(tier.p2pFeeRate * 100).toFixed(1)}%</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-mono-num">
                  {tier.isBuffed ? (
                    <>
                      <span className="text-emerald-300 font-semibold">
                        {en ? 'Spot' : 'Спот'} {spotPct}%
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-sky-300 font-semibold">
                        {en ? 'Stress' : 'Стресс'} {stressPct}%
                      </span>
                      {tier.optionPayoutDelta > 0 && (
                        <>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-amber-300 font-semibold">
                            {en ? 'Opt' : 'Опц'} +{tier.optionPayoutDelta}x
                          </span>
                        </>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-emerald-300 font-semibold">
                        {en ? 'Bank' : 'Банк'} +{bankPct}%
                      </span>
                    </>
                  ) : tier.isDebuffed ? (
                    <>
                      <span className="text-rose-300 font-semibold">
                        {en ? 'Spot' : 'Спот'} +{spotPct}%
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-rose-300 font-semibold">
                        {en ? 'Slip' : 'Проск'} +{(tier.spotSlipAdd * 100).toFixed(1)}%
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-rose-300 font-semibold">
                        {en ? 'Stress' : 'Стресс'} +{stressPct}%
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-amber-300 font-semibold">≤{tier.maxLeverageCap}x</span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-rose-300 font-semibold">
                        {en ? 'Bank' : 'Банк'} {bankPct}%
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">
                      {en ? '1.0x base | 5+ deals for buffs' : '1.0x база | 5+ сделок до бонусов'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Finished Deals History */}
      {finishedDeals.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-indigo-500/[0.06] border-b border-indigo-400/20 flex items-center justify-between gap-2">
            <div className="text-[13px] font-bold text-indigo-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </span>
              <span>{en ? 'Recent Completed Deals' : 'История сделок'}</span>
            </div>
            <span className="text-xs font-mono-num text-indigo-300/80">{finishedDeals.length}</span>
          </div>
          <div className="divide-y divide-slate-800/70">
            {finishedDeals.slice(0, 12).map((d) => (
              <div
                key={d.id}
                className="px-3.5 py-3 flex items-center justify-between gap-2.5 text-[11px]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800/90 overflow-hidden flex items-center justify-center shrink-0">
                    <AvatarDisplay
                      avatar={d.counterpartyAvatar}
                      emojiClassName="text-base"
                      alt={d.counterpartyNick}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">
                      #{d.id}
                      <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      {d.counterpartyNick}
                    </div>
                    <div className="text-[10.5px] text-slate-400 font-mono-num mt-0.5 truncate">
                      <span>
                        {formatCoinQty(d.qty, d.coinId)} {d.coinId}
                      </span>
                      <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span
                        className={
                          d.status === 'completed'
                            ? 'text-emerald-400 font-semibold'
                            : d.status === 'disputed_scam_caught'
                              ? 'text-sky-300 font-semibold'
                              : d.status === 'completed_scam'
                                ? 'text-rose-400 font-semibold'
                                : 'text-slate-400'
                        }
                      >
                        {d.status === 'completed'
                          ? en
                            ? 'Completed'
                            : 'Завершена'
                          : d.status === 'disputed_scam_caught'
                            ? en
                              ? 'Scam caught'
                              : 'Кидок раскрыт'
                            : d.status === 'completed_scam'
                              ? en
                                ? 'Scammed'
                                : 'Кидок'
                              : en
                                ? 'Expired (refunded)'
                                : 'Истекла (возврат)'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono-num">
                    <div className="text-xs font-extrabold text-white">
                      {formatUsd(d.usdTotal)}
                    </div>
                  </div>
                  {d.canReview && (
                    <button
                      type="button"
                      onClick={() => onOpenReviewDeal(d)}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-[11px] shrink-0 transition"
                    >
                      {en ? 'Review' : 'Отзыв'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
