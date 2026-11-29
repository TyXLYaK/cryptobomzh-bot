import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  TrendingUp,
  Dices,
  Handshake,
  ShoppingBag,
  Banknote,
  Trophy,
  MessageSquare,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  BANKRUPTCY_DEBT_LIMIT,
  CAREER_TIERS,
  CARS,
  CLOUD_KEY,
  CONSUMABLES,
  COSMETICS,
  DAILY_TASKS,
  DAY_SECONDS,
  HOUSING,
  I18N,
  LEAGUES,
  NEWS_ITEMS,
  NEWS_INTERVAL_SEC,
  P2P_SELLERS,
  SIDE_JOB_MAX_GROSS_ASSETS,
  SLEEP_DURATION_SEC,
  STORAGE_KEY,
  STREAK_REWARDS,
  STREET_EVENTS,
  STREET_EVENT_DURATION_SEC,
  SYNDICATES,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  UPGRADES,
} from './data/gameData';
import type {
  CasinoMode,
  ChartStyle,
  Coin,
  CoinId,
  CrashRoundState,
  GameState,
  MarketTradeTab,
  SeasonMedal,
  SocialSubtab,
  SpotSide,
  TabId,
  TradeHistoryEntry,
} from './types/game';
import {
  canClaimStreakToday,
  canWorkSideJob,
  createCrashRound,
  createInitialCoins,
  createInitialState,
  formatCoinQty,
  formatShortTime,
  formatUsd,
  formatUsdUnit,
  generateSystemScamP2POffers,
  getAvailableBankLoan,
  getAvailableLeverages,
  getCareerProgress,
  getFuturesPnl,
  getLeagueProgress,
  getMaxBankRepay,
  getNetWorth,
  getNextStreakDay,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSlotBetAmount,
  getSpotExecutionPrices,
  getShopBonuses,
  getStatusModifiers,
  getSyndicateLeaderboard,
  getTodayDateKey,
  getUpdatedAvgEntry,
  getUtcDateKey,
  getWhaleWaveState,
  isUserOrderFillable,
  pickSlotOutcome,
  SLOT_SYMBOLS,
  stepCrashRound,
} from './utils/gameEngine';
import { soundFx, type SoundKind } from './utils/soundFx';
import { telegram } from './utils/telegram';
import {
  auth,
  fetchLeaderboard,
  fetchSavedState,
  hasSession,
  queueSync,
  type LeaderRow,
  type SyncPayload,
} from './utils/api';
import { HeaderBar } from './components/HeaderBar';
import { MarketPanel } from './components/MarketPanel';
import { CasinoPanel } from './components/CasinoPanel';
import { P2PPanel } from './components/P2PPanel';
import { ShopPanel } from './components/ShopPanel';
import { MoneyPanel } from './components/MoneyPanel';
import { SocialPanel } from './components/SocialPanel';
import { PortfolioSidebar } from './components/PortfolioSidebar';
import { StreetEventBadge, StreetEventSheet } from './components/StreetEventBanner';
import { NextStepCard } from './components/NextStepCard';
import {
  ChatModal,
  DailyTasksModal,
  GameOverModal,
  HelpModal,
  MobilePortfolioModal,
  ProfileMenuModal,
  SleepOverlay,
  TabTour,
  TutorialModal,
} from './components/Modals';

interface SavedBundle {
  state: Partial<GameState>;
  coins?: Array<{ id: CoinId; price: number; prevPrice: number; history: number[] }>;
  savedAtMs?: number;
}

function hydrateState(parsed: SavedBundle | null): { state: GameState; coins: Coin[] } {
  const baseState = createInitialState();
  const baseCoins = createInitialCoins();
  if (!parsed?.state) return { state: baseState, coins: baseCoins };

  const merged: GameState = {
    ...baseState,
    ...parsed.state,
    holdings: { ...baseState.holdings, ...(parsed.state.holdings || {}) },
    avgEntryPrices: { ...(parsed.state.avgEntryPrices || {}) },
    spotLimitOrders: Array.isArray(parsed.state.spotLimitOrders) ? parsed.state.spotLimitOrders : [],
    tradeHistory: Array.isArray(parsed.state.tradeHistory) ? parsed.state.tradeHistory : [],
    upgrades: { ...baseState.upgrades, ...(parsed.state.upgrades || {}) },
    stats: { ...baseState.stats, ...(parsed.state.stats || {}) },
    dailyStats: { ...baseState.dailyStats, ...(parsed.state.dailyStats || {}) },
    p2pSellerUsedToday: { ...(parsed.state.p2pSellerUsedToday || {}) },
    claimedDailyTaskIds: Array.isArray(parsed.state.claimedDailyTaskIds)
      ? parsed.state.claimedDailyTaskIds
      : [],
    claimedCareerTierIds:
      Array.isArray(parsed.state.claimedCareerTierIds) && parsed.state.claimedCareerTierIds.length
        ? parsed.state.claimedCareerTierIds
        : ['tier_1'],
    userP2pOrders: Array.isArray(parsed.state.userP2pOrders) ? parsed.state.userP2pOrders : [],
    p2pActivityLog: Array.isArray(parsed.state.p2pActivityLog) ? parsed.state.p2pActivityLog : [],
    chatMessages: Array.isArray(parsed.state.chatMessages)
      ? parsed.state.chatMessages
      : baseState.chatMessages,
    newsAnalyzedIds: Array.isArray(parsed.state.newsAnalyzedIds) ? parsed.state.newsAnalyzedIds : [],
    newsHistory: Array.isArray(parsed.state.newsHistory) ? parsed.state.newsHistory : [],
    crashHistory:
      Array.isArray(parsed.state.crashHistory) && parsed.state.crashHistory.length
        ? parsed.state.crashHistory
        : baseState.crashHistory,
    socialSubtab:
      (parsed.state.socialSubtab as string) === 'achievements'
        ? 'medals'
        : parsed.state.socialSubtab === 'syndicates' || parsed.state.socialSubtab === 'medals'
          ? parsed.state.socialSubtab
          : 'top',
    seasonMedals: Array.isArray(parsed.state.seasonMedals) ? parsed.state.seasonMedals : [],
    unlockedCosmetics:
      Array.isArray(parsed.state.unlockedCosmetics) && parsed.state.unlockedCosmetics.length
        ? parsed.state.unlockedCosmetics
        : baseState.unlockedCosmetics,
    equippedCosmeticId: parsed.state.equippedCosmeticId || 'cos_default',
    syndicateId: parsed.state.syndicateId || 'syn_moon',
    customSyndicate: parsed.state.customSyndicate || null,
    dailyTournamentDate: parsed.state.dailyTournamentDate || baseState.dailyTournamentDate,
    dailyTournamentPnl: Number(parsed.state.dailyTournamentPnl) || 0,
    dailyTournamentWins: Number(parsed.state.dailyTournamentWins) || 0,
    activeSeasonNumber: Number(parsed.state.activeSeasonNumber) || baseState.activeSeasonNumber,
    seasonStartNetWorth: Number(parsed.state.seasonStartNetWorth) || baseState.seasonStartNetWorth,
    seasonBonusPoints: Number(parsed.state.seasonBonusPoints) || 0,
    seasonPeakPoints: Number(parsed.state.seasonPeakPoints) || 0,
    spinning: false,
  };

  if (!HOUSING.some((h) => h.id === merged.housingId)) merged.housingId = 'home_box';
  if (!CARS.some((c) => c.id === merged.carId)) merged.carId = 'car_none';

  const mergedCoins = baseCoins.map((c) => {
    const saved = parsed.coins?.find((sc) => sc.id === c.id);
    if (!saved) return c;
    return {
      ...c,
      price: Number(saved.price) || c.price,
      prevPrice: Number(saved.prevPrice) || c.price,
      history: Array.isArray(saved.history) && saved.history.length ? saved.history : c.history,
    };
  });

  return { state: merged, coins: mergedCoins };
}

// The cloud snapshot is for recovery only; client values never create leaderboard scores.
function buildSyncPayload(s: GameState, c: Coin[]): SyncPayload {
  return {
    state: s,
    coins: c.map((x) => ({
      id: x.id,
      price: x.price,
      prevPrice: x.prevPrice,
      history: x.history.slice(-48),
    })),
  };
}

function getTournamentBonusMult(
  state: GameState,
  kind: 'spot' | 'limit' | 'futures',
  coinId: CoinId,
  nowMs: number
): { mult: number; whaleHit: boolean } {
  let mult = 1;
  if (state.syndicateId === 'syn_moon' && kind === 'spot') mult += 0.1;
  else if (state.syndicateId === 'syn_p2p' && kind === 'limit') mult += 0.12;
  else if (state.syndicateId === 'syn_degen' && kind === 'futures') mult += 0.12;
  else if (state.syndicateId === 'syn_custom') mult += 0.12;

  const whale = getWhaleWaveState(nowMs);
  const whaleHit = whale.isActive && whale.coinId === coinId;
  if (whaleHit) {
    mult += 0.2;
    if (state.syndicateId === 'syn_whale') mult += 0.2;
  }
  return { mult, whaleHit };
}

function evaluateAchievements(
  s: GameState,
  coins: Coin[],
  playerName = 'CryptoBum',
  nowMs = Date.now()
): GameState {
  let changed = false;
  const nextUpgrades = { ...s.upgrades };
  ACHIEVEMENTS.forEach((ach) => {
    const key = `ach_${ach.id}`;
    if (!nextUpgrades[key] && ach.check(s, coins)) {
      nextUpgrades[key] = true;
      changed = true;
    }
  });
  let nextState = changed ? { ...s, upgrades: nextUpgrades } : s;

  const nw = getNetWorth(nextState, coins);
  const newlyReached = CAREER_TIERS.filter(
    (tier) => nw >= tier.minNetWorth && !nextState.claimedCareerTierIds.includes(tier.id)
  );
  if (newlyReached.length > 0) {
    const bonusSum = newlyReached.reduce((sum, tr) => sum + tr.bonusCash, 0);
    nextState = {
      ...nextState,
      balance: Number((nextState.balance + bonusSum).toFixed(2)),
      claimedCareerTierIds: [
        ...nextState.claimedCareerTierIds,
        ...newlyReached.map((tr) => tr.id),
      ],
    };
  }

  // Unlock League Cosmetics & track peak season points
  const seasonPts = getSeasonPoints(nextState, nw);
  const nextCosmetics = [...nextState.unlockedCosmetics];
  let cosChanged = false;
  LEAGUES.forEach((lg) => {
    if (seasonPts >= lg.minSeasonPoints && lg.cosmeticId && !nextCosmetics.includes(lg.cosmeticId)) {
      nextCosmetics.push(lg.cosmeticId);
      cosChanged = true;
    }
  });
  if (cosChanged || seasonPts > nextState.seasonPeakPoints) {
    nextState = {
      ...nextState,
      unlockedCosmetics: nextCosmetics,
      seasonPeakPoints: Math.max(nextState.seasonPeakPoints, seasonPts),
    };
  }

  // Automatic Season Rollover (21-day cycle)
  const seasonClock = getSeasonClockState(nowMs);
  if (seasonClock.seasonNumber > nextState.activeSeasonNumber) {
    const finalBoard = getSeasonLeaderboard(nextState, nw, playerName, nowMs - 1000);
    const rank = Math.max(1, finalBoard.findIndex((r) => r.isPlayer) + 1);
    const league = getLeagueProgress(seasonPts).current;
    const endedNum = nextState.activeSeasonNumber;
    const medalIcon = rank === 1 ? '🥇' : rank <= 3 ? '🥈' : league.icon;
    const newMedal: SeasonMedal = {
      id: `medal_s${endedNum}`,
      season: endedNum,
      rank,
      leagueId: league.id,
      icon: medalIcon,
      ruTitle:
        rank === 1
          ? `Чемпион Сезона #${endedNum}`
          : rank <= 3
            ? `Призёр Сезона #${endedNum}`
            : `Участник Сезона #${endedNum}`,
      enTitle:
        rank === 1
          ? `Season #${endedNum} Champion`
          : rank <= 3
            ? `Season #${endedNum} Top 3`
            : `Season #${endedNum} Finisher`,
      points: seasonPts,
      earnedAt: getTodayDateKey(new Date(nowMs)),
    };
    const updatedCosmetics = [...nextState.unlockedCosmetics];
    if (rank === 1 && !updatedCosmetics.includes('cos_legend')) updatedCosmetics.push('cos_legend');
    else if (rank <= 3 && !updatedCosmetics.includes('cos_gold')) updatedCosmetics.push('cos_gold');

    nextState = {
      ...nextState,
      balance: Number((nextState.balance + league.endCashReward).toFixed(2)),
      seasonMedals: [newMedal, ...nextState.seasonMedals].slice(0, 20),
      unlockedCosmetics: updatedCosmetics,
      activeSeasonNumber: seasonClock.seasonNumber,
      seasonStartNetWorth: nw,
      seasonBonusPoints: 0,
      seasonPeakPoints: 0,
    };
  }

  // Daily UTC Syndicate Tournament Rollover
  const utcToday = getUtcDateKey(nowMs);
  if (utcToday !== nextState.dailyTournamentDate) {
    const synBoard = getSyndicateLeaderboard(nextState, nowMs - 1000);
    const synRank = Math.max(1, synBoard.findIndex((r) => r.isPlayerSyndicate) + 1);
    const participated = Math.abs(nextState.dailyTournamentPnl) > 0;
    const dailyPrize = participated ? (synRank === 1 ? 120 : synRank === 2 ? 75 : synRank === 3 ? 40 : 0) : 0;
    nextState = {
      ...nextState,
      balance: Number((nextState.balance + dailyPrize).toFixed(2)),
      dailyTournamentDate: utcToday,
      dailyTournamentPnl: 0,
      dailyTournamentWins: nextState.dailyTournamentWins + (participated && synRank === 1 ? 1 : 0),
    };
  }

  return nextState;
}

export default function App() {
  const initialData = useRef<{ state: GameState; coins: Coin[] } | null>(null);
  if (!initialData.current) {
    let parsed: SavedBundle | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) parsed = JSON.parse(raw) as SavedBundle;
    } catch {
      parsed = null;
    }
    initialData.current = hydrateState(parsed);
  }

  const [state, setState] = useState<GameState>(initialData.current.state);
  const [coins, setCoins] = useState<Coin[]>(initialData.current.coins);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [crashRound, setCrashRound] = useState<CrashRoundState>(() =>
    createCrashRound(Math.floor(Date.now() / 15000), Date.now())
  );
  const [reels, setReels] = useState<[string, string, string]>(['🍒', '🍋', '💎']);
  const [reelWin, setReelWin] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [streetEventOpen, setStreetEventOpen] = useState(false);
  const [liveTop, setLiveTop] = useState<LeaderRow[] | null>(null);

  const stateRef = useRef(state);
  const coinsRef = useRef(coins);
  const crashRef = useRef(crashRound);
  const modalOpenRef = useRef({ portfolioOpen, chatOpen, profileOpen, dailyOpen, helpOpen, streetEventOpen });
  const toastTimerRef = useRef<number | null>(null);
  const slotIntervalRef = useRef<number | null>(null);
  const slotTimeoutRef = useRef<number | null>(null);
  const lastCrashTickStepRef = useRef(0);
  const lastCrashPhaseRef = useRef(crashRound.phase);

  stateRef.current = state;
  coinsRef.current = coins;
  crashRef.current = crashRound;
  modalOpenRef.current = { portfolioOpen, chatOpen, profileOpen, dailyOpen, helpOpen, streetEventOpen };

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const playSfx = useCallback((kind: SoundKind, extra?: { mult?: number }) => {
    soundFx.play(kind, stateRef.current.soundEnabled, extra);
  }, []);

  const persist = useCallback((nextState: GameState, nextCoins: Coin[]) => {
    try {
      const bundle: SavedBundle = {
        state: nextState,
        savedAtMs: Date.now(),
        coins: nextCoins.map((c) => ({
          id: c.id,
          price: c.price,
          prevPrice: c.prevPrice,
          history: c.history.slice(-48),
        })),
      };
      const serialized = JSON.stringify(bundle);
      localStorage.setItem(STORAGE_KEY, serialized);
      telegram.saveCloud(CLOUD_KEY, serialized);
      queueSync(buildSyncPayload(nextState, nextCoins));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  // Telegram Init & CloudStorage Hydration
  useEffect(() => {
    telegram.init(() => {
      const mOpen = modalOpenRef.current;
      if (mOpen.streetEventOpen) setStreetEventOpen(false);
      else if (mOpen.dailyOpen) setDailyOpen(false);
      else if (mOpen.profileOpen) setProfileOpen(false);
      else if (mOpen.portfolioOpen) setPortfolioOpen(false);
      else if (mOpen.chatOpen) setChatOpen(false);
      else if (mOpen.helpOpen) setHelpOpen(false);
      else if (stateRef.current.activeTab !== 'market') {
        setState((prev) => ({ ...prev, activeTab: 'market' }));
      }
    });

    void telegram.loadCloud(CLOUD_KEY).then(async (cloudRaw) => {
      if (cloudRaw) {
        try {
          const localRaw = localStorage.getItem(STORAGE_KEY);
          if (!localRaw) {
            const parsed = JSON.parse(cloudRaw) as SavedBundle;
            const hydrated = hydrateState(parsed);
            setState(hydrated.state);
            setCoins(hydrated.coins);
          }
        } catch {
          // Ignore invalid cloud snapshot
        }
      }

      // Refresh the cloud save only when it is newer than the local snapshot.
      const authenticated = await auth(telegram.getInitData(), telegram.getUserInfo()?.displayName);
      if (!authenticated && !hasSession()) return;
      const remote = await fetchSavedState();
      let localSavedAtMs = 0;
      try {
        const localRaw = localStorage.getItem(STORAGE_KEY);
        if (localRaw) localSavedAtMs = Number((JSON.parse(localRaw) as SavedBundle).savedAtMs) || 0;
      } catch {
        localSavedAtMs = 0;
      }

      const remoteSavedAtMs = remote ? Date.parse(remote.updated_at) || 0 : 0;
      if (remote && remoteSavedAtMs > localSavedAtMs) {
        const hydrated = hydrateState({
          state: remote.state as Partial<GameState>,
          coins: remote.coins,
        });
        setState(hydrated.state);
        setCoins(hydrated.coins);
        persist(hydrated.state, hydrated.coins);
      } else {
        queueSync(buildSyncPayload(stateRef.current, coinsRef.current));
      }
    });

    const unlockAudio = () => soundFx.ensureContext();
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => {
      telegram.cleanup();
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      if (slotTimeoutRef.current) window.clearTimeout(slotTimeoutRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Реальный лидерборд: опрашиваем сервер, пока открыта вкладка «Сезон».
  useEffect(() => {
    if (state.activeTab !== 'social' || state.socialSubtab !== 'top') return;
    let cancelled = false;
    const load = async () => {
      const season = getSeasonClockState(Date.now()).seasonNumber;
      const rows = await fetchLeaderboard(season, 25);
      if (!cancelled && rows) setLiveTop(rows);
    };
    void load();
    const id = window.setInterval(load, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab]);

  useEffect(() => {
    const anyModal =
      !state.tutorialDone ||
      helpOpen ||
      profileOpen ||
      dailyOpen ||
      chatOpen ||
      portfolioOpen ||
      streetEventOpen;
    telegram.syncBackButton(anyModal || state.activeTab !== 'market');
  }, [
    state.tutorialDone,
    state.activeTab,
    helpOpen,
    profileOpen,
    dailyOpen,
    chatOpen,
    portfolioOpen,
    streetEventOpen,
  ]);

  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  // Close the street-event sheet automatically once the event expires/is resolved
  useEffect(() => {
    if (!state.activeStreetEvent && streetEventOpen) setStreetEventOpen(false);
  }, [state.activeStreetEvent, streetEventOpen]);

  // 1-second simulation tick (day cycle, rent, debt interest, sleep, price ticks, P2P auto-matching)
  useEffect(() => {
    const id = window.setInterval(() => {
      const tickNowMs = Date.now();
      setNowMs(tickNowMs);
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      let nextCoins = coinsRef.current;
      const shouldTickPrices = prevS.daySecLeft % 2 === 0;
      const nextNewsSec = prevS.newsSecLeft - 1;
      let nextNewsIdx = prevS.newsIndex;
      let nextNewsHistory = prevS.newsHistory;

      // Rotate news if expired
      let newsChanged = false;
      if (nextNewsSec <= 0) {
        newsChanged = true;
        const prevItem = NEWS_ITEMS[prevS.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
        nextNewsIdx = (prevS.newsIndex + 1) % NEWS_ITEMS.length;
        nextNewsHistory = [
          {
            day: prevS.day,
            text: prevS.lang === 'en' ? prevItem.en : prevItem.ru,
          },
          ...prevS.newsHistory,
        ].slice(0, 10);
      }

      if (shouldTickPrices || newsChanged) {
        const activeNews = NEWS_ITEMS[nextNewsIdx % NEWS_ITEMS.length];
        const whale = getWhaleWaveState(tickNowMs);
        nextCoins = nextCoins.map((c) => {
          const floor = c.id === 'PEPE' ? 0.0001 : 0.5;
          const newsEffect = activeNews?.effects?.[c.id] || 0;
          const impulse = newsChanged ? newsEffect : newsEffect * 0.12;
          const isWhaleCoin = whale.isActive && whale.coinId === c.id;
          const volMult = isWhaleCoin ? 1.55 : 1;
          const whaleDrift = isWhaleCoin ? (whale.direction === 'pump' ? 0.009 : -0.009) : 0;
          const randomStep = shouldTickPrices ? (Math.random() - 0.5) * c.vol * volMult : 0;
          const nextPrice = Math.max(
            floor,
            Number((c.price * (1 + randomStep + impulse + whaleDrift)).toFixed(c.price < 1 ? 6 : 2))
          );
          const hist = [...c.history, nextPrice].slice(-48);
          return { ...c, prevPrice: c.price, price: nextPrice, history: hist };
        });
        setCoins(nextCoins);
      }

      let s: GameState = {
        ...prevS,
        newsSecLeft: nextNewsSec <= 0 ? NEWS_INTERVAL_SEC : nextNewsSec,
        newsIndex: nextNewsIdx,
        newsHistory: nextNewsHistory,
      };

      // Sleep countdown
      if (s.sleepSecLeft > 0) {
        const nextSleep = s.sleepSecLeft - 1;
        if (nextSleep <= 0) {
          const sb = getShopBonuses(s);
          const focusGain = 45 + sb.sleepFocusBonus;
          const stressRelief = 25 + sb.sleepStressRelief;
          s = {
            ...s,
            sleepSecLeft: 0,
            focus: Math.min(100, s.focus + focusGain),
            stress: Math.max(0, s.stress - stressRelief),
          };
          playSfx('win');
          notify(
            s.lang === 'en'
              ? `Awake! ⚡ +${focusGain}% · 🧠 -${stressRelief}%`
              : `Проснулся! ⚡ +${focusGain}% · 🧠 -${stressRelief}%`
          );
        } else {
          s = { ...s, sleepSecLeft: nextSleep };
        }
      }

      // Spot Limit Orders matching
      if (s.spotLimitOrders.length > 0) {
        const remainingLimits = [];
        let limitCashDelta = 0;
        const nextHoldings = { ...s.holdings };
        const nextAvg = { ...s.avgEntryPrices };
        const newTradeLogs = [...s.tradeHistory];
        let limitFilled = 0;

        for (const ord of s.spotLimitOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          const triggered =
            ord.side === 'buy' ? coin.price <= ord.targetPrice : coin.price >= ord.targetPrice;
          if (triggered) {
            limitFilled += 1;
            const fillPrice = coin.price;
            if (ord.side === 'buy') {
              const actualSpend = Number((ord.qty * fillPrice).toFixed(2));
              const refund = Math.max(0, Number((ord.lockedUsd - actualSpend).toFixed(2)));
              limitCashDelta += refund;
              const prevQty = Number(nextHoldings[ord.coinId] || 0);
              nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], ord.qty, fillPrice);
              nextHoldings[ord.coinId] = Number((prevQty + ord.qty).toFixed(6));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'buy',
                coinId: ord.coinId,
                qty: ord.qty,
                price: fillPrice,
                pnlUsd: null,
                day: s.day,
                time: formatShortTime(),
              });
            } else {
              const proceeds = Number((ord.qty * fillPrice).toFixed(2));
              limitCashDelta += proceeds;
              const avgCost = nextAvg[ord.coinId] ?? fillPrice;
              const realizedPnl = Number((proceeds - ord.qty * avgCost).toFixed(2));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'sell',
                coinId: ord.coinId,
                qty: ord.qty,
                price: fillPrice,
                pnlUsd: realizedPnl,
                day: s.day,
                time: formatShortTime(),
              });
            }
          } else {
            remainingLimits.push(ord);
          }
        }

        if (limitFilled > 0) {
          let extraTourneyPnl = 0;
          let extraSeasonPts = 0;
          const nextUnlocked = [...s.unlockedCosmetics];
          for (let i = 0; i < limitFilled; i++) {
            const entry = newTradeLogs[i];
            if (entry) {
              const tInfo = getTournamentBonusMult(s, 'limit', entry.coinId, tickNowMs);
              if (tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
              if (typeof entry.pnlUsd === 'number') {
                extraTourneyPnl += entry.pnlUsd * tInfo.mult;
                if (entry.pnlUsd > 0) extraSeasonPts += Math.round(entry.pnlUsd * 0.5);
              }
            }
          }
          s = {
            ...s,
            balance: Number((s.balance + limitCashDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            spotLimitOrders: remainingLimits,
            tradeHistory: newTradeLogs.slice(0, 30),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + extraTourneyPnl).toFixed(2)),
            seasonBonusPoints: s.seasonBonusPoints + extraSeasonPts,
            dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + limitFilled },
            stats: { ...s.stats, tradesCount: s.stats.tradesCount + limitFilled },
          };
          playSfx('win');
          notify(s.lang === 'en' ? 'Limit order filled!' : 'Лимитный ордер исполнен!');
        }
      }

      // Futures TP / SL / Liquidation check
      if (s.futuresPos) {
        const pnl = getFuturesPnl(s.futuresPos, nextCoins);
        const roePct = (pnl / s.futuresPos.margin) * 100;
        let closeReason: string | null = null;
        if (roePct <= -95) {
          closeReason = s.lang === 'en' ? 'Position liquidated!' : 'Позиция ликвидирована!';
        } else if (s.futuresPos.tpPct && roePct >= s.futuresPos.tpPct) {
          closeReason = `TP (+${s.futuresPos.tpPct}%)`;
        } else if (s.futuresPos.slPct && roePct <= -s.futuresPos.slPct) {
          closeReason = `SL (-${s.futuresPos.slPct}%)`;
        }
        if (closeReason) {
          const closedPos = s.futuresPos;
          const coin = nextCoins.find((c) => c.id === closedPos.coinId) || nextCoins[0];
          const returned = Math.max(0, closedPos.margin + pnl);
          const stressDelta = pnl > 0 ? -3 : pnl < 0 ? 3 : 0;
          const tInfo = getTournamentBonusMult(s, 'futures', closedPos.coinId, tickNowMs);
          const nextUnlocked = [...s.unlockedCosmetics];
          if (tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
          s = {
            ...s,
            balance: Number((s.balance + returned).toFixed(2)),
            futuresPos: null,
            stress: Math.max(0, Math.min(100, s.stress + stressDelta)),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + pnl * tInfo.mult).toFixed(2)),
            seasonBonusPoints: s.seasonBonusPoints + (pnl > 0 ? Math.round(pnl * 0.5) : 0),
            tradeHistory: [
              {
                id: `tf_${Date.now()}`,
                kind: 'futures' as const,
                side: closedPos.side,
                coinId: closedPos.coinId,
                qty: closedPos.margin,
                price: coin.price,
                leverage: closedPos.leverage,
                pnlUsd: pnl,
                day: s.day,
                time: formatShortTime(),
              },
              ...s.tradeHistory,
            ].slice(0, 30),
          };
          playSfx(pnl >= 0 ? 'win' : 'loss');
          notify(closeReason);
        }
      }

      // Auto-match user P2P orders when timer elapsed AND price is near market
      if (s.userP2pOrders.length > 0) {
        const now = Date.now();
        const remainingOrders = [];
        let balanceDelta = 0;
        const holdingDeltas: Partial<Record<CoinId, number>> = {};
        const nextAvg = { ...s.avgEntryPrices };
        let filledCount = 0;
        const newLogs = [...s.p2pActivityLog];

        for (const ord of s.userP2pOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          if (now >= ord.fillAtMs && isUserOrderFillable(ord.side, ord.rate, coin.price)) {
            filledCount += 1;
            if (ord.side === 'buy') {
              const prevQty = Number(s.holdings[ord.coinId] || 0) + (holdingDeltas[ord.coinId] || 0);
              nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], ord.qty, ord.rate);
              holdingDeltas[ord.coinId] = (holdingDeltas[ord.coinId] || 0) + ord.qty;
              newLogs.unshift({
                day: s.day,
                text: `✅ P2P: +${formatCoinQty(ord.qty, coin.id)} ${coin.name} (${ord.method})`,
              });
            } else {
              const payout = Number((ord.qty * ord.rate).toFixed(2));
              balanceDelta += payout;
              newLogs.unshift({
                day: s.day,
                text: `✅ P2P: ${formatCoinQty(ord.qty, coin.id)} ${coin.name} → +${formatUsd(payout)}`,
              });
            }
          } else {
            remainingOrders.push(ord);
          }
        }

        if (filledCount > 0) {
          const nextHoldings = { ...s.holdings };
          (Object.keys(holdingDeltas) as CoinId[]).forEach((cid) => {
            nextHoldings[cid] = Number((nextHoldings[cid] + (holdingDeltas[cid] || 0)).toFixed(6));
          });
          s = {
            ...s,
            balance: Number((s.balance + balanceDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            userP2pOrders: remainingOrders,
            p2pActivityLog: newLogs.slice(0, 20),
            dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + filledCount },
            stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + filledCount },
          };
          playSfx('win');
          notify(s.lang === 'en' ? 'P2P order matched!' : 'P2P-ордер исполнен по рынку!');
        }
      }

      // Urgent Street Events scheduler
      const nowMs = Date.now();
      if (s.activeStreetEvent && nowMs >= s.activeStreetEvent.expiresAtMs) {
        s = { ...s, activeStreetEvent: null };
      } else if (!s.activeStreetEvent && s.tutorialDone && s.sleepSecLeft <= 0 && !s.gameOverReason) {
        const nextEvSec = s.nextStreetEventInSec - 1;
        if (nextEvSec <= 0) {
          const picked = STREET_EVENTS[Math.floor(Math.random() * STREET_EVENTS.length)];
          s = {
            ...s,
            activeStreetEvent: {
              eventId: picked.id,
              expiresAtMs: nowMs + STREET_EVENT_DURATION_SEC * 1000,
            },
            nextStreetEventInSec: 55 + Math.floor(Math.random() * 35),
          };
          playSfx('chat');
          notify(
            s.lang === 'en' ? '⚡ Street event! Tap the badge' : '⚡ Уличное событие! Жми бейдж'
          );
        } else {
          s = { ...s, nextStreetEventInSec: nextEvSec };
        }
      }

      // Advance Day
      const nextDaySec = s.daySecLeft - 1;
      if (nextDaySec <= 0) {
        const sb = getShopBonuses(s);
        let nextDebt = s.debt > 0 ? Number((s.debt * 1.05).toFixed(2)) : 0;
        let nextBalance = s.balance;
        let nextRent = s.rentDaysLeft - 1;

        if (nextRent <= 0) {
          nextRent = 7;
          const rentCost = 60;
          if (nextBalance >= rentCost) {
            nextBalance = Number((nextBalance - rentCost).toFixed(2));
            notify(
              s.lang === 'en'
                ? `Weekly rent paid: -$${rentCost}`
                : `Оплачена аренда за неделю: -$${rentCost}`
            );
          } else {
            nextDebt = Number((nextDebt + rentCost).toFixed(2));
            notify(
              s.lang === 'en'
                ? `Rent added to debt: +$${rentCost}`
                : `Аренда ушла в долг: +$${rentCost}`
            );
          }
        }

        s = {
          ...s,
          day: s.day + 1,
          daySecLeft: DAY_SECONDS,
          sleptToday: false,
          sleepSecLeft: 0,
          rentDaysLeft: nextRent,
          balance: nextBalance,
          debt: nextDebt,
          focus: Math.min(100, s.focus + 15 + sb.dayFocusBonus),
          stress: Math.max(0, s.stress - (5 + sb.dayStressRelief)),
          dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0 },
          claimedDailyTaskIds: [],
          p2pSellerUsedToday: {},
        };
        playSfx('win');
      } else {
        s = { ...s, daySecLeft: nextDaySec };
      }

      // Track peak net worth & bankruptcy trigger
      const nw = getNetWorth(s, nextCoins);
      if (nw > s.peakNetWorth) s = { ...s, peakNetWorth: nw };
      if (s.debt >= BANKRUPTCY_DEBT_LIMIT) {
        s = { ...s, gameOverReason: 'bankruptcy' };
        playSfx('loss');
      }

      const pName =
        telegram.getUserInfo()?.displayName || (s.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');
      const prevSeasonNum = s.activeSeasonNumber;
      s = evaluateAchievements(s, nextCoins, pName, tickNowMs);
      if (s.activeSeasonNumber > prevSeasonNum) {
        notify(I18N[s.lang].seasonRolloverMsg);
      }
      setState(s);
      if (s.daySecLeft % 5 === 0 || s.gameOverReason) {
        persist(s, nextCoins);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx]);

  // 50ms Crash Loop (smooth sequential round progression without 26s truncation)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const prevRound = crashRef.current;
      const nextRound = stepCrashRound(prevRound, now);
      setCrashRound(nextRound);

      const s = stateRef.current;
      if (s.gameOverReason) return;
      const inCrashTab = s.activeTab === 'casino' && s.casinoMode === 'crash';

      if (nextRound.phase !== lastCrashPhaseRef.current) {
        lastCrashPhaseRef.current = nextRound.phase;

        if (nextRound.phase === 'flying') {
          lastCrashTickStepRef.current = 0;
          if (inCrashTab) playSfx('crash_launch');
        } else if (nextRound.phase === 'crashed') {
          const hasLostBet =
            s.crashBet && s.crashBet.roundId === nextRound.roundId && !s.crashBet.cashedOut;
          if (hasLostBet && s.crashBet) {
            const lostStake = s.crashBet.stake;
            const stressGain = Math.max(2, getStatusModifiers(s).casinoLossStress || 2);
            const updated: GameState = {
              ...s,
              stress: Math.min(100, Number((s.stress + stressGain).toFixed(1))),
              crashBet: null,
              crashLastSettledRoundId: nextRound.roundId,
              crashHistory: [nextRound.crashPoint, ...s.crashHistory].slice(0, 10),
            };
            setState(updated);
            persist(updated, coinsRef.current);
            playSfx('crash_dump');
            notify(
              s.lang === 'en'
                ? `Crashed at ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
                : `Обвал на ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
            );
          } else {
            if (inCrashTab) playSfx('crash_dump');
            setState((prev) => ({
              ...prev,
              crashBet: prev.crashBet && prev.crashBet.cashedOut ? null : prev.crashBet,
              crashLastSettledRoundId: nextRound.roundId,
              crashHistory: [nextRound.crashPoint, ...prev.crashHistory].slice(0, 10),
            }));
          }
        }
      } else if (nextRound.phase === 'flying' && inCrashTab) {
        const tickStep = Math.floor(Math.max(1.0, nextRound.multiplier) * 4);
        if (tickStep > lastCrashTickStepRef.current) {
          lastCrashTickStepRef.current = tickStep;
          playSfx('crash_tick', { mult: nextRound.multiplier });
        }
      }
    }, 50);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx]);

  const playerName =
    telegram.getUserInfo()?.displayName || (state.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');

  const updateAndSave = (updater: (prev: GameState) => GameState, nextCoins = coinsRef.current) => {
    const tickNow = Date.now();
    setState((prev) => {
      const updated = evaluateAchievements(updater(prev), nextCoins, playerName, tickNow);
      const nw = getNetWorth(updated, nextCoins);
      const finalState = nw > updated.peakNetWorth ? { ...updated, peakNetWorth: nw } : updated;
      persist(finalState, nextCoins);
      return finalState;
    });
  };

  // Handlers
  const handleSwitchTab = (tab: TabId) => {
    if (state.activeTab !== tab) playSfx('click');
    updateAndSave((s) => ({ ...s, activeTab: tab }));
  };

  const handleAnalyzeNews = () => {
    const newsItem = NEWS_ITEMS[state.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
    const news = newsItem.id;
    if (state.newsAnalyzedIds.includes(news)) {
      playSfx('click');
      return;
    }
    if (state.balance < 15) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('trade');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - 15).toFixed(2)),
      newsAnalyzedIds: [...s.newsAnalyzedIds, news],
    }));
    notify(state.lang === 'en' ? 'Impact unlocked' : 'Разбор новости открыт');
  };

  const handleSpotTrade = (side: SpotSide, qty: number) => {
    const coin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    const m = getStatusModifiers(state);
    const executionPrices = getSpotExecutionPrices(coin.price, m.spotSlipRate);
    if (!Number.isFinite(qty) || qty <= 0) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Set coin amount' : 'Задай количество монет');
      return;
    }
    if (side === 'buy') {
      const effectivePrice = executionPrices.buyPrice;
      const spend = Number((qty * effectivePrice).toFixed(2));
      if (spend <= 0 || spend > state.balance + 0.01) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      const cappedSpend = Math.min(state.balance, spend);
      const boughtQty = Number((cappedSpend / effectivePrice).toFixed(6));
      playSfx('trade');
      updateAndSave((s) => {
        const prevQty = Number(s.holdings[coin.id] || 0);
        const nextAvg = getUpdatedAvgEntry(prevQty, s.avgEntryPrices[coin.id], boughtQty, effectivePrice);
        const tInfo = getTournamentBonusMult(s, 'spot', coin.id, Date.now());
        const nextUnlocked = [...s.unlockedCosmetics];
        if (tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
        return {
          ...s,
          balance: Number((s.balance - cappedSpend).toFixed(2)),
          holdings: {
            ...s.holdings,
            [coin.id]: Number((prevQty + boughtQty).toFixed(6)),
          },
          avgEntryPrices: { ...s.avgEntryPrices, [coin.id]: nextAvg },
          unlockedCosmetics: nextUnlocked,
          tradeHistory: [
            {
              id: `ts_${Date.now()}`,
              kind: 'spot' as const,
              side: 'buy' as const,
              coinId: coin.id,
              qty: boughtQty,
              price: effectivePrice,
              pnlUsd: null,
              day: s.day,
              time: formatShortTime(),
            },
            ...s.tradeHistory,
          ].slice(0, 30),
          stress: m.severeStress ? Math.min(100, s.stress + 2) : s.stress,
          dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + 1 },
          stats: { ...s.stats, tradesCount: s.stats.tradesCount + 1 },
        };
      });
      notify(`${I18N[state.lang].p2pBuy} ${formatCoinQty(boughtQty, coin.id)} ${coin.name}`);
    } else {
      const owned = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(owned, qty);
      if (sellQty <= 0) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      const fillPrice = executionPrices.sellPrice;
      const proceeds = Number((sellQty * fillPrice).toFixed(2));
      const avgCost = state.avgEntryPrices[coin.id] ?? coin.price;
      const realizedPnl = Number((proceeds - sellQty * avgCost).toFixed(2));
      playSfx('trade');
      updateAndSave((s) => {
        const remQty = Math.max(0, Number((owned - sellQty).toFixed(6)));
        const nextAvg = { ...s.avgEntryPrices };
        if (remQty <= 0) delete nextAvg[coin.id];
        const tInfo = getTournamentBonusMult(s, 'spot', coin.id, Date.now());
        const nextUnlocked = [...s.unlockedCosmetics];
        if (tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
        return {
          ...s,
          holdings: {
            ...s.holdings,
            [coin.id]: remQty,
          },
          avgEntryPrices: nextAvg,
          balance: Number((s.balance + proceeds).toFixed(2)),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: Number((s.dailyTournamentPnl + realizedPnl * tInfo.mult).toFixed(2)),
          seasonBonusPoints: s.seasonBonusPoints + (realizedPnl > 0 ? Math.round(realizedPnl * 0.5) : 0),
          tradeHistory: [
            {
              id: `ts_${Date.now()}`,
              kind: 'spot' as const,
              side: 'sell' as const,
              coinId: coin.id,
              qty: sellQty,
              price: fillPrice,
              pnlUsd: realizedPnl,
              day: s.day,
              time: formatShortTime(),
            },
            ...s.tradeHistory,
          ].slice(0, 30),
          stress: proceeds > 0 ? Math.max(0, s.stress - 2) : s.stress,
          dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + 1 },
          stats: { ...s.stats, tradesCount: s.stats.tradesCount + 1 },
        };
      });
      notify(
        `${I18N[state.lang].p2pSell} ${formatCoinQty(sellQty, coin.id)} ${coin.name} (${realizedPnl >= 0 ? '+' : ''}${formatUsd(realizedPnl)})`
      );
    }
  };

  const handleCreateLimitOrder = (side: SpotSide, qty: number, targetPrice: number) => {
    const coin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(targetPrice) || targetPrice <= 0) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Set valid qty and target price' : 'Укажи количество и целевую цену');
      return;
    }
    const cleanQty = Number(qty.toFixed(6));
    const cleanPrice = Number(targetPrice.toFixed(coin.price < 1 ? 6 : 2));
    if (side === 'buy') {
      const lockUsd = Number((cleanQty * cleanPrice).toFixed(2));
      if (lockUsd <= 0 || lockUsd > state.balance + 0.01) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      const cappedLock = Math.min(state.balance, lockUsd);
      playSfx('trade');
      updateAndSave((s) => ({
        ...s,
        balance: Number((s.balance - cappedLock).toFixed(2)),
        spotLimitOrders: [
          {
            id: `lim_${Date.now()}`,
            side: 'buy',
            coinId: coin.id,
            qty: cleanQty,
            targetPrice: cleanPrice,
            lockedUsd: cappedLock,
            lockedCoinQty: 0,
            createdAtMs: Date.now(),
          },
          ...s.spotLimitOrders,
        ],
      }));
    } else {
      const held = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(held, cleanQty);
      if (sellQty <= 0) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      playSfx('trade');
      updateAndSave((s) => ({
        ...s,
        holdings: {
          ...s.holdings,
          [coin.id]: Math.max(0, Number((held - sellQty).toFixed(6))),
        },
        spotLimitOrders: [
          {
            id: `lim_${Date.now()}`,
            side: 'sell',
            coinId: coin.id,
            qty: sellQty,
            targetPrice: cleanPrice,
            lockedUsd: 0,
            lockedCoinQty: sellQty,
            createdAtMs: Date.now(),
          },
          ...s.spotLimitOrders,
        ],
      }));
    }
    notify(state.lang === 'en' ? 'Limit order placed' : 'Лимитный ордер размещён');
  };

  const handleCancelLimitOrder = (orderId: string) => {
    const ord = state.spotLimitOrders.find((o) => o.id === orderId);
    if (!ord) return;
    playSfx('click');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance + ord.lockedUsd).toFixed(2)),
      holdings: {
        ...s.holdings,
        [ord.coinId]: Number(((s.holdings[ord.coinId] || 0) + ord.lockedCoinQty).toFixed(6)),
      },
      spotLimitOrders: s.spotLimitOrders.filter((o) => o.id !== orderId),
    }));
    notify(state.lang === 'en' ? 'Limit order cancelled' : 'Лимитный ордер отменён');
  };

  const handleSetLeverage = (lev: number) => {
    const allowed = getAvailableLeverages(state.day, getNetWorth(state, coins));
    if (!allowed.includes(lev)) {
      playSfx('loss');
      notify(
        lev >= 50
          ? state.lang === 'en'
            ? 'x50 unlocks on day 7 or $2,500+ net worth'
            : 'x50 открывается с 7-го дня или капитала $2,500+'
          : state.lang === 'en'
            ? 'x25 unlocks on day 3 or $800+ net worth'
            : 'x25 открывается с 3-го дня или капитала $800+'
      );
      return;
    }
    playSfx('click');
    updateAndSave((s) => ({ ...s, leverage: lev }));
  };

  const handleOpenFutures = (
    side: 'long' | 'short',
    margin: number,
    tpPct: number | null,
    slPct: number | null
  ) => {
    if (state.futuresPos) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Close active position first' : 'Сначала закрой активную позицию');
      return;
    }
    const lev = state.leverage;
    if (!margin || margin < 10 || margin > state.balance) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    const maxMarginByLev = lev >= 50 ? state.balance * 0.25 : lev >= 25 ? state.balance * 0.35 : state.balance;
    if (margin > maxMarginByLev + 0.01) {
      playSfx('loss');
      notify(
        state.lang === 'en'
          ? `High leverage limit: max margin $${maxMarginByLev.toFixed(0)} at x${lev}`
          : `Лимит высокого плеча: макс. маржа $${maxMarginByLev.toFixed(0)} при x${lev}`
      );
      return;
    }
    const coin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    const m = getStatusModifiers(state);
    const addedStress = m.getFuturesOpenStress(lev);
    playSfx('trade');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - margin).toFixed(2)),
      stress: Math.min(100, s.stress + addedStress),
      focus: m.exhaustedFocus ? Math.max(0, s.focus - 2) : s.focus,
      futuresPos: {
        coinId: coin.id,
        side,
        entryPrice: coin.price,
        margin,
        leverage: lev,
        tpPct,
        slPct,
      },
      dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + 1 },
      stats: {
        ...s.stats,
        tradesCount: s.stats.tradesCount + 1,
        futuresOpened: s.stats.futuresOpened + 1,
      },
    }));
    notify(`${side === 'long' ? 'LONG' : 'SHORT'} ${coin.name} x${lev}`);
  };

  const handleCloseFutures = () => {
    const pos = state.futuresPos;
    if (!pos) return;
    const coin = coins.find((c) => c.id === pos.coinId) || coins[0];
    const pnl = getFuturesPnl(pos, coins);
    const stressDelta = pnl > 0 ? -3 : pnl < 0 ? 3 : 0;
    playSfx(pnl >= 0 ? 'win' : 'loss');
    updateAndSave((s) => {
      const tInfo = getTournamentBonusMult(s, 'futures', pos.coinId, Date.now());
      const nextUnlocked = [...s.unlockedCosmetics];
      if (tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      return {
        ...s,
        balance: Number((s.balance + Math.max(0, pos.margin + pnl)).toFixed(2)),
        futuresPos: null,
        stress: Math.max(0, Math.min(100, s.stress + stressDelta)),
        unlockedCosmetics: nextUnlocked,
        dailyTournamentPnl: Number((s.dailyTournamentPnl + pnl * tInfo.mult).toFixed(2)),
        seasonBonusPoints: s.seasonBonusPoints + (pnl > 0 ? Math.round(pnl * 0.5) : 0),
        tradeHistory: [
          {
            id: `tf_${Date.now()}`,
            kind: 'futures' as const,
            side: pos.side,
            coinId: pos.coinId,
            qty: pos.margin,
            price: coin.price,
            leverage: pos.leverage,
            pnlUsd: pnl,
            day: s.day,
            time: formatShortTime(),
          },
          ...s.tradeHistory,
        ].slice(0, 30),
      };
    });
    notify(`PnL: ${pnl >= 0 ? '+' : ''}${formatUsd(pnl)}`);
  };

  const handleSpinSlots = () => {
    if (state.spinning) return;
    const betAmt = getSlotBetAmount(state.bet);
    if (state.balance < betAmt) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    setReelWin(false);
    playSfx('spin');
    setState((s) => ({
      ...s,
      spinning: true,
      balance: Number((s.balance - betAmt).toFixed(2)),
    }));

    const outcome = pickSlotOutcome();
    slotIntervalRef.current = window.setInterval(() => {
      playSfx('spin');
      setReels([
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
      ]);
    }, 110);

    slotTimeoutRef.current = window.setTimeout(() => {
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      setReels(outcome.reels);
      if (outcome.mult > 0) {
        const winAmt = Number((betAmt * outcome.mult).toFixed(2));
        const stressRelief = outcome.mult >= 6 ? 5 : 3;
        setReelWin(true);
        playSfx('win');
        updateAndSave((s) => ({
          ...s,
          spinning: false,
          balance: Number((s.balance + winAmt).toFixed(2)),
          stress: Math.max(0, Number((s.stress - stressRelief).toFixed(1))),
        }));
        notify(`+${formatUsd(winAmt)} (x${outcome.mult})`);
      } else {
        const baseLossStress = Math.max(2, getStatusModifiers(stateRef.current).casinoLossStress);
        playSfx('loss');
        updateAndSave((s) => ({
          ...s,
          spinning: false,
          stress: Math.min(100, Number((s.stress + baseLossStress).toFixed(1))),
        }));
        notify(`-$${betAmt} · 🧠 +${baseLossStress}%`);
      }
    }, 1450);
  };

  const handleCrashAction = () => {
    if (state.spinning) return;
    if (crashRound.phase === 'betting') {
      if (state.crashBet && state.crashBet.roundId === crashRound.roundId) return;
      const stake = Math.max(1, Math.min(100, state.crashBetAmount));
      if (state.balance < stake) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      playSfx('crash_bet');
      updateAndSave((s) => ({
        ...s,
        balance: Number((s.balance - stake).toFixed(2)),
        crashBet: {
          roundId: crashRound.roundId,
          stake,
          cashedOut: false,
          cashoutMult: 0,
          payout: 0,
        },
      }));
      notify(
        state.lang === 'en'
          ? `Bet $${stake} locked for #${crashRound.roundId}`
          : `Ставка $${stake} принята на #${crashRound.roundId}`
      );
      return;
    }

    if (
      crashRound.phase === 'flying' &&
      state.crashBet &&
      state.crashBet.roundId === crashRound.roundId &&
      !state.crashBet.cashedOut
    ) {
      const mult = Math.max(1.0, Math.min(crashRound.multiplier, crashRound.crashPoint));
      const payout = Number((state.crashBet.stake * mult).toFixed(2));
      const stressDrop = mult >= 3.0 ? 4 : mult >= 1.8 ? 3 : 2;
      playSfx('crash_cashout');
      updateAndSave((s) => ({
        ...s,
        balance: Number((s.balance + payout).toFixed(2)),
        stress: Math.max(0, Number((s.stress - stressDrop).toFixed(1))),
        crashBet: s.crashBet
          ? { ...s.crashBet, cashedOut: true, cashoutMult: mult, payout }
          : null,
      }));
      notify(`${mult.toFixed(2)}x → +${formatUsd(payout)}`);
    }
  };

  const handleBuyEscrowP2P = (sellerId: string, amountUsd: number) => {
    const seller = P2P_SELLERS.find((s) => s.id === sellerId);
    if (!seller) return;
    const coin = coins.find((c) => c.id === seller.coinId) || coins[0];
    const used = Number(state.p2pSellerUsedToday[seller.id] || 0);
    const remaining = Math.max(0, seller.dailyUsdLimit - used);
    const spend = Math.min(remaining, amountUsd);
    if (spend <= 0.5) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Daily seller limit reached' : 'Дневной лимит продавца исчерпан');
      return;
    }
    if (state.balance < spend) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    const unitPrice = coin.price * seller.priceMult;
    const sb = getShopBonuses(state);
    const qty = Number(((spend / unitPrice) * (1 + sb.p2pEdge)).toFixed(6));
    playSfx('trade');
    updateAndSave((s) => {
      const prevQty = s.holdings[coin.id] || 0;
      const prevAvg = s.avgEntryPrices[coin.id] || coin.price;
      const effectivePrice = qty > 0 ? spend / qty : unitPrice;
      return {
        ...s,
        balance: Number((s.balance - spend).toFixed(2)),
        holdings: {
          ...s.holdings,
          [coin.id]: Number((prevQty + qty).toFixed(6)),
        },
        avgEntryPrices: {
          ...s.avgEntryPrices,
          [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, effectivePrice),
        },
        p2pSellerUsedToday: {
          ...s.p2pSellerUsedToday,
          [seller.id]: Number((used + spend).toFixed(2)),
        },
        dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + 1 },
        stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + 1 },
        p2pActivityLog: [
          {
            day: s.day,
            text: `${seller.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name} (${formatUsd(spend)})`,
          },
          ...s.p2pActivityLog,
        ].slice(0, 20),
      };
    });
    notify(`${seller.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`);
  };

  const handleBuyRiskyP2P = (offerId: string, amountUsd: number) => {
    const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
    const offer = generateSystemScamP2POffers(state.day, bucket).find((o) => o.id === offerId);
    if (!offer) return;
    if (amountUsd <= 0 || state.balance < amountUsd) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    const coin = coins.find((c) => c.id === offer.coinId) || coins[0];
    const m = getStatusModifiers(state);
    const effScam = Math.max(0.05, Math.min(0.75, offer.scamChance + m.p2pScamBonus));
    const unitPrice = coin.price * offer.priceMult;
    const qty = Number((amountUsd / unitPrice).toFixed(6));

    if (Math.random() < effScam) {
      const shield = Boolean(state.upgrades.stress_shield);
      playSfx('loss');
      updateAndSave((s) => ({
        ...s,
        balance: Number((s.balance - amountUsd).toFixed(2)),
        stress: Math.min(100, s.stress + (shield ? 5 : 8)),
        dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + 1 },
        stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + 1 },
        p2pActivityLog: [
          { day: s.day, text: `Скам от ${offer.nick}: -${formatUsd(amountUsd)}` },
          ...s.p2pActivityLog,
        ].slice(0, 20),
      }));
      notify(
        state.lang === 'en'
          ? `Scammed by ${offer.nick}! -${formatUsd(amountUsd)}`
          : `Кинул ${offer.nick}! -${formatUsd(amountUsd)}`
      );
      return;
    }

    playSfx('win');
    updateAndSave((s) => {
      const prevQty = s.holdings[coin.id] || 0;
      const prevAvg = s.avgEntryPrices[coin.id] || coin.price;
      return {
        ...s,
        balance: Number((s.balance - amountUsd).toFixed(2)),
        holdings: {
          ...s.holdings,
          [coin.id]: Number((prevQty + qty).toFixed(6)),
        },
        avgEntryPrices: {
          ...s.avgEntryPrices,
          [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, unitPrice),
        },
        stress: Math.max(0, s.stress - 2),
        dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + 1 },
        stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + 1 },
        p2pActivityLog: [
          { day: s.day, text: `Риск (${offer.nick}): +${formatCoinQty(qty, coin.id)} ${coin.name}` },
          ...s.p2pActivityLog,
        ].slice(0, 20),
      };
    });
    notify(`${offer.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`);
  };

  const handleCreateUserOrder = (
    side: 'buy' | 'sell',
    coinId: CoinId,
    qty: number,
    rate: number,
    method: string
  ) => {
    const coin = coins.find((c) => c.id === coinId) || coins[0];
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate <= 0) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Invalid quantity or rate' : 'Укажи корректное кол-во и курс');
      return;
    }
    const cleanQty = Number(qty.toFixed(6));
    const cleanRate = Number(rate.toFixed(coin.price < 1 ? 6 : 2));
    const totalUsd = Number((cleanQty * cleanRate).toFixed(2));
    const now = Date.now();
    const fillDelayMs = 6000 + Math.floor(Math.random() * 9000);

    if (side === 'buy') {
      if (state.balance < totalUsd) {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
        return;
      }
      playSfx('trade');
      updateAndSave((s) => ({
        ...s,
        balance: Number((s.balance - totalUsd).toFixed(2)),
        userP2pOrders: [
          {
            id: `ord_${now}`,
            side,
            coinId,
            qty: cleanQty,
            rate: cleanRate,
            method,
            lockedUsd: totalUsd,
            lockedCoinQty: 0,
            createdAtMs: now,
            fillAtMs: now + fillDelayMs,
          },
          ...s.userP2pOrders,
        ],
      }));
    } else {
      const held = Number(state.holdings[coinId] || 0);
      if (held < cleanQty) {
        playSfx('loss');
        notify(
          state.lang === 'en' ? `Not enough ${coin.name}` : `Не хватает ${coin.name} в портфеле`
        );
        return;
      }
      playSfx('trade');
      updateAndSave((s) => ({
        ...s,
        holdings: { ...s.holdings, [coinId]: Number((held - cleanQty).toFixed(6)) },
        userP2pOrders: [
          {
            id: `ord_${now}`,
            side,
            coinId,
            qty: cleanQty,
            rate: cleanRate,
            method,
            lockedUsd: 0,
            lockedCoinQty: cleanQty,
            createdAtMs: now,
            fillAtMs: now + fillDelayMs,
          },
          ...s.userP2pOrders,
        ],
      }));
    }
    notify(
      isUserOrderFillable(side, cleanRate, coin.price)
        ? state.lang === 'en'
          ? 'Order posted to escrow queue'
          : 'Ордер размещён в очередь эскроу'
        : state.lang === 'en'
          ? 'Posted (rate outside market range)'
          : 'Размещён (курс вне рынка — ждёт цену)'
    );
  };

  const handleCancelUserOrder = (orderId: string) => {
    const ord = state.userP2pOrders.find((o) => o.id === orderId);
    if (!ord) return;
    playSfx('click');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance + ord.lockedUsd).toFixed(2)),
      holdings: {
        ...s.holdings,
        [ord.coinId]: Number(((s.holdings[ord.coinId] || 0) + ord.lockedCoinQty).toFixed(6)),
      },
      userP2pOrders: s.userP2pOrders.filter((o) => o.id !== orderId),
    }));
    notify(state.lang === 'en' ? 'Order cancelled & refunded' : 'Ордер отменён, средства возвращены');
  };

  const handleBuyConsumable = (id: string) => {
    const item = CONSUMABLES.find((c) => c.id === id);
    if (!item) return;
    if (state.balance < item.price) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    const sb = getShopBonuses(state);
    const gainFocus = item.focusGain + sb.foodFocusBonus;
    const netStress =
      item.stressGain < 0
        ? item.stressGain - sb.foodStressRelief
        : Math.max(0, Number((item.stressGain * sb.stressMult).toFixed(1)));
    playSfx('trade');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - item.price).toFixed(2)),
      focus: Math.max(0, Math.min(100, s.focus + gainFocus)),
      stress: Math.max(0, Math.min(100, Number((s.stress + netStress).toFixed(1)))),
    }));
    notify(`${item.icon} ⚡ +${gainFocus}% · 🧠 ${netStress > 0 ? '+' : ''}${netStress}%`);
  };

  const handleBuyUpgrade = (id: string) => {
    const upg = UPGRADES.find((u) => u.id === id);
    if (!upg || state.upgrades[id]) return;
    if (state.balance < upg.price) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - upg.price).toFixed(2)),
      upgrades: { ...s.upgrades, [id]: true },
    }));
    notify(`${upg.icon} ${state.lang === 'en' ? upg.enName : upg.ruName}`);
  };

  const handleBuyHousing = (id: string) => {
    const home = HOUSING.find((h) => h.id === id);
    if (!home || state.housingId === id) return;
    if (home.price > 0 && state.balance < home.price) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - home.price).toFixed(2)),
      housingId: home.id,
    }));
    notify(`${home.icon} ${state.lang === 'en' ? home.enName : home.ruName}`);
  };

  const handleBuyCar = (id: string) => {
    const car = CARS.find((c) => c.id === id);
    if (!car || state.carId === id) return;
    if (car.price > 0 && state.balance < car.price) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - car.price).toFixed(2)),
      carId: car.id,
    }));
    notify(`${car.icon} ${state.lang === 'en' ? car.enName : car.ruName}`);
  };

  const handleBorrow = (amt: number) => {
    const avail = getAvailableBankLoan(state.debt);
    const take = Math.min(avail, amt);
    if (take <= 0) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Loan limit reached' : 'Лимит займа исчерпан');
      return;
    }
    playSfx('trade');
    updateAndSave((s) => ({
      ...s,
      debt: Number((s.debt + take).toFixed(2)),
      balance: Number((s.balance + take).toFixed(2)),
      stress: Math.min(100, s.stress + 4),
    }));
    notify(`+${formatUsd(take, 0)}`);
  };

  const handleRepay = (amt: number) => {
    const maxR = getMaxBankRepay(state.debt, state.balance);
    const pay = Math.min(maxR, amt);
    if (pay <= 0) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - pay).toFixed(2)),
      debt: Math.max(0, Number((s.debt - pay).toFixed(2))),
      stress: Math.max(0, s.stress - 3),
    }));
    notify(`-${formatUsd(pay, 0)}`);
  };

  const handleSideJob = (type: 'courier' | 'promo') => {
    if (!canWorkSideJob(state, coins)) {
      playSfx('loss');
      notify(
        state.lang === 'en'
          ? `Side jobs require gross assets ≤ $${SIDE_JOB_MAX_GROSS_ASSETS}`
          : `Подработка доступна при активах ≤ $${SIDE_JOB_MAX_GROSS_ASSETS}`
      );
      return;
    }
    const isPromo = type === 'promo';
    const timeCost = isPromo ? 22 : 12;
    const m = getStatusModifiers(state);
    const sb = getShopBonuses(state);
    const focusCost = Math.max(4, Math.round((isPromo ? 16 : 8) * sb.jobFocusMult));
    const stressGain = Number(((isPromo ? 8 : 3) * sb.stressMult).toFixed(1));
    if (state.focus < focusCost) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Not enough focus!' : 'Не хватает фокуса!');
      return;
    }
    const payout = Math.max(8, Math.round((isPromo ? 28 : 18) * m.jobMult));
    playSfx('trade');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance + payout).toFixed(2)),
      focus: Math.max(0, s.focus - focusCost),
      stress: Math.min(100, Number((s.stress + stressGain).toFixed(1))),
      daySecLeft: Math.max(1, s.daySecLeft - timeCost),
      dailyStats: { ...s.dailyStats, jobsToday: s.dailyStats.jobsToday + 1 },
    }));
    notify(`${I18N[state.lang].jobDone}: +$${payout}`);
  };

  const handleSleep = () => {
    if (state.sleepSecLeft > 0 || state.sleptToday) return;
    playSfx('sleep');
    updateAndSave((s) => ({
      ...s,
      sleptToday: true,
      sleepSecLeft: SLEEP_DURATION_SEC,
    }));
  };

  const handleClaimTask = (taskId: string) => {
    const task = DAILY_TASKS.find((t) => t.id === taskId);
    if (
      !task ||
      state.claimedDailyTaskIds.includes(task.id) ||
      state.dailyStats[task.statKey] < task.target
    ) {
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      claimedDailyTaskIds: [...s.claimedDailyTaskIds, task.id],
      balance: Number((s.balance + task.rewardCash).toFixed(2)),
      focus: Math.max(0, Math.min(100, s.focus + task.rewardFocus)),
      stress: Math.max(0, Math.min(100, s.stress + task.rewardStress)),
    }));
    notify(I18N[state.lang].taskClaimed);
  };

  const handleSendChat = (text: string) => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    playSfx('chat');
    updateAndSave((s) => ({
      ...s,
      chatMessages: [
        ...s.chatMessages,
        { id: `c_${Date.now()}`, sender: playerName, avatar: s.avatar, text, time: `${hh}:${mm}` },
      ].slice(-40),
    }));

    window.setTimeout(() => {
      const replies =
        stateRef.current.lang === 'en'
          ? ['BTC looks spicy right now', 'Watch out for risky P2P offers', 'Trade safely!']
          : ['По BTC сейчас интересно двигают', 'В рисковых P2P аккуратнее', 'Удачных сделок!'];
      playSfx('chat');
      updateAndSave((s) => ({
        ...s,
        unreadChat: !chatOpen,
        chatMessages: [
          ...s.chatMessages,
          {
            id: `r_${Date.now()}`,
            sender: 'LenaMoon',
            avatar: '👑',
            text: replies[Math.floor(Math.random() * replies.length)],
            time: `${hh}:${mm}`,
          },
        ].slice(-40),
      }));
    }, 900);
  };

  const handleClaimStreak = () => {
    if (!canClaimStreakToday(state)) return;
    const streakDay = getNextStreakDay(state);
    const reward = STREAK_REWARDS[streakDay - 1] || STREAK_REWARDS[0];
    const todayKey = getTodayDateKey();
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      loginStreak: s.lastStreakClaimDate ? streakDay : 1,
      lastStreakClaimDate: todayKey,
      balance: Number((s.balance + reward.cash).toFixed(2)),
      focus: Math.max(0, Math.min(100, s.focus + reward.focus)),
      stress: Math.max(0, Math.min(100, s.stress + reward.stress)),
    }));
    notify(
      state.lang === 'en'
        ? `Day ${streakDay} streak! +$${reward.cash}`
        : `Стрик дня ${streakDay}! +$${reward.cash}`
    );
  };

  const handleResolveStreetEvent = (choiceId: 'a' | 'b') => {
    const active = state.activeStreetEvent;
    if (!active) return;
    const ev = STREET_EVENTS.find((e) => e.id === active.eventId);
    if (!ev) return;

    let msg = '';
    let sound: SoundKind = 'click';
    updateAndSave((s) => {
      let nextBal = s.balance;
      let nextFocus = s.focus;
      let nextStress = s.stress;
      const nextHoldings = { ...s.holdings };
      const nextAvg = { ...s.avgEntryPrices };

      if (ev.id === 'se_insider') {
        if (choiceId === 'a' && s.balance >= 40) {
          if (Math.random() < 0.62) {
            nextBal += 56; // -40 + 96
            sound = 'win';
            msg = s.lang === 'en' ? 'Pool pumped! +$56 net' : 'Пул выстрелил! +$56 чистого профита';
          } else {
            nextBal -= 40;
            nextStress += 5;
            sound = 'loss';
            msg = s.lang === 'en' ? 'Rugged tip! -$40' : 'Инсайд оказался фейком! -$40';
          }
        } else {
          nextFocus += 4;
          msg = '+4⚡';
        }
      } else if (ev.id === 'se_patrol') {
        if (choiceId === 'a' && s.balance >= 35) {
          nextBal -= 35;
          nextStress -= 2;
          sound = 'trade';
          msg = s.lang === 'en' ? 'Settled quietly (-$35)' : 'Вопрос решён (-$35)';
        } else {
          nextFocus -= 14;
          nextStress += 7;
          sound = 'loss';
          msg = s.lang === 'en' ? 'Sprinted away (-14⚡)' : 'Ушёл дворами (-14⚡)';
        }
      } else if (ev.id === 'se_vip_drop') {
        if (choiceId === 'a' && s.focus >= 18) {
          nextBal += 55;
          nextFocus -= 18;
          nextStress += 6;
          sound = 'win';
          msg = s.lang === 'en' ? 'VIP delivery done! +$55' : 'VIP-доставка выполнена! +$55';
        } else {
          nextFocus += 2;
          msg = '+2⚡';
        }
      } else if (ev.id === 'se_flash_dip') {
        if (choiceId === 'a' && s.balance >= 50) {
          const coin = coins.find((c) => c.id === s.selectedCoin) || coins[0];
          const unitP = coin.price * 0.84;
          const gotQty = Number((50 / unitP).toFixed(6));
          const prevQty = Number(nextHoldings[coin.id] || 0);
          nextAvg[coin.id] = getUpdatedAvgEntry(prevQty, nextAvg[coin.id], gotQty, unitP);
          nextHoldings[coin.id] = Number((prevQty + gotQty).toFixed(6));
          nextBal -= 50;
          sound = 'win';
          msg = `+${formatCoinQty(gotQty, coin.id)} ${coin.name} (-16% OTC)`;
        } else {
          nextStress -= 3;
          msg = '-3🧠';
        }
      } else if (ev.id === 'se_duel') {
        if (choiceId === 'a' && s.balance >= 30) {
          if (Math.random() < 0.5) {
            nextBal += 35;
            sound = 'win';
            msg = s.lang === 'en' ? 'Won coin flip! +$35' : 'Победа в дуэли! +$35';
          } else {
            nextBal -= 30;
            nextStress += 4;
            sound = 'loss';
            msg = s.lang === 'en' ? 'Lost coin flip (-$30)' : 'Не повезло (-$30)';
          }
        } else {
          nextFocus += 3;
          msg = '+3⚡';
        }
      } else if (ev.id === 'se_phishing') {
        if (choiceId === 'a' && s.balance >= 18) {
          nextBal -= 18;
          nextStress -= 8;
          sound = 'trade';
          msg = s.lang === 'en' ? 'eSIM proxy active (-$18)' : 'Прокси включён (-$18, -8🧠)';
        } else {
          if (Math.random() < 0.3) {
            const lost = Math.min(nextBal, 35);
            nextBal -= lost;
            nextStress += 6;
            sound = 'loss';
            msg = s.lang === 'en' ? `Session drained! -$${lost.toFixed(0)}` : `Слили сессию! -$${lost.toFixed(0)}`;
          } else {
            sound = 'win';
            msg = s.lang === 'en' ? 'No breach — safe!' : 'Обошлось без потерь!';
          }
        }
      }

      return {
        ...s,
        balance: Math.max(0, Number(nextBal.toFixed(2))),
        focus: Math.max(0, Math.min(100, nextFocus)),
        stress: Math.max(0, Math.min(100, nextStress)),
        holdings: nextHoldings,
        avgEntryPrices: nextAvg,
        activeStreetEvent: null,
        stats: { ...s.stats, streetEventsResolved: s.stats.streetEventsResolved + 1 },
      };
    });
    playSfx(sound);
    if (msg) notify(msg);
  };

  const handleShareProfile = async () => {
    const nw = getNetWorth(state, coins);
    const career = getCareerProgress(nw);
    const title = state.lang === 'en' ? career.current.enTitle : career.current.ruTitle;
    const text =
      state.lang === 'en'
        ? `${career.current.icon} CryptoBum · Rank: ${title}\nDay ${state.day} · Net Worth: ${formatUsd(nw, 0)} (Peak: ${formatUsd(state.peakNetWorth, 0)})`
        : `${career.current.icon} КриптоБомж · Статус: ${title}\nДень ${state.day} · Капитал: ${formatUsd(nw, 0)} (Пик: ${formatUsd(state.peakNetWorth, 0)})`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleShareTrade = async (entry: TradeHistoryEntry) => {
    const pnlText = typeof entry.pnlUsd === 'number' ? `+${formatUsd(entry.pnlUsd)}` : '';
    const text =
      state.lang === 'en'
        ? `🚀 CryptoBum · Closed ${entry.side.toUpperCase()} ${entry.coinId}${entry.leverage ? ` x${entry.leverage}` : ''} for ${pnlText}!`
        : `🚀 КриптоБомж · Закрыл ${entry.side.toUpperCase()} ${entry.coinId}${entry.leverage ? ` x${entry.leverage}` : ''} в плюс ${pnlText}!`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleJoinSyndicate = (syndicateId: string) => {
    const found = SYNDICATES.find((syn) => syn.id === syndicateId);
    if (!found) return;
    playSfx('trade');
    updateAndSave((s) => ({ ...s, syndicateId }));
    notify(
      state.lang === 'en'
        ? `Joined [${found.tag}] ${found.enName}`
        : `Вступил в [${found.tag}] ${found.ruName}`
    );
  };

  const handleCreateCustomSyndicate = (tagRaw: string, nameRaw: string, icon: string) => {
    const tag = tagRaw.trim().toUpperCase().slice(0, 4);
    const name = nameRaw.trim().slice(0, 20);
    if (tag.length < 2 || name.length < 2) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Enter a 2-4 char tag & name' : 'Укажи тег (2–4 символа) и название');
      return;
    }
    if (state.balance < 50) {
      playSfx('loss');
      notify(I18N[state.lang].noMoney);
      return;
    }
    playSfx('win');
    updateAndSave((s) => ({
      ...s,
      balance: Number((s.balance - 50).toFixed(2)),
      syndicateId: 'syn_custom',
      customSyndicate: { tag, name, icon },
    }));
    notify(state.lang === 'en' ? `Founded [${tag}] ${name}!` : `Синдикат [${tag}] ${name} создан!`);
  };

  const handleEquipCosmetic = (cosmeticId: string) => {
    if (!state.unlockedCosmetics.includes(cosmeticId)) return;
    const def = COSMETICS.find((c) => c.id === cosmeticId);
    playSfx('trade');
    updateAndSave((s) => ({ ...s, equippedCosmeticId: cosmeticId }));
    if (def) {
      notify(
        `${def.icon} ${state.lang === 'en' ? def.enTitle : def.ruTitle}`
      );
    }
  };

  const handleJumpToWhale = (coinId: CoinId) => {
    playSfx('click');
    updateAndSave((s) => ({
      ...s,
      activeTab: 'market',
      selectedCoin: coinId,
      spotQty: 0,
    }));
  };

  // When a tour step targets a sub-screen, make sure it is the one currently shown.
  const handleTourPrepare = (tab: TabId, tour: string) => {
    if (tab === 'market') {
      if (state.marketTradeTab !== 'spot') {
        updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
      }
    } else if (tab === 'casino') {
      const want: CasinoMode = tour === 'casino-crash' ? 'crash' : 'slots';
      if (state.casinoMode !== want) {
        updateAndSave((s) => ({ ...s, casinoMode: want }));
      }
    } else if (tab === 'social') {
      const want: SocialSubtab = tour === 'social-join' ? 'syndicates' : 'top';
      if (state.socialSubtab !== want) {
        updateAndSave((s) => ({ ...s, socialSubtab: want }));
      }
    }
  };

  const startFreshGame = (replayTutorial: boolean) => {
    const freshState: GameState = {
      ...createInitialState(),
      tutorialDone: !replayTutorial,
      tutorialStep: 0,
      lang: state.lang,
      seasonMedals: state.seasonMedals,
      unlockedCosmetics: state.unlockedCosmetics,
      equippedCosmeticId: state.equippedCosmeticId,
      syndicateId: state.syndicateId,
      customSyndicate: state.customSyndicate,
      dailyTournamentWins: state.dailyTournamentWins,
      loginStreak: state.loginStreak,
      lastStreakClaimDate: state.lastStreakClaimDate,
    };
    const freshCoins = createInitialCoins();
    setState(freshState);
    setCoins(freshCoins);
    persist(freshState, freshCoins);
    playSfx('win');
  };

  const handleRestartGame = () => startFreshGame(false);
  const handleResetProfile = () => startFreshGame(true);

  const t = I18N[state.lang];
  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'market', label: t.navMarket, icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'casino', label: t.navCasino, icon: <Dices className="w-4 h-4" /> },
    { id: 'p2p', label: t.navP2P, icon: <Handshake className="w-4 h-4" /> },
    { id: 'shop', label: t.navShop, icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'loan', label: t.navMoney, icon: <Banknote className="w-4 h-4" /> },
    { id: 'social', label: t.navTop, icon: <Trophy className="w-4 h-4" /> },
  ];

  const [tourTab, setTourTab] = useState<TabId | null>(null);

  return (
    <div className="min-h-screen bg-[#070910] text-slate-100">
      {toast && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[110] pointer-events-none max-w-[92vw]">
          <div className="px-4 py-2 rounded-xl bg-slate-900/95 border border-emerald-400/40 text-xs font-bold text-white shadow-2xl backdrop-blur-md whitespace-nowrap">
            {toast}
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-3 safe-pb space-y-3">
        <HeaderBar
          state={state}
          coins={coins}
          playerName={playerName}
          tgActive={telegram.isActive()}
          nowMs={nowMs}
          onOpenProfile={() => {
            playSfx('click');
            setProfileOpen(true);
          }}
          onOpenTour={() => {
            playSfx('click');
            setTourTab(state.activeTab);
          }}
          onSleep={handleSleep}
          onToggleDaily={() => {
            playSfx('click');
            setDailyOpen(true);
          }}
          onOpenPortfolio={() => {
            playSfx('click');
            setPortfolioOpen(true);
          }}
        />

        {/* Desktop 2-column cockpit / Mobile single column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          <main className="lg:col-span-8 space-y-3">
            {/* Desktop Tab Strip */}
            <nav className="hidden lg:grid grid-cols-6 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
              {navItems.map((item) => {
                const active = state.activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSwitchTab(item.id)}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
                      active
                        ? 'bg-emerald-500/15 border border-emerald-400/45 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <StreetEventBadge
              state={state}
              onOpen={() => {
                playSfx('click');
                setStreetEventOpen(true);
              }}
            />

            {state.day <= 5 && (
              <NextStepCard
                state={state}
                coins={coins}
                onNavigate={handleSwitchTab}
                onOpenDaily={() => {
                  playSfx('click');
                  setDailyOpen(true);
                }}
              />
            )}

            {state.activeTab === 'market' && (
              <MarketPanel
                state={state}
                coins={coins}
                nowMs={nowMs}
                onSelectCoin={(id) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, selectedCoin: id, spotQty: 0 }));
                }}
                onSetMarketTab={(tab: MarketTradeTab) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, marketTradeTab: tab }));
                }}
                onSetChartStyle={(style: ChartStyle) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, chartStyle: style }));
                }}
                onAnalyzeNews={handleAnalyzeNews}
                onOpenFutures={handleOpenFutures}
                onCloseFutures={handleCloseFutures}
                onSetLeverage={handleSetLeverage}
                onSpotTrade={handleSpotTrade}
                onCreateLimitOrder={handleCreateLimitOrder}
                onCancelLimitOrder={handleCancelLimitOrder}
                onShareTrade={handleShareTrade}
              />
            )}

            {state.activeTab === 'casino' && (
              <CasinoPanel
                state={state}
                reels={reels}
                reelWin={reelWin}
                crashRound={crashRound}
                onSwitchMode={(mode: CasinoMode) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, casinoMode: mode }));
                }}
                onSetBet={(amt) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, bet: amt, crashBetAmount: Math.min(100, amt) }));
                }}
                onSpinSlots={handleSpinSlots}
                onSetCrashBetAmount={(amt) => {
                  if (crashRound.phase !== 'betting' || state.crashBet?.roundId === crashRound.roundId) return;
                  updateAndSave((s) => ({ ...s, crashBetAmount: Math.max(1, Math.min(100, amt)) }));
                }}
                onCrashAction={handleCrashAction}
              />
            )}

            {state.activeTab === 'p2p' && (
              <P2PPanel
                state={state}
                coins={coins}
                onBuyEscrow={handleBuyEscrowP2P}
                onBuyRisky={handleBuyRiskyP2P}
                onCreateOrder={handleCreateUserOrder}
                onCancelOrder={handleCancelUserOrder}
              />
            )}

            {state.activeTab === 'shop' && (
              <ShopPanel
                state={state}
                onBuyConsumable={handleBuyConsumable}
                onBuyUpgrade={handleBuyUpgrade}
                onBuyHousing={handleBuyHousing}
                onBuyCar={handleBuyCar}
              />
            )}

            {state.activeTab === 'loan' && (
              <MoneyPanel
                state={state}
                coins={coins}
                onBorrow={handleBorrow}
                onRepay={handleRepay}
                onSideJob={handleSideJob}
              />
            )}

            {state.activeTab === 'social' && (
              <SocialPanel
                state={state}
                coins={coins}
                playerName={playerName}
                nowMs={nowMs}
                liveTop={liveTop}
                onSetSubtab={(sub: SocialSubtab) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, socialSubtab: sub }));
                }}
                onShare={handleShareProfile}
                onJoinSyndicate={handleJoinSyndicate}
                onCreateSyndicate={handleCreateCustomSyndicate}
                onEquipCosmetic={handleEquipCosmetic}
                onJumpToWhale={handleJumpToWhale}
              />
            )}
          </main>

          <div className="lg:col-span-4">
            <PortfolioSidebar
              state={state}
              coins={coins}
              onOpenChat={() => {
                playSfx('click');
                setChatOpen(true);
                updateAndSave((s) => ({ ...s, unreadChat: false }));
              }}
            />
          </div>
        </div>
      </div>

      {/* Mobile Floating Chat Trigger */}
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setChatOpen(true);
          updateAndSave((s) => ({ ...s, unreadChat: false }));
        }}
        aria-label={t.chatTitle}
        className="lg:hidden fixed right-3 bottom-[4.5rem] z-40 w-12 h-12 rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 border border-indigo-300/35 text-white shadow-xl flex items-center justify-center transition"
      >
        <MessageSquare className="w-5 h-5" />
        {state.unreadChat && (
          <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#070910]" />
        )}
      </button>

      {/* Mobile Fixed Bottom Nav — larger taps, clear active state, Market as the primary action */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070910]/95 border-t border-slate-800/90 backdrop-blur-md safe-bottom-nav">
        <div className="max-w-3xl mx-auto grid grid-cols-6 gap-0.5 px-1 pt-1.5">
          {navItems.map((item) => {
            const active = state.activeTab === item.id;
            const primary = item.id === 'market';
            return (
              <button
                key={item.id}
                type="button"
                data-tour={`nav-${item.id}`}
                onClick={() => handleSwitchTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                  active
                    ? 'text-emerald-300 bg-emerald-500/12'
                    : primary
                      ? 'text-emerald-500/80 active:text-emerald-300'
                      : 'text-slate-400 active:text-slate-200'
                }`}
              >
                {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
                {item.icon}
                <span className="text-[11px] font-bold truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <TutorialModal
        state={state}
        onAdvance={() => {
          playSfx('click');
          if (state.tutorialStep >= TUTORIAL_STEPS - 1) {
            updateAndSave((s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }));
          } else {
            const nextStep = state.tutorialStep + 1;
            const nextTab = TUTORIAL_CONTENT[nextStep]?.tab;
            updateAndSave((s) => ({
              ...s,
              tutorialStep: nextStep,
              ...(nextTab ? { activeTab: nextTab } : {}),
            }));
          }
        }}
        onSkip={() => {
          playSfx('click');
          updateAndSave((s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }));
        }}
      />

      <TabTour
        state={state}
        tab={tourTab}
        onPrepare={handleTourPrepare}
        onClose={() => {
          playSfx('click');
          setTourTab(null);
        }}
      />

      <ProfileMenuModal
        open={profileOpen}
        state={state}
        tgActive={telegram.isActive()}
        onClose={() => setProfileOpen(false)}
        onSelectAvatar={(av) => {
          playSfx('trade');
          updateAndSave((s) => ({ ...s, avatar: av }));
        }}
        onToggleSound={() => {
          const next = !state.soundEnabled;
          updateAndSave((s) => ({ ...s, soundEnabled: next }));
          if (next) soundFx.play('win', true);
          notify(next ? t.soundOnMsg : t.soundOffMsg);
        }}
        onToggleLang={() => {
          playSfx('click');
          updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
        }}
        onOpenHelp={() => {
          playSfx('click');
          setHelpOpen(true);
        }}
        onRestart={() => {
          setProfileOpen(false);
          handleResetProfile();
        }}
      />

      <HelpModal open={helpOpen} lang={state.lang} onClose={() => setHelpOpen(false)} />

      <DailyTasksModal
        open={dailyOpen}
        state={state}
        onClose={() => setDailyOpen(false)}
        onClaimTask={handleClaimTask}
        onClaimStreak={handleClaimStreak}
      />

      <StreetEventSheet
        state={state}
        open={streetEventOpen}
        onResolve={(choiceId) => {
          handleResolveStreetEvent(choiceId);
          setStreetEventOpen(false);
        }}
        onDismiss={() => {
          updateAndSave((s) => ({ ...s, activeStreetEvent: null }));
          setStreetEventOpen(false);
        }}
      />

      <ChatModal
        open={chatOpen}
        state={state}
        onSend={handleSendChat}
        onClose={() => setChatOpen(false)}
      />

      <MobilePortfolioModal
        open={portfolioOpen}
        state={state}
        coins={coins}
        onClose={() => setPortfolioOpen(false)}
      />

      <SleepOverlay state={state} />

      <GameOverModal
        state={state}
        coins={coins}
        onRestart={handleRestartGame}
        onShare={handleShareProfile}
      />
    </div>
  );
}
