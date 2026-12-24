export type Lang = 'ru' | 'en';
export type CoinId =
  | 'BTC'
  | 'ETH'
  | 'SOL'
  | 'TON'
  | 'PEPE'
  | 'BNB'
  | 'XRP'
  | 'DOGE'
  | 'ADA'
  | 'AVAX'
  | 'LINK'
  | 'DOT'
  | 'TRX'
  | 'LTC'
  | 'NEAR'
  | 'APT'
  | 'SUI'
  | 'ARB'
  | 'SHIB'
  | 'WIF';
export type TabId = 'home' | 'market' | 'p2p' | 'city' | 'social' | 'friends' | 'pass' | 'clans' | 'tournaments' | 'minigames' | 'donate' | 'referral';
export type MinigameId = 'mafia' | 'battleship' | 'race';
export type CitySubtab = 'shop' | 'money' | 'jobs';
export type ClanSubtab = 'hq' | 'research' | 'roster' | 'war' | 'browse';
export type ClanResearchBranchId = 'trading' | 'mind' | 'p2p' | 'whale' | 'hustle';
export type SocialSubtab = 'top' | 'season' | 'medals';
export type DonateTab = 'avatars' | 'cosmetics' | 'boosts' | 'cash';
export type AvatarRarity = 'rare' | 'epic' | 'legend' | 'mythic';
export type MarketTradeTab = 'futures' | 'spot' | 'options' | 'listing' | 'p2p' | 'staking' | 'grid';
export type OptionDirection = 'up' | 'down';
export type OptionDurationSec = 30 | 60;
export type SpotOrderMode = 'market' | 'limit';
export type ChartStyle = 'line' | 'candles';
export type SpotSide = 'buy' | 'sell';
export type FeatureUnlockId =
  | 'bank'
  | 'staking'
  | 'p2p'
  | 'limit_orders'
  | 'options'
  | 'grid_bot'
  | 'social'
  | 'listing'
  | 'futures'
  | 'clans';

export interface PremiumAvatarDef {
  id: string;
  emoji: string;
  imageUrl?: string;
  bgClass: string;
  accentClass: string;
  rarity: AvatarRarity;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  stars: number;
}

export interface LeagueDef {
  id: string;
  minSeasonPoints: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  endCashReward: number;
  cosmeticId?: string;
}

export interface CosmeticDef {
  id: string;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  ringClass: string;
  accentTextClass: string;
  donateOnly?: boolean;
  seasonExclusive?: boolean;
}

export interface MessageFrameDef {
  id: string;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  bubbleClass: string;
  selfBubbleClass: string;
  senderClass: string;
  badge?: string;
  donateOnly?: boolean;
  seasonExclusive?: boolean;
}

export type ClanRoleId = 'leader' | 'deputy' | 'officer' | 'veteran' | 'member';
export type ClanRoleIcons = Partial<Record<ClanRoleId, string>>;
export type ClanRoleLabels = Partial<Record<ClanRoleId, string>> & {
  __icons?: ClanRoleIcons;
  __announcement?: string;
  __announcementBy?: string;
  __announcementAt?: string;
  __research?: string[];
};

export interface ClanRoleDef {
  id: ClanRoleId;
  rank: number;
  icon: string;
  defaultRu: string;
  defaultEn: string;
  ruPerms: string;
  enPerms: string;
  canEditMotto: boolean;
  canInvite: boolean;
  canKickBelow: boolean;
  canAssignRolesBelow: boolean;
  canRenameRoles: boolean;
}

export type DonateBoostId =
  | 'boost_focus_24h'
  | 'boost_energy_24h'
  | 'boost_job_24h'
  | 'boost_trader_24h'
  | 'boost_vip_7d';

export interface DonateState {
  activeBoosts: Partial<Record<DonateBoostId, number>>;
  dailyCashPacksDate: string;
  dailyCashPacksCount: number;
  totalStarsSpent: number;
  claimedChargeIds: string[];
  starsBalance?: number;
  dailyAdsDate?: string;
  dailyAdsCount?: number;
  seasonPassProSeason?: number;
  starterPackClaimed?: boolean;
}

export interface SeasonMedal {
  id: string;
  season: number;
  rank: number;
  leagueId: string;
  icon: string;
  ruTitle: string;
  enTitle: string;
  points: number;
  earnedAt: string;
}

export interface SyndicateDef {
  id: string;
  tag: string;
  icon: string;
  ruName: string;
  enName: string;
  ruMotto: string;
  enMotto: string;
  bonusRu: string;
  bonusEn: string;
  baseDailyPnl: number;
  memberCount: number;
}

export interface CustomSyndicate {
  tag: string;
  name: string;
  icon: string;
  motto?: string;
  founderUserId?: string;
  founderName?: string;
  isFounder?: boolean;
  role?: ClanRoleId;
  roleLabels?: ClanRoleLabels;
}

export interface WhaleWaveState {
  hourIndex: number;
  isActive: boolean;
  secLeft: number;
  coinId: CoinId;
  direction: 'pump' | 'dump';
  magnitudePct: number;
  pulseIndex: number;
  nextRerollSec: number;
}

export interface SeasonClockState {
  seasonNumber: number;
  secLeft: number;
  daysLeft: number;
  hoursLeft: number;
  minsLeft: number;
  progressPct: number;
}

export type ClanWeeklyContractId = 'cw_trades' | 'cw_minigames' | 'cw_treasury';

export interface ClanWeeklyContractDef {
  id: ClanWeeklyContractId;
  metric: 'trades' | 'minigames' | 'treasuryUsd';
  target: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  clanXpReward: number;
  clanTreasuryReward: number;
  memberVaultEnergy?: number;
  memberVaultStress?: number;
  memberSeasonPts: number;
}

export interface ClanWeeklyContractsProgress {
  weekKey: string;
  trades: number;
  minigames: number;
  treasuryUsd: number;
  completedIds: string[];
  claimedContractIds: string[];
}

export interface Coin {
  id: CoinId;
  name: string;
  full: string;
  icon: string;
  price: number;
  prevPrice: number;
  vol: number;
  history: number[];
}

export interface NewsItem {
  id: string;
  ru: string;
  en: string;
  impactRu: string;
  impactEn: string;
  effects: Partial<Record<CoinId, number>>;
}

export interface NewsHistoryEntry {
  day: number;
  text: string;
}

export interface DailyEvent {
  id: string;
  icon?: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  jobBonusMult: number;
  scamBonus: number;
  p2pLimitMult?: number;
  seasonPtsMult?: number;
  dailyTaskCashMult?: number;
  sleepFocusBonus?: number;
  sleepStressRelief?: number;
  liquidDepthMult?: number;
}

export interface DailyTask {
  id: string;
  statKey: 'tradesToday' | 'jobsToday' | 'p2pDealsToday' | 'minigamesToday';
  target: number;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  rewardCash: number;
  rewardFocus: number;
  rewardStress: number;
}

export interface WeeklyTask {
  id: string;
  statKey: 'tradesWeek' | 'jobsWeek' | 'p2pWeek' | 'minigamesWeek';
  target: number;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  rewardCash: number;
  rewardSeasonPts: number;
  rewardFocus: number;
  rewardStress: number;
}

export interface SeasonPassReward {
  cash?: number;
  focus?: number;
  stress?: number;
  boostId?: DonateBoostId;
  boostHours?: number;
  liquidationShields?: number;
}

export interface SeasonPassTierDef {
  tier: number;
  points: number;
  free: SeasonPassReward;
  pro: SeasonPassReward;
}

export interface StreakReward {
  day: number;
  cash: number;
  focus: number;
  stress: number;
}

export interface CareerTier {
  id: string;
  minNetWorth: number;
  bonusCash: number;
  ruTitle: string;
  enTitle: string;
  icon: string;
}

export interface StreetEventChoice {
  id: 'a' | 'b';
  ruLabel: string;
  enLabel: string;
  ruHint: string;
  enHint: string;
  minCash?: number;
  minFocus?: number;
}

export interface StreetEventDef {
  id: string;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  choices: [StreetEventChoice, StreetEventChoice];
}

export interface ActiveStreetEvent {
  eventId: string;
  expiresAtMs: number;
}

export type SideJobId = 'dogwalk' | 'courier' | 'barista' | 'promo' | 'loader' | 'qa_test';

export interface ActiveSideJob {
  job: SideJobId;
  startedAtMs: number;
  endsAtMs: number;
  durationSec: number;
  payout: number;
  stressGain: number;
}

export interface SpotLimitOrder {
  id: string;
  side: SpotSide;
  coinId: CoinId;
  qty: number;
  targetPrice: number;
  lockedUsd: number;
  lockedCoinQty: number;
  /** Snapshot of avgEntryPrices[coinId] when a sell limit order was placed. */
  entryPrice?: number;
  createdAtMs: number;
}

export interface SpotProtectionOrder {
  tpPct: number | null;
  slPct: number | null;
  trailingPct: number | null;
  peakPrice: number;
  createdAtMs: number;
}

export interface TradingChallengeState {
  slotId: number;
  coinId: CoinId;
  startedAtMs: number;
  startNetWorth: number;
  targetRoiPct: number;
  tradesOnCoin: number;
  bestRoiPct: number;
  claimed: boolean;
  /** Non-trade cash windfalls (tasks, streaks, side jobs, pass, referrals) excluded from sprint ROI. */
  excludedCashDelta?: number;
}

export interface TradeHistoryEntry {
  id: string;
  kind: 'spot' | 'limit' | 'futures';
  side: 'buy' | 'sell' | 'long' | 'short';
  coinId: CoinId;
  qty: number;
  price: number;
  pnlUsd: number | null;
  leverage?: number;
  day: number;
  time: string;
}

export type StakingTermId = 'flex' | 'lock_24h' | 'lock_72h';

export interface StakingPosition {
  id: string;
  coinId: CoinId;
  termId: StakingTermId;
  /** Principal coins locked in staking */
  principalQty: number;
  /** Entry coin USD price when staked (for live PnL & risk tracking) */
  entryPrice: number;
  /** Locked APR percentage (e.g. 24.5 = 24.5% annual) at stake open / last compound */
  aprPct: number;
  /** Timestamp when position was opened */
  startedAtMs: number;
  /** Timestamp when lock expires (equals startedAtMs for flex) */
  unlockAtMs: number;
  /** Timestamp from which unclaimed rewards are currently accruing */
  lastClaimAtMs: number;
  /** Total reward coins already claimed or compounded on this position */
  totalRewardClaimedQty: number;
  /** When set, position is in unbonding cooldown (0% yield, price still moves) until this timestamp */
  unbondingEndsAtMs?: number;
}

export interface StakingHistoryEntry {
  id: string;
  kind: 'claim' | 'compound' | 'unbond_start' | 'unstake' | 'early_unstake';
  coinId: CoinId;
  termId: StakingTermId;
  principalQty: number;
  rewardQty: number;
  penaltyQty: number;
  /** USD value of reward (or net delta) at execution time */
  rewardUsd: number;
  penaltyUsd: number;
  day: number;
  time: string;
}

export interface P2PSeller {
  id: string;
  nick: string;
  avatar: string;
  coinId: CoinId;
  qty: number;
  dailyUsdLimit: number;
  priceMult: number;
  badge: string;
  badgeEn: string;
  method: string;
  methodEn: string;
  scamChance: number;
}

export interface ScamTemplate {
  id: string;
  nick: string;
  avatar: string;
  coinId: CoinId;
  baseQty: number;
  priceMult: number;
  badge: string;
  badgeEn: string;
  method: string;
  methodEn: string;
  scamChance: number;
}

export interface P2POfferResolved {
  id: string;
  nick: string;
  avatar: string;
  coinId: CoinId;
  qty: number;
  dailyUsdLimit?: number;
  priceMult: number;
  badge: string;
  badgeEn: string;
  method: string;
  methodEn: string;
  scamChance: number;
}

export interface UserP2POrder {
  id: string;
  side: 'buy' | 'sell';
  coinId: CoinId;
  qty: number;
  rate: number;
  method: string;
  lockedUsd: number;
  lockedCoinQty: number;
  createdAtMs: number;
  fillAtMs: number;
}

export interface P2PLogEntry {
  day: number;
  text: string;
}

export interface ShopBonus {
  maxFocusBonus?: number;
  maxStressBonus?: number;
  focusRegenSecCut?: number;
  focusRegenAmountBonus?: number;
  stressReliefSecCut?: number;
  stressReliefAmountBonus?: number;
  foodFocusBonus?: number;
  foodStressRelief?: number;
  sleepFocusBonus?: number;
  sleepStressRelief?: number;
  dayFocusBonus?: number;
  dayStressRelief?: number;
  jobMult?: number;
  jobFocusMult?: number;
  slipCut?: number;
  tradeEdge?: number;
  p2pEdge?: number;
  stressMult?: number;
}

export interface ConsumableItem {
  id: string;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  focusGain: number;
  stressGain: number;
  ruDesc: string;
  enDesc: string;
}

export interface UpgradeItem {
  id: string;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  ruDesc: string;
  enDesc: string;
  bonus: ShopBonus;
}

export interface HousingItem {
  id: string;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  weeklyUpkeep: number;
  bankLoanLimit: number;
  maxLimitOrders: number;
  ruDesc: string;
  enDesc: string;
  bonus: ShopBonus;
}

export interface CarItem {
  id: string;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  weeklyUpkeep: number;
  ruDesc: string;
  enDesc: string;
  bonus: ShopBonus;
}

export interface ClothingItem {
  id: string;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  ruDesc: string;
  enDesc: string;
  bonus: ShopBonus;
}

export interface FuturesPosition {
  coinId: CoinId;
  side: 'long' | 'short';
  entryPrice: number;
  margin: number;
  leverage: number;
  tpPct: number | null;
  slPct: number | null;
  openedAtMs?: number;
}

export interface ReferralInvitee {
  id: string;
  nick: string;
  avatar: string;
  joinedAtMs: number;
  tradesCount: number;
  day: number;
  netWorth: number;
  qualified: boolean;
  rewardClaimed: boolean;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  hidden?: boolean;
}

export interface ReferralMilestoneDef {
  id: string;
  requiredQualified: number;
  rewardCash: number;
  rewardFocus: number;
  cosmeticId?: string;
  ruTitle: string;
  enTitle: string;
}

export interface ReferralState {
  myCode: string;
  referredByCode: string | null;
  referredAtMs: number | null;
  inviteeBonusClaimed: boolean;
  invitees: ReferralInvitee[];
  claimedMilestoneIds: string[];
  dailyClaimsDate: string;
  dailyClaimsCount: number;
  totalClaimedInvitees: number;
  lastClaimAtMs: number;
  deviceFingerprint: string;
}

export type BoostVaultTicketId =
  | 'ticket_vip_24h'
  | 'ticket_focus_24h'
  | 'ticket_energy_24h'
  | 'ticket_job_24h'
  | 'ticket_trader_24h';

export interface BoostVaultState {
  energyPool: number;
  antistressPool: number;
  tickets: Partial<Record<BoostVaultTicketId, number>>;
  liquidationShields?: number;
  dailyUsedDate: string;
  dailyEnergyUsed: number;
  dailyStressUsed: number;
}

export type ListingTier = 1 | 2 | 3;
export type ListingRoundPhase = 'subscription' | 'trading' | 'cooldown';

export interface ActiveListingPos {
  roundId: number;
  tokenId: string;
  ticker: string;
  tier: ListingTier;
  investedUsd: number;
  netStakeUsd: number;
  entryPrice: number;
  tokenQty: number;
}

export interface ListingHistoryEntry {
  id: string;
  roundId: number;
  ticker: string;
  tier: ListingTier;
  investedUsd: number;
  sellMult: number;
  athMult: number;
  payoutUsd: number;
  pnlUsd: number;
  autoSettled: boolean;
  day: number;
  time: string;
}

export interface ActiveOptionPos {
  id: string;
  coinId: CoinId;
  direction: OptionDirection;
  durationSec: OptionDurationSec;
  strikePrice: number;
  stake: number;
  payoutMult: number;
  openedAtMs: number;
  expiresAtMs: number;
}

export interface OptionHistoryEntry {
  id: string;
  coinId: CoinId;
  direction: OptionDirection;
  durationSec: OptionDurationSec;
  strikePrice: number;
  closePrice: number;
  stake: number;
  payoutMult: number;
  outcome: 'win' | 'loss' | 'tie';
  payoutUsd: number;
  pnlUsd: number;
  day: number;
  time: string;
}

export interface ChatMessage {
  id: string;
  userId?: string;
  sender: string;
  avatar: string;
  text: string;
  time: string;
  role?: string;
  tag?: string;
  isSelf?: boolean;
  isOnline?: boolean;
  messageFrameId?: string;
  nameStyleId?: string;
}

export interface AchievementDef {
  id: string;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  check: (s: GameState, coins: Coin[]) => boolean;
}

export interface NotificationPrefs {
  trading: boolean;
  social: boolean;
  retention: boolean;
}

export interface GameState {
  lang: Lang;
  soundEnabled: boolean;
  musicEnabled?: boolean;
  hapticsEnabled?: boolean;
  tgNotificationsEnabled?: boolean;
  tgNotifPrefs?: NotificationPrefs;
  dailyPnlHistory?: Record<string, number>;
  avatar: string;
  activeTab: TabId;
  citySubtab: CitySubtab;
  socialSubtab: SocialSubtab;
  marketTradeTab: MarketTradeTab;
  chartStyle: ChartStyle;
  p2pDealAmounts: Record<string, number>;
  p2pSellerUsedToday: Record<string, number>;
  shopConsumablesOpen: boolean;
  shopUpgradesOpen: boolean;
  shopHousingOpen: boolean;
  shopCarsOpen: boolean;
  housingId: string;
  carId: string;
  clothingId: string;
  ownedClothingIds: string[];
  listingStakeAmount: number;
  activeListing: ActiveListingPos | null;
  listingHistory: ListingHistoryEntry[];
  listingLastSettledRoundId: number;
  optionStakeAmount: number;
  optionDurationSec: OptionDurationSec;
  activeOption: ActiveOptionPos | null;
  optionHistory: OptionHistoryEntry[];
  selectedCoin: CoinId;
  spotSide: SpotSide;
  spotQty: number;
  leverage: number;
  sleptToday: boolean;
  sleepSecLeft: number;
  activeSideJob: ActiveSideJob | null;
  balance: number;
  debt: number;
  loanBorrowAmount: number;
  loanRepayAmount: number;
  focus: number;
  /** Calm / mental reserve counting down from maxStress (calm/full) to 0 (tilt/empty), matching focus. */
  stress: number;
  /** 2 = reserve scale (maxStress -> 0). Missing/1 = legacy ascending scale (0 -> maxStress), auto-migrated in hydrateState. */
  stressScaleVersion?: number;
  day: number;
  daySecLeft: number;
  rentDaysLeft: number;
  holdings: Record<CoinId, number>;
  avgEntryPrices: Partial<Record<CoinId, number>>;
  spotLimitOrders: SpotLimitOrder[];
  spotProtections?: Partial<Record<CoinId, SpotProtectionOrder>>;
  tradingChallenge?: TradingChallengeState | null;
  tradeHistory: TradeHistoryEntry[];
  stakingPositions?: StakingPosition[];
  stakingHistory?: StakingHistoryEntry[];
  stakingStreak?: number;
  lastStakingClaimDate?: string | null;
  gridBots?: GridBotPosition[];
  gridBotHistory?: GridBotHistoryEntry[];
  futuresPos: FuturesPosition | null;
  upgrades: Record<string, boolean>;
  userP2pOrders: UserP2POrder[];
  p2pActivityLog: P2PLogEntry[];
  newsIndex: number;
  newsSecLeft: number;
  newsAnalyzedIds: string[];
  newsHistory: NewsHistoryEntry[];
  dailyStats: {
    tradesToday: number;
    jobsToday: number;
    p2pDealsToday: number;
    p2pUserOrdersToday: number;
    minigamesToday?: number;
  };
  dailyQuestDate?: string;
  claimedDailyTaskIds: string[];
  weeklyQuestKey?: string;
  weeklyStats?: {
    tradesWeek: number;
    jobsWeek: number;
    p2pWeek: number;
    minigamesWeek: number;
  };
  claimedWeeklyTaskIds?: string[];
  seasonPassClaimedFree?: number[];
  seasonPassClaimedPro?: number[];
  loginStreak: number;
  lastStreakClaimDate: string | null;
  claimedCareerTierIds: string[];
  activeStreetEvent: ActiveStreetEvent | null;
  nextStreetEventInSec: number;
  rngSeed: number;
  rngCounter: number;
  stats: {
    tradesCount: number;
    futuresOpened: number;
    p2pDealsCount: number;
    streetEventsResolved: number;
    mafiaWins?: number;
    mafiaGames?: number;
    battleshipWins?: number;
    battleshipGames?: number;
    battleshipBotWins?: number;
    raceWins?: number;
    racePodiums?: number;
    raceGames?: number;
    raceMmr?: number;
    minigameWinStreak?: number;
    minigameBestStreak?: number;
    minigameStreakRewards?: number;
    seasonMinigameWins?: number;
    seasonMinigameGames?: number;
    exchangeProfitTotal?: number;
  };
  peakNetWorth: number;
  activeSeasonNumber: number;
  seasonStartNetWorth: number;
  seasonBonusPoints: number;
  seasonP2pProfit?: number;
  seasonPeakPoints: number;
  clanSubtab?: ClanSubtab;
  seasonMedals: SeasonMedal[];
  unlockedCosmetics: string[];
  equippedCosmeticId: string;
  unlockedMessageFrames: string[];
  equippedMessageFrameId: string;
  unlockedNameStyles?: string[];
  equippedNameStyleId?: string;
  unlockedUiThemes?: string[];
  equippedUiThemeId?: string;
  unlockedAvatars: string[];
  unlockedStickerPacks?: string[];
  syndicateId: string;
  customSyndicate: CustomSyndicate | null;
  clanCooldownUntilMs: number;
  clanXp: number;
  clanTreasury: number;
  clanContribTotal: number;
  clanUpgrades: Record<string, boolean>;
  dailyTournamentDate: string;
  dailyTournamentPnl: number;
  dailyTournamentWins: number;
  gameOverReason: 'bankruptcy' | null;
  chatMessages: ChatMessage[];
  clanChatMessages: ChatMessage[];
  unreadChat: boolean;
  unreadClanChat: boolean;
  profileHidden: boolean;
  referral: ReferralState;
  donate: DonateState;
  boostVault?: BoostVaultState;
  tutorialDone: boolean;
  tutorialStep: number;
  seenFeatureTutorials: FeatureUnlockId[];
  storySeenIds: string[];
  adminRevision?: number;
  saveSeq?: number;
  lastPassiveAtMs?: number;
  lastSpotTradeAtMs?: number;
  p2pTrust?: {
    ratingPct: number | null;
    ratedDeals: number;
    scamStrikes: number;
    dealsToday: number;
    completionPct?: number | null;
    avgResponseSec?: number | null;
    speedPct?: number | null;
    seasonNumber?: number;
    prevSeasonRatingPct?: number | null;
    likesCount?: number;
    dislikesCount?: number;
    autoSleepMin?: number;
    manualOffline?: boolean;
  };
}

export type GridBotPresetId = 'narrow' | 'balanced' | 'wide';
export type GridBotStatus = 'active' | 'out_above' | 'out_below';

export interface GridBotFill {
  side: 'buy' | 'sell';
  levelIdx: number;
  price: number;
  qty: number;
  profitUsd: number;
  time: string;
}

export interface GridBotPosition {
  id: string;
  coinId: CoinId;
  lowerPrice: number;
  upperPrice: number;
  levels: number;
  initialBudgetUsd: number;
  entryPrice: number;
  cashReserveUsd: number;
  coinQty: number;
  lastLevelIdx: number;
  realizedProfitUsd: number;
  totalProfitHarvestedUsd: number;
  tradesCount: number;
  stopLossBelowPct: number | null;
  startedAtMs: number;
  lastFillAtMs: number;
  lastEvalAtMs?: number;
  recentFills: GridBotFill[];
}

export interface GridBotHistoryEntry {
  id: string;
  coinId: CoinId;
  reason: 'manual' | 'stop_loss' | 'harvest';
  initialBudgetUsd: number;
  returnedUsd: number;
  pnlUsd: number;
  tradesCount: number;
  day: number;
  time: string;
}
