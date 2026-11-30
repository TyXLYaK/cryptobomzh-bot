import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertOctagon, PlusCircle, Clock, X, ListOrdered, History } from 'lucide-react';
import { BALANCE } from '../core/balance';
import { DAY_SECONDS, I18N, P2P_SELLERS } from '../data/gameData';
import type { Coin, CoinId, GameState } from '../types/game';
import {
  formatCoinQty,
  formatUsd,
  formatUsdUnit,
  generateSystemScamP2POffers,
  getStatusModifiers,
  isUserOrderFillable,
} from '../utils/gameEngine';

type P2PSubtab = 'deals' | 'orders' | 'log';

interface P2PPanelProps {
  state: GameState;
  coins: Coin[];
  onBuyEscrow: (sellerId: string, amountUsd: number) => void;
  onBuyRisky: (offerId: string, amountUsd: number) => void;
  onCreateOrder: (side: 'buy' | 'sell', coinId: CoinId, qty: number, rate: number, method: string) => void;
  onCancelOrder: (orderId: string) => void;
}

export const P2PPanel: React.FC<P2PPanelProps> = ({
  state,
  coins,
  onBuyEscrow,
  onBuyRisky,
  onCreateOrder,
  onCancelOrder,
}) => {
  const t = I18N[state.lang];
  const [subtab, setSubtab] = useState<P2PSubtab>('deals');
  const [scamOpen, setScamOpen] = useState(false);
  const [dealAmounts, setDealAmounts] = useState<Record<string, number>>({});

  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy');
  const [orderCoinId, setOrderCoinId] = useState<CoinId>(state.selectedCoin);
  const [orderQty, setOrderQty] = useState<string>('0.01');
  const [orderRate, setOrderRate] = useState<string>(() => String(coins[0].price));
  const [orderMethod, setOrderMethod] = useState<string>('СБП');

  useEffect(() => {
    const c = coins.find((x) => x.id === orderCoinId) || coins[0];
    setOrderRate(String(c.price));
  }, [orderCoinId]); // eslint-disable-line react-hooks/exhaustive-deps

  const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
  const scamOffers = generateSystemScamP2POffers(state.day, bucket);
  const m = getStatusModifiers(state);

  const selectedOrderCoin = coins.find((c) => c.id === orderCoinId) || coins[0];
  const parsedQty = Math.max(0, Number(orderQty) || 0);
  const parsedRate = Math.max(0, Number(orderRate) || 0);
  const orderTotalUsd = parsedQty * parsedRate;
  const p2pFee = BALANCE.p2p.userOrderFeeRate;
  const netBuyQty = parsedQty * (1 - p2pFee);
  const netSellUsd = orderTotalUsd * (1 - p2pFee);
  const orderMarketValid = isUserOrderFillable(orderSide, parsedRate, selectedOrderCoin.price);
  const activeOrdersLimitReached = state.userP2pOrders.length >= BALANCE.p2p.maxActiveOrders;
  const dailyOrdersLimitReached = state.dailyStats.p2pUserOrdersToday >= BALANCE.p2p.maxUserOrdersPerDay;

  const getDealBounds = (
    id: string,
    coinId: CoinId,
    qty: number,
    priceMult: number,
    isRisky: boolean,
    dailyLimit?: number
  ) => {
    const coin = coins.find((c) => c.id === coinId) || coins[0];
    const unitPrice = Number((coin.price * priceMult).toFixed(coin.price < 1 ? 6 : 2));
    const baseTotal = Number((qty * unitPrice).toFixed(2));
    const usedToday = Number(state.p2pSellerUsedToday[id] || 0);
    const remainingLimit =
      dailyLimit !== undefined ? Math.max(0, Number((dailyLimit - usedToday).toFixed(2))) : baseTotal;
    const maxUsd = Math.max(0, Math.min(baseTotal, remainingLimit));
    const minUsd = maxUsd > 0 ? Math.min(maxUsd, Math.max(1, Number((baseTotal * 0.25).toFixed(2)))) : 0;
    const key = `${isRisky ? 'r' : 'n'}:${id}`;
    const stored = dealAmounts[key];
    let amountUsd = Number.isFinite(stored) && stored > 0 ? stored : Number((maxUsd * 0.65).toFixed(2));
    if (amountUsd < minUsd) amountUsd = minUsd;
    if (amountUsd > maxUsd) amountUsd = maxUsd;
    const dealQty = unitPrice > 0 ? Number((amountUsd / unitPrice).toFixed(6)) : 0;
    const spreadPct = Number(((priceMult - 1) * 100).toFixed(1));
    const estProfitUsd = Number(((1 - priceMult) * amountUsd).toFixed(2));
    return { coin, unitPrice, minUsd, maxUsd, remainingLimit, amountUsd, dealQty, spreadPct, estProfitUsd, key };
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateOrder(orderSide, orderCoinId, parsedQty, parsedRate, orderMethod);
  };

  const methods =
    state.lang === 'en'
      ? [
          { value: 'СБП', label: 'Fast Bank' },
          { value: 'Карта', label: 'Bank Card' },
          { value: 'Наличка у Ашота', label: 'Street Cash' },
          { value: 'Кошелёк', label: 'Crypto Wallet' },
        ]
      : [
          { value: 'СБП', label: 'СБП' },
          { value: 'Карта', label: 'Карта' },
          { value: 'Наличка у Ашота', label: 'Наличка у Ашота' },
          { value: 'Кошелёк', label: 'Крипто-кошелёк' },
        ];

  return (
    <div className="screen-enter space-y-3">
      {/* 3-Tab Segmented Navigation */}
      <div
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-3 gap-1.5"
        data-tour="p2p-tabs"
      >
        <button
          type="button"
          onClick={() => setSubtab('deals')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            subtab === 'deals'
              ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.p2pTabDeals}</span>
        </button>

        <button
          type="button"
          onClick={() => setSubtab('orders')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 font-mono-num transition whitespace-nowrap ${
            subtab === 'orders'
              ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {t.p2pTabOrders} ({state.userP2pOrders.length}/{BALANCE.p2p.maxActiveOrders})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubtab('log')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 font-mono-num transition whitespace-nowrap ${
            subtab === 'log'
              ? 'bg-slate-800 border border-slate-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {t.p2pTabLog} ({state.p2pActivityLog.length})
          </span>
        </button>
      </div>

      {/* TAB 1: Verified Escrow Desk + Risky P2P Modal Trigger */}
      {subtab === 'deals' && (
        <div
          className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3"
          data-tour="p2p-deals"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-sm text-white flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{t.p2pTitle}</span>
            </div>
            <button
              type="button"
              data-tour="p2p-risky"
              onClick={() => setScamOpen(true)}
              className="min-h-[40px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-xs font-bold text-rose-200 flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>{t.p2pScamWindowBtn}</span>
              <span className="font-mono-num">({scamOffers.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {P2P_SELLERS.map((s) => {
              const d = getDealBounds(s.id, s.coinId, s.qty, s.priceMult, false, s.dailyUsdLimit);
              const depleted = d.maxUsd <= 0.5;
              const sliderVal =
                d.maxUsd > d.minUsd
                  ? Math.round(((d.amountUsd - d.minUsd) / (d.maxUsd - d.minUsd)) * 1000)
                  : 1000;

              return (
                <div
                  key={s.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-700/80 flex items-center justify-center text-lg shrink-0">
                        {s.avatar}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {s.nick}{' '}
                          <span className="text-slate-400 font-normal">
                            · {state.lang === 'en' ? s.badgeEn : s.badge}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num truncate">
                          {d.coin.icon} {d.coin.name} @ {formatUsdUnit(d.unitPrice)} ·{' '}
                          {state.lang === 'en' ? s.methodEn : s.method}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0 leading-tight">
                      <div className="text-[11px] text-slate-400">
                        {state.lang === 'en' ? 'Left' : 'Лимит'}: ${d.remainingLimit.toFixed(0)}
                      </div>
                      <div
                        className={`text-xs font-bold ${
                          d.estProfitUsd >= 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {d.spreadPct > 0 ? '+' : ''}
                        {d.spreadPct}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span className="text-slate-300">
                      {state.lang === 'en' ? 'Sum' : 'Сумма'}:{' '}
                      <strong className="text-white">{formatUsd(d.amountUsd)}</strong>
                    </span>
                    <span className="text-sky-300 font-bold">
                      {formatCoinQty(d.dealQty, d.coin.id)} {d.coin.name}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={1000}
                    step={1}
                    disabled={depleted}
                    value={sliderVal}
                    onChange={(e) => {
                      const ratio = Number(e.target.value) / 1000;
                      const val = Number((d.minUsd + (d.maxUsd - d.minUsd) * ratio).toFixed(2));
                      setDealAmounts((prev) => ({ ...prev, [d.key]: val }));
                    }}
                    className="w-full accent-emerald-400 cursor-pointer h-1.5 rounded-lg bg-slate-800 disabled:opacity-40"
                  />

                  <button
                    type="button"
                    disabled={depleted}
                    onClick={() => onBuyEscrow(s.id, d.amountUsd)}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold font-mono-num transition disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {depleted
                      ? state.lang === 'en'
                        ? 'Daily limit reached'
                        : 'Дневной лимит исчерпан'
                      : state.lang === 'en'
                        ? `Buy for ${formatUsd(d.amountUsd)}`
                        : `Купить на ${formatUsd(d.amountUsd)}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Create Custom Escrow Order + Active Queue */}
      {subtab === 'orders' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#0c101b] border border-indigo-500/30 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-indigo-200 flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-indigo-300" />
                <span>{t.p2pCreateTitle}</span>
              </div>
              <span className="text-xs text-emerald-300 font-semibold font-mono-num">
                {t.p2pEscrowOnlyBadge}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
              <span>{t.p2pEscrowFeeNote}</span>
              <span>
                {state.lang === 'en' ? 'Today' : 'Сегодня'}: {state.dailyStats.p2pUserOrdersToday}/
                {BALANCE.p2p.maxUserOrdersPerDay} · {state.lang === 'en' ? 'Active' : 'В очереди'}:{' '}
                {state.userP2pOrders.length}/{BALANCE.p2p.maxActiveOrders}
              </span>
            </div>

            <form onSubmit={handleSubmitOrder} className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{t.p2pSideLabel}</label>
                  <select
                    value={orderSide}
                    onChange={(e) => setOrderSide(e.target.value === 'sell' ? 'sell' : 'buy')}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400"
                  >
                    <option value="buy">{t.p2pBuy}</option>
                    <option value="sell">{t.p2pSell}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{t.p2pCoinLabel}</label>
                  <select
                    value={orderCoinId}
                    onChange={(e) => setOrderCoinId(e.target.value as CoinId)}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400"
                  >
                    {coins.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{t.p2pQtyLabel}</label>
                  <input
                    type="number"
                    min={0.000001}
                    step="any"
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value)}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{t.p2pRateLabel}</label>
                  <input
                    type="number"
                    min={0.000001}
                    step="any"
                    value={orderRate}
                    onChange={(e) => setOrderRate(e.target.value)}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-bold text-emerald-300 focus:outline-none focus:border-indigo-400 font-mono-num"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] text-slate-400 mb-1">{t.p2pMethodLabel}</label>
                  <select
                    value={orderMethod}
                    onChange={(e) => setOrderMethod(e.target.value)}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400"
                  >
                    {methods.map((mt) => (
                      <option key={mt.value} value={mt.value}>
                        {mt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-xs font-mono-num text-slate-400 space-y-0.5">
                <div>
                  {orderSide === 'buy'
                    ? state.lang === 'en'
                      ? `Escrow: ${formatUsd(orderTotalUsd)} · Net coin (-1.5%): ${formatCoinQty(netBuyQty, orderCoinId)} ${orderCoinId}`
                      : `Эскроу: ${formatUsd(orderTotalUsd)} · На счёт (-1.5%): ${formatCoinQty(netBuyQty, orderCoinId)} ${orderCoinId}`
                    : state.lang === 'en'
                      ? `Escrow: ${formatCoinQty(parsedQty, orderCoinId)} ${orderCoinId} · Net payout (-1.5%): ${formatUsd(netSellUsd)}`
                      : `Эскроу: ${formatCoinQty(parsedQty, orderCoinId)} ${orderCoinId} · Выплата (-1.5%): ${formatUsd(netSellUsd)}`}
                </div>
                {!orderMarketValid && parsedRate > 0 && (
                  <div className="text-amber-300">
                    {state.lang === 'en'
                      ? `Outside ±1.5% band (Market ${formatUsdUnit(selectedOrderCoin.price)}) — waits until market matches`
                      : `Вне коридора ±1.5% (Рынок ${formatUsdUnit(selectedOrderCoin.price)}) — ждёт движение цены`}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={activeOrdersLimitReached || dailyOrdersLimitReached}
                className="w-full min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {dailyOrdersLimitReached
                  ? state.lang === 'en'
                    ? `Daily limit reached (${BALANCE.p2p.maxUserOrdersPerDay})`
                    : `Дневной лимит заявок исчерпан (${BALANCE.p2p.maxUserOrdersPerDay})`
                  : activeOrdersLimitReached
                    ? state.lang === 'en'
                      ? `Queue full (${BALANCE.p2p.maxActiveOrders})`
                      : `Очередь заполнена (${BALANCE.p2p.maxActiveOrders})`
                    : t.p2pPublishBtn}
              </button>
            </form>
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="font-bold text-sm text-white">{t.p2pMyOrdersTitle}</div>
            {state.userP2pOrders.length === 0 ? (
              <div className="text-xs text-slate-400">{t.p2pNoOrders}</div>
            ) : (
              <div className="space-y-2">
                {state.userP2pOrders.map((ord) => {
                  const coin = coins.find((c) => c.id === ord.coinId) || coins[0];
                  const totalVal = ord.qty * ord.rate;
                  const fillable = isUserOrderFillable(ord.side, ord.rate, coin.price);
                  const secsLeft = Math.max(0, Math.ceil((ord.fillAtMs - Date.now()) / 1000));
                  return (
                    <div
                      key={ord.id}
                      className="rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {coin.icon} {ord.side === 'buy' ? t.p2pBuy : t.p2pSell}{' '}
                          {formatCoinQty(ord.qty, coin.id)} {coin.name} @ {formatUsdUnit(ord.rate)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num flex items-center gap-1.5 mt-0.5">
                          <span>{ord.method}</span>
                          <span>·</span>
                          <span>{formatUsd(totalVal)}</span>
                          <span>·</span>
                          {fillable ? (
                            <span className="text-emerald-300 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {state.lang === 'en' ? `~${secsLeft}s` : `~${secsLeft}с`}
                            </span>
                          ) : (
                            <span className="text-amber-300">
                              {state.lang === 'en' ? 'Waiting price' : 'Ждёт цену'}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCancelOrder(ord.id)}
                        className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 shrink-0"
                      >
                        {t.p2pCancel}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: P2P Activity Log */}
      {subtab === 'log' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          <div className="font-bold text-sm text-slate-200">{t.p2pLogTitle}</div>
          <div className="space-y-1.5 text-xs text-slate-300 max-h-64 overflow-y-auto custom-scroll">
            {state.p2pActivityLog.length === 0 ? (
              <div className="text-slate-500">
                {state.lang === 'en' ? 'No P2P settlements yet.' : 'Сделок пока нет.'}
              </div>
            ) : (
              state.p2pActivityLog.slice(0, 14).map((entry, idx) => (
                <div key={idx} className="rounded-lg bg-[#070a12] border border-slate-800/70 px-3 py-2 leading-snug">
                  <span className="text-slate-500 font-mono-num mr-1.5">
                    [{state.lang === 'en' ? 'D' : 'Д'}
                    {entry.day}]
                  </span>
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Risky P2P Modal */}
      {scamOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setScamOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-rose-500/40 flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-rose-950/30 border-b border-rose-500/30 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm text-rose-100 truncate">{t.p2pRiskyTitle}</div>
                <div className="text-[11px] text-rose-200/80 font-mono-num">
                  🧠 {m.p2pScamBonus > 0 ? '+' : ''}
                  {Math.round(m.p2pScamBonus * 100)}%{' '}
                  {state.lang === 'en' ? 'scam modifier' : 'к риску кидка'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScamOpen(false)}
                className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
              <p className="text-xs text-slate-300">{t.p2pScamWindowDesc}</p>
              {scamOffers.map((s) => {
                const d = getDealBounds(s.id, s.coinId, s.qty, s.priceMult, true);
                const effScamPct = Math.round(
                  Math.max(0.05, Math.min(0.75, s.scamChance + m.p2pScamBonus)) * 100
                );
                const sliderVal =
                  d.maxUsd > d.minUsd
                    ? Math.round(((d.amountUsd - d.minUsd) / (d.maxUsd - d.minUsd)) * 1000)
                    : 1000;

                return (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#130b14] border border-rose-500/35 p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-slate-900 border border-rose-500/30 flex items-center justify-center text-lg shrink-0">
                          {s.avatar}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {s.nick}{' '}
                            <span className="text-rose-300 font-normal">
                              · {state.lang === 'en' ? s.badgeEn : s.badge}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {d.coin.icon} {d.coin.name} @ {formatUsdUnit(d.unitPrice)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-num shrink-0 leading-tight">
                        <div className="text-xs font-bold text-emerald-300">
                          +{formatUsd(Math.max(0, d.estProfitUsd))} ({d.spreadPct}%)
                        </div>
                        <div className="text-[11px] font-bold text-rose-300">
                          {state.lang === 'en' ? `Scam ${effScamPct}%` : `Риск: ${effScamPct}%`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono-num">
                      <span className="text-rose-100">
                        {state.lang === 'en' ? 'Sum' : 'Сумма'}:{' '}
                        <strong className="text-white">{formatUsd(d.amountUsd)}</strong>
                      </span>
                      <span className="text-amber-200 font-bold">
                        {formatCoinQty(d.dealQty, d.coin.id)} {d.coin.name}
                      </span>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={1000}
                      step={1}
                      value={sliderVal}
                      onChange={(e) => {
                        const ratio = Number(e.target.value) / 1000;
                        const val = Number((d.minUsd + (d.maxUsd - d.minUsd) * ratio).toFixed(2));
                        setDealAmounts((prev) => ({ ...prev, [d.key]: val }));
                      }}
                      className="w-full accent-amber-400 cursor-pointer h-1.5 rounded-lg bg-slate-800"
                    />

                    <button
                      type="button"
                      onClick={() => onBuyRisky(s.id, d.amountUsd)}
                      className="w-full min-h-[42px] rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-xs font-bold font-mono-num transition"
                    >
                      {state.lang === 'en'
                        ? `Risky deal for ${formatUsd(d.amountUsd)}`
                        : `Рискнуть на ${formatUsd(d.amountUsd)}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
