import React from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  Skull,
  ThumbsUp,
} from 'lucide-react';
import type { RemoteP2PDeal, RemoteP2PDealMessage } from '../../utils/api/p2pApi';
import { formatCoinQty, formatUsd } from '../../utils/gameEngine';
import { formatDealCountdown, formatTrustBadge } from './p2pHelpers';
import { AvatarDisplay } from '../AvatarDisplay';

export interface P2PActiveDealsViewProps {
  lang: 'ru' | 'en';
  en: boolean;
  nowMs: number;
  activeDeal: RemoteP2PDeal | null;
  openDeals: RemoteP2PDeal[];
  dealMessages: RemoteP2PDealMessage[];
  chatText: string;
  setChatText: (val: string) => void;
  sendingMsg: boolean;
  busyAction: string | null;
  confirmScamDealId: number | null;
  setConfirmScamDealId: (id: number | null) => void;
  chatBottomRef: React.RefObject<HTMLDivElement | null>;
  onSelectDeal: (dealId: number | null) => void;
  onOpenReviews: (userId: number) => void;
  onSendChat: (e: React.FormEvent) => void;
  onMarkPaid: (deal: RemoteP2PDeal, isFakeReceipt: boolean) => void;
  onDisputeDeal: (deal: RemoteP2PDeal) => void;
  onReleaseDeal: (deal: RemoteP2PDeal) => void;
  onOpenReviewDeal: (deal: RemoteP2PDeal) => void;
}

export const P2PActiveDealsView: React.FC<P2PActiveDealsViewProps> = ({
  lang,
  en,
  nowMs,
  activeDeal,
  openDeals,
  dealMessages,
  chatText,
  setChatText,
  sendingMsg,
  busyAction,
  confirmScamDealId,
  setConfirmScamDealId,
  chatBottomRef,
  onSelectDeal,
  onOpenReviews,
  onSendChat,
  onMarkPaid,
  onDisputeDeal,
  onReleaseDeal,
  onOpenReviewDeal,
}) => {
  return (
    <div className="space-y-2.5">
      {activeDeal ? (
        <div className="rounded-2xl bg-[#0c101b] border border-indigo-500/35 overflow-hidden">
          {/* Deal Room Top Bar */}
          <div className="px-3.5 py-2.5 bg-indigo-500/[0.06] border-b border-indigo-400/20 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-indigo-100 flex items-center gap-1.5 flex-wrap">
                <span>
                  {en ? `Deal #${activeDeal.id}` : `Сделка #${activeDeal.id}`} |{' '}
                  {formatCoinQty(activeDeal.qty, activeDeal.coinId)} {activeDeal.coinId}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenReviews(activeDeal.counterpartyUserId)}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-slate-200 font-bold"
                >
                  👍{activeDeal.counterpartyLikes ?? 0} 👎{activeDeal.counterpartyDislikes ?? 0}
                </button>
              </div>
              <div className="text-[11px] text-slate-300 font-mono-num flex items-center flex-wrap gap-x-1.5 mt-0.5">
                <strong className="text-white">{formatUsd(activeDeal.usdTotal)}</strong>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span>{activeDeal.method}</span>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span className="text-amber-300 font-extrabold">
                  {en ? 'Fee' : 'Комиссия'} {(activeDeal.feeRate * 100).toFixed(1)}%
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectDeal(null)}
              className="px-2.5 py-1.5 rounded-lg bg-[#070a12] border border-slate-800 hover:border-slate-700 text-[11px] font-bold text-slate-300 shrink-0"
            >
              {en ? 'All deals' : 'К списку'}
            </button>
          </div>
          <div className="p-3 space-y-2.5">
            {/* Buyer vs Seller + Escrow Status */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#070a12] border border-emerald-500/30 p-2">
                <div className="text-[10px] font-bold text-emerald-300 uppercase">
                  {en ? 'Buyer (sends USD)' : 'Покупатель (USD)'}
                </div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5 mt-0.5 truncate">
                  <span className="w-5 h-5 rounded-md overflow-hidden bg-slate-900 flex items-center justify-center shrink-0">
                    <AvatarDisplay
                      avatar={activeDeal.buyerAvatar}
                      emojiClassName="text-xs"
                      alt={activeDeal.buyerNick}
                    />
                  </span>
                  <span className="truncate">{activeDeal.buyerNick}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-amber-500/30 p-2">
                <div className="text-[10px] font-bold text-amber-300 uppercase">
                  {en ? `Seller (sends ${activeDeal.coinId})` : `Продавец (${activeDeal.coinId})`}
                </div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5 mt-0.5 truncate">
                  <span className="w-5 h-5 rounded-md overflow-hidden bg-slate-900 flex items-center justify-center shrink-0">
                    <AvatarDisplay
                      avatar={activeDeal.sellerAvatar}
                      emojiClassName="text-xs"
                      alt={activeDeal.sellerNick}
                    />
                  </span>
                  <span className="truncate">{activeDeal.sellerNick}</span>
                </div>
              </div>
            </div>

            {/* Escrow Lock & 2-Hour Countdown Banner */}
            {(() => {
              const secLeft = Math.max(0, Math.floor((Date.parse(activeDeal.expiresAt) - nowMs) / 1000));
              return (
                <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/30 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-indigo-200 font-bold">
                    <Lock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>
                      {activeDeal.status === 'active'
                        ? en
                          ? 'Stage 1 (2h): waiting for taker transfer'
                          : 'Этап 1 (2 ч): ждём перевод контрагента'
                        : activeDeal.status === 'paid'
                          ? en
                            ? 'Stage 2 (2h): creator must verify & release'
                            : 'Этап 2 (2 ч): создатель должен подтвердить и отпустить'
                          : activeDeal.status === 'completed'
                            ? en
                              ? 'Deal completed & settled'
                              : 'Сделка успешно завершена'
                            : activeDeal.status === 'disputed_scam_caught'
                              ? en
                                ? 'Scam caught! Escrow refunded'
                                : 'Кидок раскрыт! Эскроу возвращён'
                              : activeDeal.status === 'completed_scam'
                                ? en
                                  ? 'Scam reported | seasonal strike issued'
                                  : 'Кидок зафиксирован | сезонный страйк выдан'
                                : en
                                  ? 'Deal expired | escrows refunded'
                                  : 'Время (2 ч) истекло | эскроу возвращён'}
                    </span>
                  </div>
                  {(activeDeal.status === 'active' || activeDeal.status === 'paid') && (
                    <span className="font-mono-num text-amber-300 font-bold flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      {formatDealCountdown(secLeft)}
                    </span>
                  )}
                </div>
              );
            })()}

            {/* Live Deal Chat */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 h-52 overflow-y-auto space-y-2">
              {dealMessages.length === 0 ? (
                <div className="text-center text-[11px] text-slate-500 py-8">
                  {en ? 'Start chatting with your counterparty...' : 'Напишите контрагенту по сделке...'}
                </div>
              ) : (
                dealMessages.map((msg) =>
                  msg.isSystem ? (
                    <div
                      key={msg.id}
                      className="rounded-lg bg-slate-900/90 border border-slate-700/70 px-2.5 py-1.5 text-[11px] text-slate-300 text-center"
                    >
                      {msg.text}
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div className="text-[10px] text-slate-500 mb-0.5 px-1 flex items-center gap-1">
                        <span className="w-4 h-4 rounded overflow-hidden bg-slate-900 inline-flex items-center justify-center shrink-0">
                          <AvatarDisplay
                            avatar={msg.senderAvatar}
                            emojiClassName="text-[10px]"
                            alt={msg.senderNick}
                          />
                        </span>
                        <span className="truncate">{msg.senderNick}</span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-xl px-2.5 py-1.5 text-xs break-words ${
                          msg.isSelf
                            ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-100'
                            : 'bg-slate-800/90 border border-slate-700 text-slate-100'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  )
                )
              )}
              <div ref={chatBottomRef} />
            </div>

            {(activeDeal.status === 'active' || activeDeal.status === 'paid') && (
              <form onSubmit={onSendChat} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={240}
                  placeholder={en ? 'Message counterparty...' : 'Написать в чат сделки...'}
                  className="flex-1 h-10 rounded-xl bg-[#070a12] border border-slate-800 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400/60"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !chatText.trim()}
                  className="w-10 h-10 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* Deal Action Controls */}
            {activeDeal.status === 'active' && !activeDeal.amIMaker && (
              <div className="space-y-2 pt-1 border-t border-slate-800/80">
                <button
                  type="button"
                  disabled={busyAction === `paid_${activeDeal.id}`}
                  onClick={() => onMarkPaid(activeDeal, false)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {activeDeal.myRole === 'buyer'
                      ? en
                        ? `Pay ${formatUsd(activeDeal.usdTotal)} honestly (freeze escrow)`
                        : `Перевести ${formatUsd(activeDeal.usdTotal)} честно (в эскроу)`
                      : en
                        ? `Send ${formatCoinQty(activeDeal.qty, activeDeal.coinId)} ${activeDeal.coinId} honestly (escrow)`
                        : `Передать ${formatCoinQty(activeDeal.qty, activeDeal.coinId)} ${activeDeal.coinId} честно (в эскроу)`}
                  </span>
                </button>

                {confirmScamDealId === activeDeal.id ? (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/45 p-2.5 space-y-2">
                    <div className="text-[11px] text-rose-200 font-bold">
                      {en
                        ? 'Warning: if creator verifies the transfer, you lose a 15% fine (min $15) + seasonal trust strike (-15%) & game-wide debuffs!'
                        : 'Осторожно: если создатель проверит перевод, ты получишь штраф 15% (мин. $15), сезонный страйк (-15%) и жёсткие дебафы по всей игре!'}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmScamDealId(null)}
                        className="py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold"
                      >
                        {en ? 'Cancel' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `paid_${activeDeal.id}`}
                        onClick={() => onMarkPaid(activeDeal, true)}
                        className="py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black"
                      >
                        {en ? 'Send Fake Receipt' : 'Отправить фейк-чек'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmScamDealId(activeDeal.id)}
                    className="w-full py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Skull className="w-3.5 h-3.5" />
                    <span>{en ? 'Risky: Send fake receipt (scam)' : 'Рискнуть: отправить фейк-чек (кидок)'}</span>
                  </button>
                )}
              </div>
            )}

            {activeDeal.status === 'active' && activeDeal.amIMaker && (
              <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-2">
                <div>
                  {en
                    ? 'Waiting for counterparty transfer (2h auto-cancel + full escrow refund)...'
                    : 'Ждём перевод контрагента (через 2 ч автоотмена и возврат эскроу)...'}
                </div>
                {Date.parse(activeDeal.expiresAt) <= nowMs && (
                  <button
                    type="button"
                    onClick={() => onDisputeDeal(activeDeal)}
                    className="w-full min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition"
                  >
                    {en ? 'Expire & Refund' : 'Вернуть эскроу'}
                  </button>
                )}
              </div>
            )}

            {activeDeal.status === 'paid' && activeDeal.amIMaker && (
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                <button
                  type="button"
                  disabled={busyAction === `dispute_${activeDeal.id}`}
                  onClick={() => onDisputeDeal(activeDeal)}
                  className="py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{en ? 'Verify / Dispute' : 'Проверить / Спор'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction === `release_${activeDeal.id}`}
                  onClick={() => onReleaseDeal(activeDeal)}
                  className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{en ? 'Confirm & Release' : 'Отпустить эскроу'}</span>
                </button>
              </div>
            )}

            {activeDeal.status === 'paid' && !activeDeal.amIMaker && (
              <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-2">
                <div>
                  {en
                    ? 'Transfer frozen! Creator has 2h to release (auto-refunds both sides if expired).'
                    : 'Перевод в эскроу! У создателя 2 часа на подтверждение — при просрочке средства вернутся обеим сторонам.'}
                </div>
                {Date.parse(activeDeal.expiresAt) <= nowMs && (
                  <button
                    type="button"
                    disabled={busyAction === `dispute_${activeDeal.id}`}
                    onClick={() => onDisputeDeal(activeDeal)}
                    className="w-full min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition"
                  >
                    {en ? 'Refund Escrow' : 'Вернуть эскроу'}
                  </button>
                )}
              </div>
            )}

            {activeDeal.canReview && (
              <button
                type="button"
                onClick={() => onOpenReviewDeal(activeDeal)}
                className="w-full py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
              >
                <ThumbsUp className="w-4 h-4" />
                <span>{en ? 'Leave Written Review (👍/👎)' : 'Оставить отзыв (👍/👎)'}</span>
              </button>
            )}
          </div>
        </div>
      ) : openDeals.length === 0 ? (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-1.5">
          <MessageSquare className="w-7 h-7 text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-slate-200">
            {en ? 'No active deals' : 'Активных сделок нет'}
          </div>
          <div className="text-[11px] text-slate-400">
            {en ? 'Pick an order | 2h server escrow' : 'Возьми ордер | эскроу 2 часа'}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/75 overflow-hidden">
          {openDeals.map((deal) => {
            const cpBadge = formatTrustBadge(
              deal.counterpartyRatingPct,
              deal.counterpartyRatedDeals,
              deal.counterpartyScamStrikes,
              lang
            );
            const secLeft = Math.max(0, Math.floor((Date.parse(deal.expiresAt) - nowMs) / 1000));
            return (
              <button
                key={deal.id}
                type="button"
                onClick={() => onSelectDeal(deal.id)}
                className="w-full text-left hover:bg-slate-900/70 p-3 space-y-2 transition"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800/90 overflow-hidden flex items-center justify-center shrink-0">
                      <AvatarDisplay
                        avatar={deal.counterpartyAvatar}
                        emojiClassName="text-base"
                        alt={deal.counterpartyNick}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate">
                        #{deal.id}
                        <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        {deal.counterpartyNick}
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono-num text-slate-300 truncate">
                        <span className="font-bold">{cpBadge.text}</span>
                        <span className="mx-1.5 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="text-slate-400">
                          {formatCoinQty(deal.qty, deal.coinId)} {deal.coinId}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black font-mono-num text-white">
                      {formatUsd(deal.usdTotal)}
                    </div>
                    <div className="text-[11px] text-amber-300 font-mono-num font-semibold">
                      ⏱ {formatDealCountdown(secLeft)}
                    </div>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-800/60 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-indigo-300 font-bold truncate min-w-0">
                    {deal.status === 'paid'
                      ? deal.amIMaker
                        ? en
                          ? '● Action required: Verify & Release'
                          : '● Твой ход: Проверь и отпусти эскроу'
                        : en
                          ? 'Waiting for creator release'
                          : 'Ждём отпуск от создателя'
                      : !deal.amIMaker
                        ? en
                          ? '● Action required: Transfer assets'
                          : '● Твой ход: Переведи активы'
                        : en
                          ? 'Waiting for taker transfer'
                          : 'Ждём перевод контрагента'}
                  </span>
                  <span className="text-slate-300 font-semibold shrink-0 whitespace-nowrap">
                    {en ? 'Open chat →' : 'Открыть чат →'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
