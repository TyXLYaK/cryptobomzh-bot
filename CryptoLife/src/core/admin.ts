import {
  AVATARS,
  CARS,
  CLOTHES,
  COSMETICS,
  HOUSING,
  INITIAL_COINS,
  MESSAGE_FRAMES,
  SEASON_DAYS,
  SEASON_EPOCH_MS,
  STARTING_BALANCE,
  UPGRADES,
} from '../data/gameData';
import type { BoostVaultTicketId, CoinId } from '../types/game';
import { BOOST_VAULT_CAPS, BOOST_VAULT_TICKET_BY_ID, BOOST_VAULT_TICKETS, normalizeBoostVault } from './boostVault';
import { PREMIUM_AVATARS } from './donate';
import { ALL_STICKER_PACK_IDS } from './stickers';
import { ALL_NAME_STYLE_IDS, DEFAULT_NAME_STYLE_ID } from './nameStyles';
import { ALL_UI_THEME_IDS, DEFAULT_UI_THEME_ID, FREE_UI_THEME_IDS } from './uiThemes';

export const ADMIN_PREMIUM_AVATAR_IDS = PREMIUM_AVATARS.map((a) => a.id);
export const ADMIN_ALL_AVATAR_IDS = [...AVATARS, ...ADMIN_PREMIUM_AVATAR_IDS];
export const ADMIN_ALL_COSMETIC_IDS = COSMETICS.map((c) => c.id);
export const ADMIN_ALL_MESSAGE_FRAME_IDS = MESSAGE_FRAMES.map((m) => m.id);
export const ADMIN_ALL_NAME_STYLE_IDS = [...ALL_NAME_STYLE_IDS];
export const ADMIN_ALL_UI_THEME_IDS = [...ALL_UI_THEME_IDS];
export const ADMIN_ALL_STICKER_PACK_IDS = [...ALL_STICKER_PACK_IDS];
export const ADMIN_ALL_UPGRADE_IDS = UPGRADES.map((u) => u.id);
export const ADMIN_ALL_HOUSING_IDS = HOUSING.map((h) => h.id);
export const ADMIN_ALL_CAR_IDS = CARS.map((c) => c.id);
export const ADMIN_ALL_CLOTHING_IDS = CLOTHES.map((c) => c.id);
export const ADMIN_ALL_COIN_IDS = INITIAL_COINS.map((c) => c.id) as CoinId[];
export const ADMIN_ALL_BOOST_IDS = [
  'boost_focus_24h',
  'boost_energy_24h',
  'boost_job_24h',
  'boost_trader_24h',
  'boost_vip_7d',
] as const;

export interface AdminGrantPayload {
  targetUserId: number;
  grantAllAvatars?: boolean;
  grantAllCosmetics?: boolean;
  grantAllMessageFrames?: boolean;
  grantAllNameStyles?: boolean;
  grantAllUiThemes?: boolean;
  grantAllStickerPacks?: boolean;
  grantAllUpgrades?: boolean;
  grantAllBoostsDays?: number;
  avatarId?: string;
  cosmeticId?: string;
  messageFrameId?: string;
  nameStyleId?: string;
  uiThemeId?: string;
  stickerPackId?: string;
  addBalance?: number;
  setBalance?: number;
  addStars?: number;
  setStars?: number;
  housingId?: string;
  carId?: string;
  clothingId?: string;
  coinId?: CoinId;
  addCoinQty?: number;
  resetDebtAndStress?: boolean;
  addSeasonBonusPoints?: number;
  grantSeasonPro?: boolean;
  revokeSeasonPro?: boolean;
  refillBoostVault?: boolean;
  clearBoostVaultCooldowns?: boolean;
  addVaultTicketId?: string;
  setBanned?: boolean;
  clearStrikes?: boolean;
  resetAccount?: boolean;
  resetAdsLimit?: boolean;
}

export interface AdminPlayerRow {
  id: string;
  username: string;
  email?: string | null;
  nick: string;
  avatar: string;
  tag: string;
  day?: number;
  balance: number;
  netWorth: number;
  starsBalance?: number;
  seasonPoints: number;
  isOnline: boolean;
  updatedAt: string | null;
  avatarsCount: number;
  cosmeticsCount: number;
  messageFramesCount?: number;
  nameStylesCount?: number;
  stickerPacksCount?: number;
  uiThemesCount?: number;
  stakingCount?: number;
  gridBotsCount?: number;
  proSeason?: number;
  energyPool?: number;
  antistressPool?: number;
  liquidationShields?: number;
  housingId: string;
  carId: string;
  vipActive: boolean;
  migratedFromRegion?: string | null;
  exportedToRegion?: string | null;
  cheatStrikes?: number;
  cheatReason?: string | null;
  isBanned?: boolean;
  scoreVerified?: boolean;
}

export function parseAdminUserIds(raw: string | undefined | null): Set<number> {
  const out = new Set<number>();
  for (const part of String(raw || '').split(',')) {
    const n = Number(part.trim());
    if (Number.isSafeInteger(n) && n > 0) out.add(n);
  }
  return out;
}

export function applyAdminGrantToSnapshot(
  existingState: Record<string, unknown> | null,
  payload: AdminGrantPayload,
  nowMs = Date.now()
): { ok: true; state: Record<string, unknown> } | { ok: false; error: string } {
  const base: Record<string, unknown> =
    existingState && typeof existingState === 'object' && !Array.isArray(existingState)
      ? { ...existingState }
      : {};

  if (payload.resetAccount === true) {
    const prevRev = Number.isFinite(Number(base.adminRevision)) ? Math.floor(Number(base.adminRevision)) : 0;
    const prevSeq = Number.isFinite(Number(base.saveSeq)) ? Math.max(0, Math.floor(Number(base.saveSeq))) : 0;
    const prevRef =
      base.referral && typeof base.referral === 'object' && !Array.isArray(base.referral)
        ? (base.referral as Record<string, unknown>)
        : null;
    const keepMyCode = typeof prevRef?.myCode === 'string' ? prevRef.myCode : '';
    const keepLang = base.lang === 'en' ? 'en' : 'ru';
    const keepSound = typeof base.soundEnabled === 'boolean' ? base.soundEnabled : true;
    const keepHaptics = typeof base.hapticsEnabled === 'boolean' ? base.hapticsEnabled : true;
    const zeroHoldings: Record<string, number> = {};
    for (const cid of ADMIN_ALL_COIN_IDS) zeroHoldings[cid] = 0;

    return {
      ok: true,
      state: {
        lang: keepLang,
        soundEnabled: keepSound,
        hapticsEnabled: keepHaptics,
        avatar: '🥷',
        housingId: 'home_box',
        carId: 'car_none',
        clothingId: 'cloth_rags',
        ownedClothingIds: ['cloth_rags'],
        activeTab: 'home',
        citySubtab: 'shop',
        socialSubtab: 'top',
        marketTradeTab: 'spot',
        clanSubtab: 'hq',
        balance: STARTING_BALANCE,
        debt: 0,
        focus: 100,
        stress: 90,
        stressScaleVersion: 2,
        day: 1,
        daySecLeft: 180,
        rentDaysLeft: 7,
        holdings: zeroHoldings,
        avgEntryPrices: {},
        spotLimitOrders: [],
        tradeHistory: [],
        futuresPos: null,
        upgrades: {},
        userP2pOrders: [],
        p2pActivityLog: [],
        dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0 },
        claimedDailyTaskIds: [],
        loginStreak: 1,
        lastStreakClaimDate: null,
        claimedCareerTierIds: ['tier_1'],
        stats: { tradesCount: 0, futuresOpened: 0, p2pDealsCount: 0, streetEventsResolved: 0 },
        peakNetWorth: STARTING_BALANCE,
        seasonStartNetWorth: STARTING_BALANCE,
        seasonBonusPoints: 0,
        seasonP2pProfit: 0,
        seasonPeakPoints: 0,
        seasonMedals: [],
        unlockedCosmetics: ['cos_default', 'cos_bronze'],
        equippedCosmeticId: 'cos_default',
        unlockedMessageFrames: ['msg_default'],
        equippedMessageFrameId: 'msg_default',
        unlockedNameStyles: [DEFAULT_NAME_STYLE_ID],
        equippedNameStyleId: DEFAULT_NAME_STYLE_ID,
        unlockedUiThemes: [...FREE_UI_THEME_IDS],
        equippedUiThemeId: DEFAULT_UI_THEME_ID,
        unlockedAvatars: [],
        unlockedStickerPacks: ['pack_crypto_starter', 'pack_funny_emotions'],
        syndicateId: '',
        customSyndicate: null,
        clanCooldownUntilMs: 0,
        clanXp: 0,
        clanTreasury: 0,
        clanContribTotal: 0,
        clanUpgrades: {},
        dailyTournamentPnl: 0,
        dailyTournamentWins: 0,
        chatMessages: [],
        clanChatMessages: [],
        unreadChat: false,
        unreadClanChat: false,
        profileHidden: false,
        donate: {
          claimedChargeIds: [],
          activeBoosts: {},
          dailyCashPacksDate: '',
          dailyCashPacksCount: 0,
        },
        p2pTrust: {
          ratingPct: null,
          ratedDeals: 0,
          scamStrikes: 0,
          dealsToday: 0,
          dealsDate: '',
        },
        referral: {
          myCode: keepMyCode,
          referredByCode: null,
          invitees: [],
          claimedMilestones: [],
          bonusClaimedForInvite: false,
        },
        tutorialDone: false,
        tutorialStep: 0,
        seenFeatureTutorials: [],
        storySeenIds: [],
        lastPassiveAtMs: nowMs,
        adminRevision: prevRev + 1,
        saveSeq: prevSeq + 1,
      },
    };
  }

  let changed = false;

  const unlockedAvatars = new Set<string>(
    Array.isArray(base.unlockedAvatars)
      ? base.unlockedAvatars.filter((x): x is string => typeof x === 'string')
      : []
  );
  const unlockedCosmetics = new Set<string>(
    Array.isArray(base.unlockedCosmetics)
      ? base.unlockedCosmetics.filter((x): x is string => typeof x === 'string')
      : ['cos_default', 'cos_bronze']
  );

  if (payload.grantAllAvatars) {
    for (const id of ADMIN_PREMIUM_AVATAR_IDS) unlockedAvatars.add(id);
    changed = true;
  }

  if (typeof payload.avatarId === 'string' && payload.avatarId.trim()) {
    const cleanAv = payload.avatarId.trim();
    if (!ADMIN_ALL_AVATAR_IDS.includes(cleanAv)) {
      return { ok: false, error: 'invalid_avatar' };
    }
    if (cleanAv.startsWith('av_star_')) unlockedAvatars.add(cleanAv);
    base.avatar = cleanAv;
    changed = true;
  }

  if (payload.grantAllCosmetics) {
    for (const id of ADMIN_ALL_COSMETIC_IDS) unlockedCosmetics.add(id);
    changed = true;
  }

  if (typeof payload.cosmeticId === 'string' && payload.cosmeticId.trim()) {
    const cleanCos = payload.cosmeticId.trim();
    if (!ADMIN_ALL_COSMETIC_IDS.includes(cleanCos)) {
      return { ok: false, error: 'invalid_cosmetic' };
    }
    unlockedCosmetics.add(cleanCos);
    base.equippedCosmeticId = cleanCos;
    changed = true;
  }

  const unlockedMessageFrames = new Set<string>(
    Array.isArray(base.unlockedMessageFrames)
      ? base.unlockedMessageFrames.filter((x): x is string => typeof x === 'string')
      : ['msg_default']
  );
  unlockedMessageFrames.add('msg_default');

  if (payload.grantAllMessageFrames) {
    for (const id of ADMIN_ALL_MESSAGE_FRAME_IDS) unlockedMessageFrames.add(id);
    changed = true;
  }

  if (typeof payload.messageFrameId === 'string' && payload.messageFrameId.trim()) {
    const cleanFrame = payload.messageFrameId.trim();
    if (!ADMIN_ALL_MESSAGE_FRAME_IDS.includes(cleanFrame)) {
      return { ok: false, error: 'invalid_message_frame' };
    }
    unlockedMessageFrames.add(cleanFrame);
    base.equippedMessageFrameId = cleanFrame;
    changed = true;
  }

  const unlockedStickerPacks = new Set<string>(
    Array.isArray(base.unlockedStickerPacks)
      ? base.unlockedStickerPacks.filter((x): x is string => typeof x === 'string')
      : ['pack_crypto_starter']
  );
  unlockedStickerPacks.add('pack_crypto_starter');

  if (payload.grantAllStickerPacks) {
    for (const id of ADMIN_ALL_STICKER_PACK_IDS) unlockedStickerPacks.add(id);
    changed = true;
  }

  if (typeof payload.stickerPackId === 'string' && payload.stickerPackId.trim()) {
    const cleanPack = payload.stickerPackId.trim();
    if (!ADMIN_ALL_STICKER_PACK_IDS.includes(cleanPack)) {
      return { ok: false, error: 'invalid_sticker_pack' };
    }
    unlockedStickerPacks.add(cleanPack);
    changed = true;
  }

  const unlockedNameStyles = new Set<string>(
    Array.isArray(base.unlockedNameStyles)
      ? base.unlockedNameStyles.filter((x): x is string => typeof x === 'string')
      : [DEFAULT_NAME_STYLE_ID]
  );
  unlockedNameStyles.add(DEFAULT_NAME_STYLE_ID);

  if (payload.grantAllNameStyles) {
    for (const id of ADMIN_ALL_NAME_STYLE_IDS) unlockedNameStyles.add(id);
    changed = true;
  }

  if (typeof payload.nameStyleId === 'string' && payload.nameStyleId.trim()) {
    const cleanStyle = payload.nameStyleId.trim();
    if (!ADMIN_ALL_NAME_STYLE_IDS.includes(cleanStyle)) {
      return { ok: false, error: 'invalid_name_style' };
    }
    unlockedNameStyles.add(cleanStyle);
    base.equippedNameStyleId = cleanStyle;
    changed = true;
  }

  const unlockedUiThemes = new Set<string>(
    Array.isArray(base.unlockedUiThemes)
      ? base.unlockedUiThemes.filter((x): x is string => typeof x === 'string')
      : [...FREE_UI_THEME_IDS]
  );
  for (const id of FREE_UI_THEME_IDS) unlockedUiThemes.add(id);

  if (payload.grantAllUiThemes) {
    for (const id of ADMIN_ALL_UI_THEME_IDS) unlockedUiThemes.add(id);
    changed = true;
  }

  if (typeof payload.uiThemeId === 'string' && payload.uiThemeId.trim()) {
    const cleanTheme = payload.uiThemeId.trim();
    if (!ADMIN_ALL_UI_THEME_IDS.includes(cleanTheme)) {
      return { ok: false, error: 'invalid_ui_theme' };
    }
    unlockedUiThemes.add(cleanTheme);
    base.equippedUiThemeId = cleanTheme;
    changed = true;
  }

  base.unlockedAvatars = Array.from(unlockedAvatars);
  base.unlockedCosmetics = Array.from(unlockedCosmetics);
  base.unlockedMessageFrames = Array.from(unlockedMessageFrames);
  base.unlockedNameStyles = Array.from(unlockedNameStyles);
  base.unlockedUiThemes = Array.from(unlockedUiThemes);
  base.unlockedStickerPacks = Array.from(unlockedStickerPacks);

  if (payload.grantAllUpgrades) {
    const curUpgrades =
      base.upgrades && typeof base.upgrades === 'object' && !Array.isArray(base.upgrades)
        ? { ...(base.upgrades as Record<string, boolean>) }
        : {};
    for (const id of ADMIN_ALL_UPGRADE_IDS) curUpgrades[id] = true;
    base.upgrades = curUpgrades;
    changed = true;
  }

  if (typeof payload.housingId === 'string' && payload.housingId.trim()) {
    const cleanHome = payload.housingId.trim();
    if (!ADMIN_ALL_HOUSING_IDS.includes(cleanHome)) {
      return { ok: false, error: 'invalid_housing' };
    }
    base.housingId = cleanHome;
    changed = true;
  }

  if (typeof payload.carId === 'string' && payload.carId.trim()) {
    const cleanCar = payload.carId.trim();
    if (!ADMIN_ALL_CAR_IDS.includes(cleanCar)) {
      return { ok: false, error: 'invalid_car' };
    }
    base.carId = cleanCar;
    changed = true;
  }

  if (typeof payload.clothingId === 'string' && payload.clothingId.trim()) {
    const cleanCloth = payload.clothingId.trim();
    const targetIdx = ADMIN_ALL_CLOTHING_IDS.indexOf(cleanCloth);
    if (targetIdx < 0) {
      return { ok: false, error: 'invalid_clothing' };
    }
    const ownedSet = new Set<string>(
      Array.isArray(base.ownedClothingIds)
        ? base.ownedClothingIds.filter((x): x is string => typeof x === 'string')
        : ['cloth_rags']
    );
    for (let i = 0; i <= targetIdx; i++) {
      ownedSet.add(ADMIN_ALL_CLOTHING_IDS[i]);
    }
    base.clothingId = cleanCloth;
    base.ownedClothingIds = Array.from(ownedSet);
    changed = true;
  }

  if (payload.setBalance !== undefined) {
    const val = Number(payload.setBalance);
    if (!Number.isFinite(val) || val < 0 || val > 1_000_000_000) {
      return { ok: false, error: 'invalid_balance' };
    }
    base.balance = Number(val.toFixed(2));
    changed = true;
  } else if (payload.addBalance !== undefined) {
    const delta = Number(payload.addBalance);
    if (!Number.isFinite(delta) || Math.abs(delta) > 100_000_000) {
      return { ok: false, error: 'invalid_balance' };
    }
    const curBal = Number.isFinite(Number(base.balance)) ? Number(base.balance) : 100;
    base.balance = Math.max(0, Math.min(1_000_000_000, Number((curBal + delta).toFixed(2))));
    changed = true;
  }

  if (payload.coinId !== undefined || payload.addCoinQty !== undefined) {
    const coinId = String(payload.coinId || '') as CoinId;
    const qty = Number(payload.addCoinQty);
    if (!ADMIN_ALL_COIN_IDS.includes(coinId) || !Number.isFinite(qty) || qty <= 0 || qty > 1_000_000_000) {
      return { ok: false, error: 'invalid_coin' };
    }
    const holdings =
      base.holdings && typeof base.holdings === 'object' && !Array.isArray(base.holdings)
        ? { ...(base.holdings as Record<string, number>) }
        : {};
    const prevQty = Number.isFinite(Number(holdings[coinId])) ? Number(holdings[coinId]) : 0;
    holdings[coinId] = Number(Math.min(1_000_000_000, prevQty + qty).toFixed(6));
    base.holdings = holdings;
    changed = true;
  }

  if (payload.grantAllBoostsDays !== undefined) {
    const days = Number(payload.grantAllBoostsDays);
    if (!Number.isFinite(days) || days <= 0 || days > 365) {
      return { ok: false, error: 'invalid_boost_days' };
    }
    const donateRaw =
      base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
        ? { ...(base.donate as Record<string, unknown>) }
        : {};
    const activeBoosts =
      donateRaw.activeBoosts && typeof donateRaw.activeBoosts === 'object' && !Array.isArray(donateRaw.activeBoosts)
        ? { ...(donateRaw.activeBoosts as Record<string, number>) }
        : {};
    const targetExp = nowMs + Math.round(days * 86_400_000);
    for (const bid of ADMIN_ALL_BOOST_IDS) {
      const prevExp = Number(activeBoosts[bid]) || 0;
      activeBoosts[bid] = Math.max(prevExp, targetExp);
    }
    donateRaw.activeBoosts = activeBoosts;
    base.donate = donateRaw;
    changed = true;
  }

  if (payload.resetDebtAndStress) {
    base.debt = 0;
    base.stress = 100;
    base.stressScaleVersion = 2;
    base.focus = 100;
    changed = true;
  }

  if (payload.resetAdsLimit === true) {
    const donateRaw =
      base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
        ? { ...(base.donate as Record<string, unknown>) }
        : {};
    donateRaw.dailyAdsDate = '';
    donateRaw.dailyAdsCount = 0;
    base.donate = donateRaw;
    changed = true;
  }

  if (payload.addSeasonBonusPoints !== undefined) {
    const pts = Math.trunc(Number(payload.addSeasonBonusPoints));
    if (!Number.isFinite(pts) || pts <= 0 || pts > 100_000) {
      return { ok: false, error: 'invalid_points' };
    }
    const prevPts = Number.isFinite(Number(base.seasonBonusPoints)) ? Number(base.seasonBonusPoints) : 0;
    base.seasonBonusPoints = Math.min(100_000, prevPts + pts);
    changed = true;
  }

  if (payload.grantSeasonPro === true || payload.revokeSeasonPro === true) {
    const donateRaw =
      base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
        ? { ...(base.donate as Record<string, unknown>) }
        : {};
    if (payload.grantSeasonPro === true) {
      const seasonLenMs = SEASON_DAYS * 86_400_000;
      const curSeason = Math.max(1, Math.floor((nowMs - SEASON_EPOCH_MS) / seasonLenMs) + 1);
      donateRaw.seasonPassProSeason = curSeason;
    } else {
      donateRaw.seasonPassProSeason = 0;
    }
    base.donate = donateRaw;
    changed = true;
  }

  if (
    payload.refillBoostVault === true ||
    payload.clearBoostVaultCooldowns === true ||
    (typeof payload.addVaultTicketId === 'string' && payload.addVaultTicketId.trim())
  ) {
    const curVault = normalizeBoostVault(base.boostVault, nowMs);
    const nextTickets = { ...(curVault.tickets || {}) };
    let nextEnergy = curVault.energyPool;
    let nextStress = curVault.antistressPool;
    let nextShields = curVault.liquidationShields;
    let nextDailyEnergyUsed = curVault.dailyEnergyUsed;
    let nextDailyStressUsed = curVault.dailyStressUsed;

    if (payload.refillBoostVault === true) {
      nextEnergy = BOOST_VAULT_CAPS.energyPool;
      nextStress = BOOST_VAULT_CAPS.antistressPool;
      nextShields = BOOST_VAULT_CAPS.liquidationShields;
      for (const def of BOOST_VAULT_TICKETS) {
        nextTickets[def.id] = Math.min(def.maxStack, Math.max(0, nextTickets[def.id] || 0) + 1);
      }
      changed = true;
    }

    if (payload.clearBoostVaultCooldowns === true) {
      nextDailyEnergyUsed = 0;
      nextDailyStressUsed = 0;
      changed = true;
    }

    if (typeof payload.addVaultTicketId === 'string' && payload.addVaultTicketId.trim()) {
      const tid = payload.addVaultTicketId.trim() as BoostVaultTicketId;
      const def = BOOST_VAULT_TICKET_BY_ID[tid];
      if (!def) {
        return { ok: false, error: 'invalid_vault_ticket' };
      }
      nextTickets[tid] = Math.min(def.maxStack, Math.max(0, nextTickets[tid] || 0) + 1);
      changed = true;
    }

    base.boostVault = {
      ...curVault,
      energyPool: nextEnergy,
      antistressPool: nextStress,
      liquidationShields: nextShields,
      dailyEnergyUsed: nextDailyEnergyUsed,
      dailyStressUsed: nextDailyStressUsed,
      tickets: nextTickets,
    };
  }

  if (payload.setBanned !== undefined || payload.clearStrikes) {
    changed = true;
  }

  if (!changed) {
    return { ok: false, error: 'empty_grant' };
  }

  const prevRev = Number.isFinite(Number(base.adminRevision)) ? Math.floor(Number(base.adminRevision)) : 0;
  const prevSeq = Number.isFinite(Number(base.saveSeq)) ? Math.max(0, Math.floor(Number(base.saveSeq))) : 0;
  base.adminRevision = prevRev + 1;
  base.saveSeq = prevSeq + 1;

  return { ok: true, state: base };
}
