import { useCallback } from 'react';
import type React from 'react';
import type { GameCommand } from '../core/commands';
import { getDonateSku, type DonateSkuDef } from '../core/donate';
import { getHighestPrestigeTier } from '../core/prestige';
import type { P2PTrustSummary } from '../core/p2pTrust';
import { buildReferralLink, REFERRAL_CONFIG } from '../core/referral';
import { CARS, HOUSING, I18N, NEWS_ITEMS } from '../data/gameData';
import type {
  BoostVaultTicketId,
  CitySubtab,
  Coin,
  CoinId,
  CopyTraderProfile,
  FeatureUnlockId,
  GameState,
  OptionDirection,
  OptionDurationSec,
  SideJobId,
  SocialSubtab,
  SpotSide,
  TabId,
  TradeHistoryEntry,
} from '../types/game';
import { hasSession } from '../utils/api/transport';
import { bindReferralRemote } from '../utils/api/socialApi';
import type { P2PMutationResponse } from '../utils/api/p2pApi';
import {
  formatUsd,
  formatUsdUnit,
  getCareerProgress,
  getLeagueProgress,
  getNetWorth,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSeasonRoiPct,
  hasClan,
} from '../utils/gameEngine';
import {
  renderInviteShareCardBlob,
  renderProfileShareCardBlob,
  renderTradePnlCardBlob,
  shareOrDownloadTradePnlCard,
  stripUrlsForCardCaption,
  trySharePngCardFile,
} from '../utils/shareCard';
import { computeTraderStats } from '../utils/traderStats';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import type { SharePreviewRequest } from '../components/modals/ShareCardPreviewModal';

interface UseGameActionHandlersParams {
  state: GameState;
  coins: Coin[];
  playerName: string;
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  unlockedFeatures: Record<FeatureUnlockId, boolean>;
  isTourSandbox: boolean;
  sessionReady: boolean;
  dispatch: (cmd: GameCommand) => { ok: boolean; state: GameState };
  updateAndSave: (updater: (prev: GameState) => GameState) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  handleLockedFeature: (id: FeatureUnlockId) => void;
  handleBuyDonateSku: (sku: DonateSkuDef) => Promise<void> | void;
  handleSendChat: (text: string, channel: 'global' | 'clan') => void;
  setMoreMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenNavMenu: React.Dispatch<React.SetStateAction<'home' | 'market' | 'city' | 'clans' | null>>;
  setSidebarPortfolioTabReq: React.Dispatch<
    React.SetStateAction<{ tab: 'assets' | 'vault'; seq: number } | null>
  >;
  setPortfolioInitialTab: React.Dispatch<React.SetStateAction<'assets' | 'vault'>>;
  setPortfolioOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setWebAuthMode: React.Dispatch<React.SetStateAction<'login' | 'register'>>;
  setWebAuthOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenSharePreview?: (req: SharePreviewRequest) => void;
}

export function useGameActionHandlers({
  state,
  coins,
  playerName,
  stateRef,
  coinsRef,
  unlockedFeatures,
  isTourSandbox,
  sessionReady,
  dispatch,
  updateAndSave,
  notify,
  playSfx,
  handleLockedFeature,
  handleBuyDonateSku,
  handleSendChat,
  setMoreMenuOpen,
  setOpenNavMenu,
  setSidebarPortfolioTabReq,
  setPortfolioInitialTab,
  setPortfolioOpen,
  setWebAuthMode,
  setWebAuthOpen,
  onOpenSharePreview,
}: UseGameActionHandlersParams) {
  const handleSwitchTab = (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => {
    if (tab === 'p2p') {
      if (!unlockedFeatures.p2p) {
        handleLockedFeature('p2p');
        return;
      }
      if (state.activeTab !== 'market' || state.marketTradeTab !== 'p2p') playSfx('nav');
      setMoreMenuOpen(false);
      setOpenNavMenu(null);
      updateAndSave((s) => ({
        ...s,
        activeTab: 'market',
        marketTradeTab: 'p2p',
      }));
      return;
    }
    if (tab === 'social' && !unlockedFeatures.social) {
      handleLockedFeature('social');
      return;
    }
    if (tab === 'clans' && !unlockedFeatures.clans) {
      handleLockedFeature('clans');
      return;
    }
    if (tab === 'city' && citySubtab === 'money' && !unlockedFeatures.bank) {
      handleLockedFeature('bank');
      return;
    }
    if (state.activeTab !== tab || (citySubtab && state.citySubtab !== citySubtab)) {
      playSfx('nav');
    }
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    updateAndSave((s) => ({
      ...s,
      activeTab: tab,
      ...(citySubtab ? { citySubtab } : {}),
      ...(socialSubtab ? { socialSubtab } : tab === 'social' ? { socialSubtab: 'top' } : {}),
    }));
  };

  const notifySandbox = (ruText: string, enText: string) => {
    playSfx('reward');
    telegram.haptic('light');
    notify(stateRef.current.lang === 'en' ? enText : ruText);
  };

  const handleSetListingStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, listingStakeAmount: Math.max(0, amount) }));
  const handleEnterListing = (amount: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая заявка на листинг ($${Math.round(amount)} учебного счёта) — баланс не тронут`,
        `🎓 Sandbox launchpad entry ($${Math.round(amount)} test funds) — balance untouched`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'enterListing', stake: amount, nowMs: Date.now() });
  };
  const handleSellListing = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая фиксация листинга выполнена (баланс не тронут)',
        '🎓 Sandbox launchpad sell complete (balance untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'sellListing', nowMs: Date.now() });
  };
  const handleSetCopyStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, copyStakeAmount: Math.max(0, amount) }));
  const handleSetCopyStopLoss = (slPct: number) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, copyStopLossPct: slPct }));
  };
  const handleStartCopyTrade = (trader: CopyTraderProfile, stake: number, stopLossPct: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый запуск копитрейда за ${trader.nick} ($${Math.round(stake)} учебных) — баланс не тронут`,
        `🎓 Sandbox copy-trade launch on ${trader.nick} ($${Math.round(stake)} test cash) — balance untouched`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'startCopyTrade', trader, stake, stopLossPct, nowMs: Date.now() });
  };
  const handleStopCopyTrade = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая остановка копитрейда (реальные средства не затронуты)',
        '🎓 Sandbox copy-trade stopped (real funds untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'stopCopyTrade', nowMs: Date.now() });
  };
  const handleAnalyzeNews = () => {
    if (isTourSandbox) {
      const nextNews = NEWS_ITEMS[stateRef.current.newsIndex % NEWS_ITEMS.length];
      notifySandbox(
        `🎓 Учебный разбор ($15 тестовых): ${nextNews?.impactRu || 'реальный баланс сохранён'}`,
        `🎓 Sandbox news intel ($15 test cash): ${nextNews?.impactEn || 'real balance untouched'}`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'analyzeNews' });
  };
  const handleSpotTrade = (side: SpotSide, qty: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Учебная сделка: ${side === 'buy' ? 'покупка' : 'продажа'} ${qty} ${stateRef.current.selectedCoin} (на тестовые деньги)`,
        `🎓 Sandbox trade: ${side === 'buy' ? 'bought' : 'sold'} ${qty} ${stateRef.current.selectedCoin} (test funds only)`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'spotTrade', side, qty, nowMs: Date.now() });
  };
  const handleSetSpotProtection = (
    coinId: CoinId,
    tpPct: number | null,
    slPct: number | null,
    trailingPct: number | null
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая авто-защита ${coinId} настроена (учебный режим)`,
        `🎓 Sandbox auto-protection set for ${coinId} (training mode)`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'setSpotProtection', coinId, tpPct, slPct, trailingPct, nowMs: Date.now() });
  };
  const handleStartTradingChallenge = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Учебный 15-мин спринт запущен (без влияния на прогресс)',
        '🎓 Sandbox 15-min sprint started (training mode)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'startTradingChallenge', nowMs: Date.now() });
  };
  const handleClaimTradingChallenge = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Награда учебного спринта проверена',
        '🎓 Sandbox sprint reward previewed'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'claimTradingChallenge', nowMs: Date.now() });
  };
  const handleQuickFirstBuy = () => {
    const curCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    if (!curCoin || curCoin.price <= 0) return;
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая покупка ${curCoin.name} на учебные $25 выполнена! Реальный баланс не тронут.`,
        `🎓 Sandbox test buy: $25 of ${curCoin.name} executed with test funds!`
      );
      return;
    }
    if (state.balance < 5) return;
    const spend = Math.max(5, Math.floor(state.balance * 0.25 * 100) / 100);
    const estBuyUnit = curCoin.price * 1.005;
    const qty = Number((spend / estBuyUnit).toFixed(6));
    if (qty > 0) {
      dispatch({ type: 'spotTrade', side: 'buy', qty, nowMs: Date.now() });
    }
  };
  const handleCreateLimitOrder = (side: SpotSide, qty: number, targetPrice: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая лимитка ${side === 'buy' ? 'BUY' : 'SELL'} @ $${targetPrice} создана на учебный счёт!`,
        `🎓 Sandbox limit order ${side === 'buy' ? 'BUY' : 'SELL'} @ $${targetPrice} placed (test funds)!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'createLimitOrder', side, qty, targetPrice, nowMs: Date.now() });
  };
  const handleCancelLimitOrder = (orderId: string) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая отмена лимитки (учебный режим)',
        '🎓 Sandbox limit cancel (training mode)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'cancelLimitOrder', orderId });
  };
  const handleSetLeverage = (lev: number) => dispatch({ type: 'setLeverage', leverage: lev });
  const handleOpenFutures = (
    side: 'long' | 'short',
    margin: number,
    tpPct: number | null,
    slPct: number | null
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый фьючерс ${side.toUpperCase()} x${stateRef.current.leverage} ($${Math.round(margin)} учебного залога) — баланс не тронут!`,
        `🎓 Sandbox ${side.toUpperCase()} x${stateRef.current.leverage} ($${Math.round(margin)} test margin) — real cash untouched!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'openFutures', side, margin, tpPct, slPct });
  };
  const handleCloseFutures = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовое закрытие фьючерса (реальные средства не тронуты)',
        '🎓 Sandbox futures close (real funds untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'closeFutures', nowMs: Date.now() });
  };
  const handleUpdateFuturesTpSl = (
    tpPct: number | null,
    slPct: number | null,
    breakeven = false
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовое обновление TP/SL (реальная позиция не тронута)',
        '🎓 Sandbox TP/SL update (real position untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'updateFuturesTpSl', tpPct, slPct, breakeven });
  };
  const handleOpenOption = (
    coinId: CoinId,
    direction: OptionDirection,
    durationSec: OptionDurationSec,
    stake: number
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый опцион ${direction === 'up' ? '▲ ВЫШЕ' : '▼ НИЖЕ'} (${durationSec}s | $${Math.round(stake)} учебных) — баланс не тронут!`,
        `🎓 Sandbox option ${direction === 'up' ? '▲ HIGHER' : '▼ LOWER'} (${durationSec}s | $${Math.round(stake)} test cash) — balance untouched!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'openOption', coinId, direction, durationSec, stake, nowMs: Date.now() });
  };
  const handleSetOptionStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, optionStakeAmount: Math.max(0, amount) }));
  const handleSetOptionDuration = (dur: OptionDurationSec) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, optionDurationSec: dur }));
  };

  const handleApplyP2PServerDelta = useCallback(
    (res: P2PMutationResponse, logText?: string) => {
      updateAndSave((s) => {
        const nextHoldings = { ...s.holdings };
        let computedP2pDeltaUsd = Number(res.balanceDelta) || 0;
        for (const [cid, delta] of Object.entries(res.coinDeltas || {})) {
          if (cid in nextHoldings) {
            const key = cid as CoinId;
            const dNum = Number(delta) || 0;
            nextHoldings[key] = Math.max(0, Number(((nextHoldings[key] || 0) + dNum).toFixed(6)));
            const coinPx = coinsRef.current.find((c) => c.id === key)?.price || 0;
            computedP2pDeltaUsd += dNum * coinPx;
          }
        }
        const balDelta = Number(res.balanceDelta) || 0;
        const dealsDelta = Math.max(0, Math.floor(Number(res.dealsCountDelta) || 0));
        const curAdminRev = Math.max(0, Math.floor(Number(s.adminRevision) || 0));
        const nextAdminRev =
          typeof res.adminRevision === 'number' && Number.isFinite(res.adminRevision)
            ? Math.max(curAdminRev, Math.floor(res.adminRevision))
            : curAdminRev;
        const revDelta = Math.max(0, nextAdminRev - curAdminRev);
        const alignedSaveSeq = Math.max(0, Math.floor(Number(s.saveSeq) || 0)) + revDelta;
        const nextSeasonP2pProfit =
          typeof res.seasonP2pProfit === 'number' && Number.isFinite(res.seasonP2pProfit)
            ? Number(res.seasonP2pProfit.toFixed(2))
            : Number(((Number(s.seasonP2pProfit) || 0) + computedP2pDeltaUsd).toFixed(2));
        return {
          ...s,
          balance: Math.max(0, Number((s.balance + balDelta).toFixed(2))),
          holdings: nextHoldings,
          seasonP2pProfit: nextSeasonP2pProfit,
          adminRevision: nextAdminRev,
          saveSeq: alignedSaveSeq,
          stats: dealsDelta > 0 ? { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + dealsDelta } : s.stats,
          dailyStats:
            dealsDelta > 0
              ? { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + dealsDelta }
              : s.dailyStats,
          p2pActivityLog: logText
            ? [{ day: s.day, text: logText }, ...s.p2pActivityLog].slice(0, 20)
            : s.p2pActivityLog,
        };
      });
    },
    [coinsRef, updateAndSave]
  );

  const handleUpdateP2PTrust = useCallback(
    (trust: P2PTrustSummary) => {
      updateAndSave((s) => {
        const prev = s.p2pTrust;
        if (
          prev &&
          prev.ratingPct === trust.ratingPct &&
          prev.ratedDeals === trust.ratedDeals &&
          prev.scamStrikes === trust.scamStrikes &&
          prev.dealsToday === trust.dealsToday
        ) {
          return s;
        }
        return { ...s, p2pTrust: trust };
      });
    },
    [updateAndSave]
  );

  const sandboxShopNotify = () =>
    notifySandbox(
      '🎓 Тестовая покупка в Магазине выполнена на учебные деньги — реальный баланс не тронут!',
      '🎓 Sandbox Shop purchase complete with test funds — real balance untouched!'
    );

  const handleBuyConsumable = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyConsumable', id });
  const handleBuyUpgrade = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyUpgrade', id });
  const handleBuyHousing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyHousing', id });
  const handleBuyCar = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyCar', id });
  const handleBuyClothing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyClothing', id });
  const handleEquipClothing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'equipClothing', id });
  const handleMarkStorySeen = (storyId: string) => dispatch({ type: 'markStorySeen', storyId });
  const handleBorrow = (amt: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый кредит $${Math.round(amt)} оформлен в учебном режиме — реальный долг не начислен!`,
        `🎓 Sandbox loan $${Math.round(amt)} previewed — no real debt added!`
      );
      return;
    }
    dispatch({ type: 'borrow', amount: amt });
  };
  const handleRepay = (amt: number) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовое погашение кредита проверено (реальный баланс не тронут)',
        '🎓 Sandbox debt repayment previewed (real balance untouched)'
      );
      return;
    }
    dispatch({ type: 'repay', amount: amt });
  };
  const handleSideJob = (type: SideJobId) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая смена подработки проверена — энергия и время не потрачены!',
        '🎓 Sandbox side-job shift checked — zero energy or time spent!'
      );
      return;
    }
    dispatch({ type: 'sideJob', job: type, nowMs: Date.now() });
  };
  const handleSleep = () => dispatch({ type: 'sleep' });
  const handleClaimTask = (taskId: string) => dispatch({ type: 'claimTask', taskId });
  const handleClaimWeeklyTask = (taskId: string) => dispatch({ type: 'claimWeeklyTask', taskId });
  const handleClaimSeasonPassTier = (tier: number, track: 'free' | 'pro') =>
    dispatch({ type: 'claimSeasonPassTier', tier, track, nowMs: Date.now() });
  const handleClaimAllSeasonPass = () =>
    dispatch({ type: 'claimAllSeasonPass', nowMs: Date.now() });
  const handleUseVaultEnergy = () => dispatch({ type: 'useVaultEnergy', nowMs: Date.now() });
  const handleUseVaultAntistress = () =>
    dispatch({ type: 'useVaultAntistress', nowMs: Date.now() });
  const handleUseVaultTicket = (ticketId: BoostVaultTicketId) =>
    dispatch({ type: 'useVaultTicket', ticketId, nowMs: Date.now() });
  const handleOpenBoostVault = () => {
    playSfx('nav');
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setSidebarPortfolioTabReq((prev) => ({ tab: 'vault', seq: (prev?.seq ?? 0) + 1 }));
    } else {
      setPortfolioInitialTab('vault');
      setPortfolioOpen(true);
    }
  };
  const handleBuySeasonPassPro = () => {
    const sku = getDonateSku('sku_season_pass');
    if (sku) void handleBuyDonateSku(sku);
  };
  const handleClaimStreak = () => dispatch({ type: 'claimStreak', nowMs: Date.now() });

  const handleShareProfile = async () => {
    const nw = getNetWorth(state, coins);
    const career = getCareerProgress(nw);
    const nowMs = Date.now();
    const seasonClock = getSeasonClockState(nowMs);
    const seasonPts = getSeasonPoints(state, nw);
    const seasonRoi = getSeasonRoiPct(state, nw);
    const league = getLeagueProgress(seasonPts);
    const seasonBoard = getSeasonLeaderboard(state, nw, playerName, nowMs);
    const seasonRank = Math.max(1, seasonBoard.findIndex((r) => r.isPlayer) + 1);
    const highestPrestige = getHighestPrestigeTier(state);
    const syndicate = getPlayerSyndicateInfo(state);
    const inClan = hasClan(state);
    const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
    const activeCar = CARS.find((c) => c.id === state.carId) || CARS[0];
    const traderStats = computeTraderStats(state.tradeHistory);
    const roiSign = seasonRoi >= 0 ? '+' : '';
    const link = buildReferralLink(state.referral.myCode);

    const buildCardParams = (lang: 'ru' | 'en') => {
      const en = lang === 'en';
      return {
        lang,
        playerName,
        clanTag: inClan ? syndicate.tag : null,
        avatar: state.avatar,
        careerTitle: en ? career.current.enTitle : career.current.ruTitle,
        leagueTitle: en ? league.current.enTitle : league.current.ruTitle,
        prestigeTitle: highestPrestige
          ? en
            ? highestPrestige.enTitle
            : highestPrestige.ruTitle
          : null,
        seasonNumber: seasonClock.seasonNumber,
        seasonRank,
        netWorth: nw,
        seasonRoiPct: seasonRoi,
        bestTradeUsd: Math.max(0, Number(traderStats.bestTrade?.pnlUsd || 0)),
        day: state.day,
        streak: state.loginStreak,
        housingName: en ? activeHome.enName : activeHome.ruName,
        carName: en ? activeCar.enName : activeCar.ruName,
      };
    };

    const buildText = (lang: 'ru' | 'en') => {
      const en = lang === 'en';
      const title = en ? career.current.enTitle : career.current.ruTitle;
      const leagueTitle = en ? league.current.enTitle : league.current.ruTitle;
      return en
        ? [
            `${career.current.icon} CRYPTOHOBO · PLAYER CARD`,
            `━━━━━━━━━━`,
            `👤 ${playerName}${inClan ? ` [${syndicate.tag}]` : ''}`,
            `🏅 ${title} · ${leagueTitle}`,
            `💰 Net Worth: ${formatUsd(nw, 0)} (Peak ${formatUsd(state.peakNetWorth, 0)})`,
            `📈 Season #${seasonClock.seasonNumber} (#${seasonRank}) · ROI ${roiSign}${seasonRoi.toFixed(1)}%`,
            `📅 Day ${state.day} · Streak ${state.loginStreak}d`,
            `━━━━━━━━━━`,
            `Beat my score in CryptoHobo:\n${link}`,
          ].join('\n')
        : [
            `${career.current.icon} CRYPTOHOBO · КАРТОЧКА ИГРОКА`,
            `━━━━━━━━━━`,
            `👤 ${playerName}${inClan ? ` [${syndicate.tag}]` : ''}`,
            `🏅 ${title} · ${leagueTitle}`,
            `💰 Капитал: ${formatUsd(nw, 0)} (пик ${formatUsd(state.peakNetWorth, 0)})`,
            `📈 Сезон #${seasonClock.seasonNumber} (#${seasonRank}) · ROI ${roiSign}${seasonRoi.toFixed(1)}%`,
            `📅 День ${state.day} · Серия ${state.loginStreak} дн.`,
            `━━━━━━━━━━`,
            `Попробуй обогнать меня в CryptoHobo:\n${link}`,
          ].join('\n');
    };

    if (onOpenSharePreview) {
      onOpenSharePreview({
        kind: 'profile',
        initialLang: state.lang,
        fileName: 'cryptohobo-profile.png',
        startParam: state.referral.myCode ? `ref_${state.referral.myCode}` : '',
        renderBlob: (lang, mimeType) => renderProfileShareCardBlob(buildCardParams(lang), mimeType),
        buildMeta: (lang) => {
          const en = lang === 'en';
          const fallbackText = buildText(lang);
          return {
            title: en ? 'Player Card' : 'Карточка игрока',
            caption: stripUrlsForCardCaption(fallbackText),
            fallbackText,
            fallbackUrl: link,
            buttonText: en ? '🎮 Play CryptoHobo' : '🎮 Играть в CryptoHobo',
          };
        },
      });
      return;
    }

    const text = buildText(state.lang);
    const profileCardParams = buildCardParams(state.lang);
    if (telegram.isActive()) {
      const jpgBlob = await renderProfileShareCardBlob(profileCardParams, 'image/jpeg');
      const tgRes = await telegram.sharePreparedCard({
        imageBlob: jpgBlob,
        caption: stripUrlsForCardCaption(text),
        buttonText: state.lang === 'en' ? '🎮 Play CryptoHobo' : '🎮 Играть в CryptoHobo',
        startParam: state.referral.myCode ? `ref_${state.referral.myCode}` : '',
      });
      if (tgRes === 'shared' || tgRes === 'aborted') return;
    }
    const blob = await renderProfileShareCardBlob(profileCardParams, 'image/png');
    const fileRes = await trySharePngCardFile(blob, 'cryptohobo-profile.png', 'CryptoHobo', text);
    if (fileRes === 'shared' || fileRes === 'aborted') return;

    const res = await telegram.shareResult(text, link);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleShareTrade = async (
    entry: TradeHistoryEntry,
    target: 'external' | 'global' | 'clan' | 'png' = 'external'
  ) => {
    const isEn = state.lang === 'en';
    const pnl = typeof entry.pnlUsd === 'number' ? entry.pnlUsd : 0;
    const isProfit = pnl >= 0;
    const pnlText = `${isProfit ? '+' : '-'}${formatUsd(Math.abs(pnl))}`;
    const label =
      entry.kind === 'futures'
        ? `${entry.side.toUpperCase()} ${entry.coinId} x${entry.leverage ?? 1}`
        : `${entry.kind === 'limit' ? 'LIMIT ' : ''}${entry.side.toUpperCase()} ${entry.coinId}`;
    const notional = Math.max(0.01, (Number(entry.qty) || 0) * (Number(entry.price) || 0));
    let roiPct: number | null = null;
    if (entry.kind === 'futures') {
      const lev = Math.max(1, Number(entry.leverage) || 1);
      const marginEst = notional / lev;
      if (marginEst >= 0.5) {
        roiPct = Math.max(-100, Math.min(9999, (pnl / marginEst) * 100));
      }
    } else {
      const costBasis = notional - pnl;
      if (costBasis >= 0.5) {
        roiPct = Math.max(-100, Math.min(9999, (pnl / costBasis) * 100));
      }
    }
    const roiLine =
      roiPct !== null && Number.isFinite(roiPct)
        ? ` (${roiPct >= 0 ? '+' : ''}${Math.abs(roiPct) >= 100 ? Math.round(roiPct) : roiPct.toFixed(1)}% ROI)`
        : '';
    const chatText = isEn
      ? isProfit
        ? `🚀 CryptoHobo | Closed ${label} at ${formatUsdUnit(entry.price)} for ${pnlText}${roiLine}!`
        : `📉 CryptoHobo | Took a hit on ${label} at ${formatUsdUnit(entry.price)}: ${pnlText}${roiLine} — rebounding next trade!`
      : isProfit
        ? `🚀 CryptoHobo | Закрыл ${label} по ${formatUsdUnit(entry.price)} в плюс ${pnlText}${roiLine}!`
        : `📉 CryptoHobo | Закрыл ${label} по ${formatUsdUnit(entry.price)} в минус ${pnlText}${roiLine} — рынок не пощадил!`;

    const buildCardParams = (lang: 'ru' | 'en' = state.lang) => {
      const en = lang === 'en';
      const highestPrestige = getHighestPrestigeTier(state);
      const syndicate = getPlayerSyndicateInfo(state);
      return {
        lang,
        playerName,
        clanTag: hasClan(state) ? syndicate.tag : null,
        prestigeTitle: highestPrestige
          ? en
            ? highestPrestige.enTitle
            : highestPrestige.ruTitle
          : null,
        referralCode: state.referral?.myCode || null,
        coinId: entry.coinId,
        kind: entry.kind,
        side: entry.side,
        leverage: entry.leverage,
        closePrice: entry.price,
        qty: entry.qty,
        pnlUsd: pnl,
        roiPct,
      };
    };

    if (target === 'png') {
      const status = await shareOrDownloadTradePnlCard(buildCardParams(state.lang));
      if (status === 'downloaded' || status === 'shared') {
        playSfx('reward');
        notify(
          status === 'shared'
            ? isEn
              ? 'PnL card ready to share!'
              : 'PNG-карточка PnL готова!'
            : isEn
              ? 'PnL PNG card downloaded!'
              : 'PNG-карточка PnL сохранена!'
        );
      } else {
        notify(
          isEn
            ? 'Could not generate PnL image on this device.'
            : 'Не удалось создать PNG-карточку на этом устройстве.'
        );
      }
      return;
    }

    if (target === 'global' || target === 'clan') {
      if (!sessionReady) {
        setWebAuthMode('register');
        setWebAuthOpen(true);
        notify(
          isEn
            ? 'Sign in to post trades to chat.'
            : 'Войди в аккаунт, чтобы публиковать сделки в чат.'
        );
        return;
      }
      handleSendChat(chatText, target);
      playSfx('chat');
      notify(
        target === 'clan'
          ? isEn
            ? 'Trade posted to Clan Chat!'
            : 'Сделка отправлена в чат клана!'
          : isEn
            ? 'Trade posted to Global Chat!'
            : 'Сделка отправлена в общий чат!'
      );
      return;
    }

    const link = buildReferralLink(state.referral.myCode);
    const buildCardText = (lang: 'ru' | 'en') =>
      lang === 'en'
        ? [
            `${isProfit ? '🚀' : '📉'} CRYPTOHOBO · TRADE RESULT`,
            `━━━━━━━━━━`,
            `📊 Pair: ${entry.coinId}/USDT · ${label}`,
            `🎯 Close Price: ${formatUsdUnit(entry.price)}`,
            `💵 PnL: ${pnlText}${roiLine}`,
            `👤 Trader: ${playerName}`,
            `━━━━━━━━━━`,
            `Trade 24/7 in CryptoHobo:\n${link}`,
          ].join('\n')
        : [
            `${isProfit ? '🚀' : '📉'} CRYPTOHOBO · ИТОГ СДЕЛКИ`,
            `━━━━━━━━━━`,
            `📊 Пара: ${entry.coinId}/USDT · ${label}`,
            `🎯 Цена закрытия: ${formatUsdUnit(entry.price)}`,
            `💵 Результат: ${pnlText}${roiLine}`,
            `👤 Трейдер: ${playerName}`,
            `━━━━━━━━━━`,
            `Торгуй 24/7 в CryptoHobo:\n${link}`,
          ].join('\n');

    if (onOpenSharePreview) {
      onOpenSharePreview({
        kind: 'trade',
        initialLang: state.lang,
        fileName: `cryptohobo-pnl-${entry.coinId.toLowerCase()}.png`,
        startParam: state.referral.myCode ? `ref_${state.referral.myCode}` : '',
        renderBlob: (lang, mimeType) => renderTradePnlCardBlob(buildCardParams(lang), mimeType),
        buildMeta: (lang) => {
          const en = lang === 'en';
          const fallbackText = buildCardText(lang);
          return {
            title: `${label} · ${pnlText}`,
            caption: stripUrlsForCardCaption(fallbackText),
            fallbackText,
            fallbackUrl: link,
            buttonText: en ? '📈 Open Exchange' : '📈 Открыть биржу',
          };
        },
      });
      return;
    }

    const cardText = buildCardText(state.lang);

    if (telegram.isActive()) {
      const jpgBlob = await renderTradePnlCardBlob(buildCardParams(state.lang), 'image/jpeg');
      const tgRes = await telegram.sharePreparedCard({
        imageBlob: jpgBlob,
        caption: stripUrlsForCardCaption(cardText),
        buttonText: isEn ? '📈 Open Exchange' : '📈 Открыть биржу',
        startParam: state.referral.myCode ? `ref_${state.referral.myCode}` : '',
      });
      if (tgRes === 'shared' || tgRes === 'aborted') return;
    }

    const blob = await renderTradePnlCardBlob(buildCardParams(state.lang), 'image/png');
    const fileRes = await trySharePngCardFile(
      blob,
      `cryptohobo-pnl-${entry.coinId.toLowerCase()}.png`,
      'CryptoHobo Trade PnL',
      cardText
    );
    if (fileRes === 'shared' || fileRes === 'aborted') return;

    const res = await telegram.shareResult(cardText, link);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleBindReferralCode = (code: string) => {
    const res = dispatch({ type: 'bindReferralCode', code, nowMs: Date.now() });
    if (res.ok && hasSession()) {
      void bindReferralRemote(code);
    }
  };
  const handleClaimInviteeBonus = () => dispatch({ type: 'claimInviteeBonus', nowMs: Date.now() });
  const handleClaimInviterReward = (inviteeId: string) =>
    dispatch({ type: 'claimInviterReward', inviteeId, nowMs: Date.now() });
  const handleClaimReferralMilestone = (milestoneId: string) =>
    dispatch({ type: 'claimReferralMilestone', milestoneId });

  const handleCopyReferralLink = async () => {
    const link = buildReferralLink(state.referral.myCode);
    try {
      await navigator.clipboard?.writeText(link);
      playSfx('copy');
      notify(
        state.lang === 'en'
          ? `Referral link copied (${state.referral.myCode})`
          : `Реферальная ссылка скопирована (${state.referral.myCode})`
      );
    } catch {
      notify(link);
    }
  };

  const handleShareReferralLink = async () => {
    const link = buildReferralLink(state.referral.myCode);
    const code = state.referral.myCode;

    const buildRefText = (lang: 'ru' | 'en') =>
      lang === 'en'
        ? [
            `🎁 CRYPTOHOBO · FRIEND INVITE`,
            `━━━━━━━━━━`,
            `💵 Bonus: +$${REFERRAL_CONFIG.inviteeRewardCash}`,
            `⚡ Energy: +${REFERRAL_CONFIG.inviteeRewardFocus}`,
            `🔑 Code: ${code}`,
            `━━━━━━━━━━`,
            `Join me in the crypto trader simulator:\n${link}`,
          ].join('\n')
        : [
            `🎁 CRYPTOHOBO · ПРИГЛАШЕНИЕ`,
            `━━━━━━━━━━`,
            `💵 Бонус: +$${REFERRAL_CONFIG.inviteeRewardCash}`,
            `⚡ Энергия: +${REFERRAL_CONFIG.inviteeRewardFocus}`,
            `🔑 Код: ${code}`,
            `━━━━━━━━━━`,
            `Залетай в симулятор криптотрейдера:\n${link}`,
          ].join('\n');

    const buildRefCardParams = (lang: 'ru' | 'en') => {
      const en = lang === 'en';
      return {
        kind: 'referral' as const,
        lang,
        title: en ? 'Join CryptoHobo!' : 'Залетай в CryptoHobo!',
        subtitle: en ? `Invite from ${playerName}` : `Приглашение от ${playerName}`,
        code,
        heroValue: `+$${REFERRAL_CONFIG.inviteeRewardCash}`,
        badges: [
          en ? `⚡ +${REFERRAL_CONFIG.inviteeRewardFocus} energy` : `⚡ +${REFERRAL_CONFIG.inviteeRewardFocus} энергии`,
        ],
      };
    };

    if (onOpenSharePreview) {
      onOpenSharePreview({
        kind: 'referral',
        initialLang: state.lang,
        fileName: 'cryptohobo-invite.png',
        startParam: `ref_${code}`,
        renderBlob: (lang, mimeType) => renderInviteShareCardBlob(buildRefCardParams(lang), mimeType),
        buildMeta: (lang) => {
          const en = lang === 'en';
          const fallbackText = buildRefText(lang);
          return {
            title: en ? 'Friend Invite' : 'Приглашение друга',
            caption: stripUrlsForCardCaption(fallbackText),
            fallbackText,
            fallbackUrl: link,
            buttonText: en ? '🎁 Claim Bonus & Play' : '🎁 Забрать бонус и играть',
          };
        },
      });
      return;
    }

    const text = buildRefText(state.lang);
    const refCardParams = buildRefCardParams(state.lang);
    if (telegram.isActive()) {
      const jpgBlob = await renderInviteShareCardBlob(refCardParams, 'image/jpeg');
      const tgRes = await telegram.sharePreparedCard({
        imageBlob: jpgBlob,
        caption: stripUrlsForCardCaption(text),
        buttonText: state.lang === 'en' ? '🎁 Claim Bonus & Play' : '🎁 Забрать бонус и играть',
        startParam: `ref_${code}`,
      });
      if (tgRes === 'shared' || tgRes === 'aborted') return;
    }

    const blob = await renderInviteShareCardBlob(refCardParams, 'image/png');
    const fileRes = await trySharePngCardFile(blob, 'cryptohobo-invite.png', 'CryptoHobo Invite', text);
    if (fileRes === 'shared' || fileRes === 'aborted') return;

    const res = await telegram.shareResult(text, link);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleEquipCosmetic = (cosmeticId: string) =>
    dispatch({ type: 'equipCosmetic', cosmeticId });
  const handleEquipMessageFrame = (frameId: string) =>
    dispatch({ type: 'equipMessageFrame', frameId });
  const handleEquipNameStyle = (styleId: string) =>
    dispatch({ type: 'equipNameStyle', styleId });
  const handleSelectAvatar = (avatar: string) => dispatch({ type: 'equipAvatar', avatar });

  const handleJumpToWhale = (coinId: CoinId) => {
    playSfx('nav');
    updateAndSave((s) => ({
      ...s,
      activeTab: 'market',
      selectedCoin: coinId,
      spotQty: 0,
    }));
  };

  return {
    handleSwitchTab,
    handleSetListingStake,
    handleEnterListing,
    handleSellListing,
    handleSetCopyStake,
    handleSetCopyStopLoss,
    handleStartCopyTrade,
    handleStopCopyTrade,
    handleAnalyzeNews,
    handleSpotTrade,
    handleSetSpotProtection,
    handleStartTradingChallenge,
    handleClaimTradingChallenge,
    handleQuickFirstBuy,
    handleCreateLimitOrder,
    handleCancelLimitOrder,
    handleSetLeverage,
    handleOpenFutures,
    handleCloseFutures,
    handleUpdateFuturesTpSl,
    handleOpenOption,
    handleSetOptionStake,
    handleSetOptionDuration,
    handleApplyP2PServerDelta,
    handleUpdateP2PTrust,
    handleBuyConsumable,
    handleBuyUpgrade,
    handleBuyHousing,
    handleBuyCar,
    handleBuyClothing,
    handleEquipClothing,
    handleMarkStorySeen,
    handleBorrow,
    handleRepay,
    handleSideJob,
    handleSleep,
    handleClaimTask,
    handleClaimWeeklyTask,
    handleClaimSeasonPassTier,
    handleClaimAllSeasonPass,
    handleUseVaultEnergy,
    handleUseVaultAntistress,
    handleUseVaultTicket,
    handleOpenBoostVault,
    handleBuySeasonPassPro,
    handleClaimStreak,
    handleShareProfile,
    handleShareTrade,
    handleBindReferralCode,
    handleClaimInviteeBonus,
    handleClaimInviterReward,
    handleClaimReferralMilestone,
    handleCopyReferralLink,
    handleShareReferralLink,
    handleEquipCosmetic,
    handleEquipMessageFrame,
    handleEquipNameStyle,
    handleSelectAvatar,
    handleJumpToWhale,
  };
}
