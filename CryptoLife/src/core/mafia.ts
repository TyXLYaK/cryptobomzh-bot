// Pure server-authoritative engine for "Крипто-Мафия" (Crypto Mafia) multiplayer rooms.
// Shared between the frontend types/UI metadata, local Bun backend, and Supabase Edge Function.

export type MafiaRoleId = 'citizen' | 'scammer' | 'don' | 'sheriff' | 'doctor' | 'blocker';
export type MafiaTeam = 'town' | 'mafia';
export type MafiaPhase = 'lobby' | 'role_reveal' | 'night' | 'day_discuss' | 'day_vote' | 'finished';
export type MafiaChatChannel = 'public' | 'mafia' | 'ghost' | 'system';

export interface MafiaRoleMeta {
  id: MafiaRoleId;
  team: MafiaTeam;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruShort: string;
  enShort: string;
  ruDesc: string;
  enDesc: string;
  hasNightAction: boolean;
  nightVerbRu?: string;
  nightVerbEn?: string;
}

export const MAFIA_MIN_PLAYERS = 5;
export const MAFIA_MAX_PLAYERS = 10;
export const MAFIA_ROLE_REVEAL_SEC = 10;
export const MAFIA_VOTE_SEC = 25;
export const MAFIA_ALLOWED_DISCUSS_SEC = [45, 60, 90] as const;
export const MAFIA_ALLOWED_NIGHT_SEC = [25, 30, 35] as const;
export const MAFIA_ALLOWED_ENTRY_FEE = [0, 5, 25] as const;

export const MAFIA_ROLES: Record<MafiaRoleId, MafiaRoleMeta> = {
  citizen: {
    id: 'citizen',
    team: 'town',
    icon: '🐹',
    ruTitle: 'Хомяк (Мирный)',
    enTitle: 'Retail Trader (Town)',
    ruShort: 'Мирный',
    enShort: 'Town',
    ruDesc: 'Обсуждай подозрения днём, читай поведение в чате и выгоняй скамеров голосованием.',
    enDesc: 'Debate suspects by day, spot lies in chat, and vote scammers out.',
    hasNightAction: false,
  },
  scammer: {
    id: 'scammer',
    team: 'mafia',
    icon: '🎭',
    ruTitle: 'Скамер (Мафия)',
    enTitle: 'Scammer (Mafia)',
    ruShort: 'Скамер',
    enShort: 'Scammer',
    ruDesc: 'Ночью общайся с подельниками в секретном чате и выбирай жертву взлома. Днём притворяйся мирным.',
    enDesc: 'Coordinate in secret Mafia chat at night and pick a target to hack. Blend in by day.',
    hasNightAction: true,
    nightVerbRu: 'Взломать',
    nightVerbEn: 'Hack',
  },
  don: {
    id: 'don',
    team: 'mafia',
    icon: '🐋',
    ruTitle: 'Кит-Дон (Глава Мафии)',
    enTitle: 'Whale Don (Mafia Boss)',
    ruShort: 'Кит-Дон',
    enShort: 'Whale Don',
    ruDesc: 'Глава скамеров: твой голос решает ничью ночью, а при проверке Белым Хакером ты выглядишь «Чистым»!',
    enDesc: 'Mafia leader: your vote breaks night ties, and White Hacker checks read you as Clean!',
    hasNightAction: true,
    nightVerbRu: 'Заказать взлом',
    nightVerbEn: 'Order Hack',
  },
  sheriff: {
    id: 'sheriff',
    team: 'town',
    icon: '🕵️',
    ruTitle: 'Белый Хакер (Комиссар)',
    enTitle: 'White Hacker (Detective)',
    ruShort: 'Хакер',
    enShort: 'Hacker',
    ruDesc: 'Каждую ночь проверяй одного игрока и узнавай, Скамер он или Чист (Кит-Дон маскируется под чистого).',
    enDesc: 'Inspect one player each night to learn if they are a Scammer or Clean (Whale Don appears Clean).',
    hasNightAction: true,
    nightVerbRu: 'Проверить',
    nightVerbEn: 'Inspect',
  },
  doctor: {
    id: 'doctor',
    team: 'town',
    icon: '🛡️',
    ruTitle: 'Админ (Доктор)',
    enTitle: 'Cold Wallet Admin (Doctor)',
    ruShort: 'Админ',
    enShort: 'Doctor',
    ruDesc: 'Ночью поставь защиту одному игроку, спасая от взлома скамеров. Нельзя защищать одного и того же 2 ночи подряд.',
    enDesc: 'Shield one player each night from a Mafia hack. Cannot protect the same player two nights in a row.',
    hasNightAction: true,
    nightVerbRu: 'Защитить',
    nightVerbEn: 'Shield',
  },
  blocker: {
    id: 'blocker',
    team: 'town',
    icon: '⚡',
    ruTitle: 'ДДоСер (Блокер)',
    enTitle: 'DDoSer (Roleblocker)',
    ruShort: 'ДДоСер',
    enShort: 'Blocker',
    ruDesc: 'Ночью отключи сеть выбранному игроку — его ночное действие сорвётся. Нельзя блокировать одного и того же 2 ночи подряд.',
    enDesc: 'Cut one player’s connection at night so their night ability fails. Cannot block the same target twice in a row.',
    hasNightAction: true,
    nightVerbRu: 'ЗаДДоСить',
    nightVerbEn: 'DDoS Block',
  },
};

export interface MafiaRoomConfig {
  discussSec: number;
  nightSec: number;
  revealRoleOnDeath: boolean;
  entryFeeUsd: number;
}

export interface MafiaNightActions {
  /** Mafia member userId -> chosen victim userId */
  mafiaVotes: Record<string, number>;
  /** Doctor userId -> protected userId */
  doctorTarget?: number;
  /** Sheriff userId -> checked userId */
  sheriffTarget?: number;
  /** Blocker userId -> blocked userId */
  blockerTarget?: number;
}

export interface MafiaSheriffCheck {
  round: number;
  targetUserId: number;
  targetNick: string;
  isScammer: boolean;
  blocked?: boolean;
}

export interface MafiaServerGameState {
  nightActions: MafiaNightActions;
  lastDoctorTarget: number | null;
  lastBlockerTarget: number | null;
  sheriffChecks: MafiaSheriffCheck[];
  readyToVoteIds: number[];
  lastSummaryRu: string;
  lastSummaryEn: string;
  eliminatedLastRoundId: number | null;
  history: Array<{
    round: number;
    phase: 'night' | 'day_vote';
    ru: string;
    en: string;
  }>;
  potUsd?: number;
  payoutSettled?: boolean;
}

export interface MafiaPlayerRow {
  userId: number;
  seat: number;
  nick: string;
  avatar: string;
  isReady: boolean;
  alive: boolean;
  role: MafiaRoleId | '';
  votedForUserId: number | null;
  lastSeenAt: string;
}

export interface MafiaMessageRow {
  id: number;
  channel: MafiaChatChannel;
  userId: number | null;
  senderName: string;
  avatar: string;
  text: string;
  createdAt: string;
}

export interface MafiaRoomSummary {
  id: number;
  code: string;
  title: string;
  hostUserId: number;
  hostNick: string;
  isPublic: boolean;
  hasPassword: boolean;
  maxPlayers: number;
  playerCount: number;
  status: MafiaPhase;
  roundNum: number;
  discussSec: number;
  nightSec: number;
  revealRoleOnDeath: boolean;
  entryFeeUsd: number;
  isJoined: boolean;
}

export interface MafiaPublicPlayerView {
  userId: number;
  seat: number;
  nick: string;
  avatar: string;
  isHost: boolean;
  isSelf: boolean;
  isReady: boolean;
  alive: boolean;
  /** Strictly visible ONLY to self, fellow Mafia (for Mafia teammates), dead if revealRoleOnDeath, or when finished. */
  role: MafiaRoleId | null;
  votedForUserId: number | null;
  votesAgainst: number;
  isOnline: boolean;
}

export interface MafiaRoomView {
  id: number;
  code: string;
  title: string;
  hostUserId: number;
  isPublic: boolean;
  hasPassword: boolean;
  maxPlayers: number;
  status: MafiaPhase;
  roundNum: number;
  phaseEndsAt: string | null;
  secLeft: number;
  winner: '' | MafiaTeam;
  config: MafiaRoomConfig;
  players: MafiaPublicPlayerView[];
  me: {
    userId: number;
    isHost: boolean;
    alive: boolean;
    role: MafiaRoleId | null;
    isReady: boolean;
    readyToVote: boolean;
    myNightTarget: number | null;
    myVoteTarget: number | null;
    canVote: boolean;
    canActNight: boolean;
    lastBlockedSelfTarget: number | null;
    sheriffChecks: MafiaSheriffCheck[];
    mafiaTeammateIds: number[];
    mafiaTeamVotes: Record<string, number>;
  };
  readyToVoteCount: number;
  aliveCount: number;
  potUsd: number;
  lastSummaryRu: string;
  lastSummaryEn: string;
  history: Array<{ round: number; phase: 'night' | 'day_vote'; ru: string; en: string }>;
  messages: Array<{
    id: number;
    channel: MafiaChatChannel;
    userId: number | null;
    senderName: string;
    avatar: string;
    text: string;
    createdAt: string;
    isSelf: boolean;
  }>;
}

export function isMafiaTeamRole(role: MafiaRoleId | '' | null | undefined): boolean {
  return role === 'scammer' || role === 'don';
}

export function normalizeMafiaEntryFee(raw: unknown): number {
  const n = Number(raw);
  return (MAFIA_ALLOWED_ENTRY_FEE as readonly number[]).includes(n) ? n : 0;
}

export function normalizeMafiaConfig(raw: unknown): MafiaRoomConfig {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const dRaw = Number(rec.discussSec);
  const nRaw = Number(rec.nightSec);
  const discussSec = (MAFIA_ALLOWED_DISCUSS_SEC as readonly number[]).includes(dRaw) ? dRaw : 60;
  const nightSec = (MAFIA_ALLOWED_NIGHT_SEC as readonly number[]).includes(nRaw) ? nRaw : 30;
  const revealRoleOnDeath = rec.revealRoleOnDeath === false ? false : true;
  const entryFeeUsd = normalizeMafiaEntryFee(rec.entryFeeUsd);
  return { discussSec, nightSec, revealRoleOnDeath, entryFeeUsd };
}

export function createEmptyMafiaGameState(): MafiaServerGameState {
  return {
    nightActions: { mafiaVotes: {} },
    lastDoctorTarget: null,
    lastBlockerTarget: null,
    sheriffChecks: [],
    readyToVoteIds: [],
    lastSummaryRu: '',
    lastSummaryEn: '',
    eliminatedLastRoundId: null,
    history: [],
    potUsd: 0,
    payoutSettled: false,
  };
}

export function normalizeMafiaGameState(raw: unknown): MafiaServerGameState {
  const base = createEmptyMafiaGameState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rec = raw as Record<string, unknown>;
  const na = rec.nightActions && typeof rec.nightActions === 'object' ? (rec.nightActions as Record<string, unknown>) : {};
  const rawVotes = na.mafiaVotes && typeof na.mafiaVotes === 'object' ? (na.mafiaVotes as Record<string, unknown>) : {};
  const mafiaVotes: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawVotes)) {
    const num = Number(v);
    if (Number.isSafeInteger(num) && num > 0) mafiaVotes[k] = num;
  }
  return {
    nightActions: {
      mafiaVotes,
      doctorTarget: Number.isSafeInteger(Number(na.doctorTarget)) && Number(na.doctorTarget) > 0 ? Number(na.doctorTarget) : undefined,
      sheriffTarget: Number.isSafeInteger(Number(na.sheriffTarget)) && Number(na.sheriffTarget) > 0 ? Number(na.sheriffTarget) : undefined,
      blockerTarget: Number.isSafeInteger(Number(na.blockerTarget)) && Number(na.blockerTarget) > 0 ? Number(na.blockerTarget) : undefined,
    },
    lastDoctorTarget:
      Number.isSafeInteger(Number(rec.lastDoctorTarget)) && Number(rec.lastDoctorTarget) > 0
        ? Number(rec.lastDoctorTarget)
        : null,
    lastBlockerTarget:
      Number.isSafeInteger(Number(rec.lastBlockerTarget)) && Number(rec.lastBlockerTarget) > 0
        ? Number(rec.lastBlockerTarget)
        : null,
    sheriffChecks: Array.isArray(rec.sheriffChecks)
      ? (rec.sheriffChecks as MafiaSheriffCheck[]).slice(-15)
      : [],
    readyToVoteIds: Array.isArray(rec.readyToVoteIds)
      ? Array.from(
          new Set(
            rec.readyToVoteIds
              .map((v) => Number(v))
              .filter((n) => Number.isSafeInteger(n) && n > 0)
          )
        )
      : [],
    lastSummaryRu: typeof rec.lastSummaryRu === 'string' ? rec.lastSummaryRu.slice(0, 320) : '',
    lastSummaryEn: typeof rec.lastSummaryEn === 'string' ? rec.lastSummaryEn.slice(0, 320) : '',
    eliminatedLastRoundId:
      Number.isSafeInteger(Number(rec.eliminatedLastRoundId)) && Number(rec.eliminatedLastRoundId) > 0
        ? Number(rec.eliminatedLastRoundId)
        : null,
    history: Array.isArray(rec.history)
      ? (rec.history as MafiaServerGameState['history']).slice(-24)
      : [],
    potUsd: Math.max(0, Math.floor(Number(rec.potUsd) || 0)),
    payoutSettled: Boolean(rec.payoutSettled),
  };
}

/**
 * Balanced classic Mafia role pool scaled for 5..10 players.
 * 5: 1 scammer, 1 sheriff, 1 doctor, 2 citizens
 * 6: 1 scammer, 1 sheriff, 1 doctor, 3 citizens
 * 7: 1 don, 1 scammer, 1 sheriff, 1 doctor, 3 citizens
 * 8: 1 don, 1 scammer, 1 sheriff, 1 doctor, 1 blocker, 3 citizens
 * 9: 1 don, 1 scammer, 1 sheriff, 1 doctor, 1 blocker, 4 citizens
 * 10: 1 don, 2 scammers, 1 sheriff, 1 doctor, 1 blocker, 4 citizens
 */
export function buildMafiaRolePool(playerCount: number): MafiaRoleId[] {
  const n = Math.max(MAFIA_MIN_PLAYERS, Math.min(MAFIA_MAX_PLAYERS, Math.floor(playerCount)));
  const pool: MafiaRoleId[] = [];
  if (n <= 6) {
    pool.push('scammer', 'sheriff', 'doctor');
  } else if (n === 7) {
    pool.push('don', 'scammer', 'sheriff', 'doctor');
  } else if (n <= 9) {
    pool.push('don', 'scammer', 'sheriff', 'doctor', 'blocker');
  } else {
    pool.push('don', 'scammer', 'scammer', 'sheriff', 'doctor', 'blocker');
  }
  while (pool.length < n) {
    pool.push('citizen');
  }
  return pool;
}

/** Fisher-Yates shuffle using crypto.getRandomValues when available. */
export function shuffleMafiaRoles(roles: MafiaRoleId[], randomFn?: () => number): MafiaRoleId[] {
  const arr = [...roles];
  const nextRand =
    randomFn ||
    (() => {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] / 0x1_0000_0000;
    });
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function generateMafiaRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

export function sanitizeMafiaRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function sanitizeMafiaRoomTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36);
}

export function sanitizeMafiaChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
}

/** Salted SHA-256 hash for optional room passwords (format: "saltHex:hashHex"). */
export async function hashRoomPassword(password: string): Promise<string> {
  const clean = password.trim().slice(0, 24);
  if (!clean) return '';
  const saltBytes = new Uint8Array(12);
  crypto.getRandomValues(saltBytes);
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const data = new TextEncoder().encode(`mafia_pw:${saltHex}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${saltHex}:${hashHex}`;
}

export async function verifyRoomPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return true;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  const clean = (password || '').trim().slice(0, 24);
  if (!clean) return false;
  const data = new TextEncoder().encode(`mafia_pw:${saltHex}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const actualHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export function evaluateMafiaWinner(players: Pick<MafiaPlayerRow, 'alive' | 'role'>[]): '' | MafiaTeam {
  let aliveMafia = 0;
  let aliveTown = 0;
  for (const p of players) {
    if (!p.alive) continue;
    if (isMafiaTeamRole(p.role)) aliveMafia += 1;
    else aliveTown += 1;
  }
  if (aliveMafia === 0) return 'town';
  if (aliveMafia >= aliveTown) return 'mafia';
  return '';
}

export function areAllNightActionsSubmitted(
  players: MafiaPlayerRow[],
  gs: MafiaServerGameState
): boolean {
  const alivePlayers = players.filter((p) => p.alive);
  const aliveMafia = alivePlayers.filter((p) => isMafiaTeamRole(p.role));
  if (aliveMafia.length > 0) {
    const allMafiaVoted = aliveMafia.every((m) => {
      const target = gs.nightActions.mafiaVotes[String(m.userId)];
      return Number.isSafeInteger(target) && target > 0;
    });
    if (!allMafiaVoted) return false;
  }
  const aliveDoctor = alivePlayers.find((p) => p.role === 'doctor');
  if (aliveDoctor && !gs.nightActions.doctorTarget) return false;
  const aliveSheriff = alivePlayers.find((p) => p.role === 'sheriff');
  if (aliveSheriff && !gs.nightActions.sheriffTarget) return false;
  const aliveBlocker = alivePlayers.find((p) => p.role === 'blocker');
  if (aliveBlocker && !gs.nightActions.blockerTarget) return false;
  return true;
}

export interface NightResolutionResult {
  killedUserId: number | null;
  savedByDoctor: boolean;
  summaryRu: string;
  summaryEn: string;
  nextState: MafiaServerGameState;
}

export function resolveMafiaNight(
  roundNum: number,
  players: MafiaPlayerRow[],
  gs: MafiaServerGameState,
  config: MafiaRoomConfig
): NightResolutionResult {
  const byId = new Map<number, MafiaPlayerRow>(players.map((p) => [p.userId, p]));
  const alivePlayers = players.filter((p) => p.alive);
  const aliveIds = new Set(alivePlayers.map((p) => p.userId));

  // 1. Resolve Blocker (DDoS)
  const blocker = alivePlayers.find((p) => p.role === 'blocker');
  const blockedUserId =
    blocker && gs.nightActions.blockerTarget && aliveIds.has(gs.nightActions.blockerTarget)
      ? gs.nightActions.blockerTarget
      : null;

  // 2. Resolve Doctor (Heal) — fails if Doctor was DDoS-blocked
  const doctor = alivePlayers.find((p) => p.role === 'doctor');
  const doctorBlocked = Boolean(doctor && blockedUserId === doctor.userId);
  const healedUserId =
    doctor && !doctorBlocked && gs.nightActions.doctorTarget && aliveIds.has(gs.nightActions.doctorTarget)
      ? gs.nightActions.doctorTarget
      : null;

  // 3. Resolve Mafia kill vote — blocked Mafia members lose their vote; Don breaks ties
  const aliveMafia = alivePlayers.filter((p) => isMafiaTeamRole(p.role));
  const voteCounts = new Map<number, number>();
  let donChoice: number | null = null;

  for (const m of aliveMafia) {
    if (blockedUserId === m.userId) continue; // blocked by DDoSer
    const target = gs.nightActions.mafiaVotes[String(m.userId)];
    if (!target || !aliveIds.has(target)) continue;
    if (isMafiaTeamRole(byId.get(target)?.role)) continue; // mafia cannot kill teammates
    voteCounts.set(target, (voteCounts.get(target) || 0) + 1);
    if (m.role === 'don') donChoice = target;
  }

  let mafiaTargetId: number | null = null;
  let bestVotes = 0;
  let tiedTargets: number[] = [];
  for (const [targetId, cnt] of voteCounts.entries()) {
    if (cnt > bestVotes) {
      bestVotes = cnt;
      tiedTargets = [targetId];
    } else if (cnt === bestVotes) {
      tiedTargets.push(targetId);
    }
  }
  if (tiedTargets.length === 1) {
    mafiaTargetId = tiedTargets[0];
  } else if (tiedTargets.length > 1) {
    mafiaTargetId = donChoice && tiedTargets.includes(donChoice) ? donChoice : tiedTargets[0];
  }

  // 4. Resolve Sheriff check — fails if Sheriff was DDoS-blocked; Don looks Clean!
  const sheriff = alivePlayers.find((p) => p.role === 'sheriff');
  const nextChecks = [...gs.sheriffChecks];
  if (sheriff && gs.nightActions.sheriffTarget && aliveIds.has(gs.nightActions.sheriffTarget)) {
    const targetPlayer = byId.get(gs.nightActions.sheriffTarget);
    if (targetPlayer) {
      if (blockedUserId === sheriff.userId) {
        nextChecks.push({
          round: roundNum,
          targetUserId: targetPlayer.userId,
          targetNick: targetPlayer.nick,
          isScammer: false,
          blocked: true,
        });
      } else {
        // Whale Don appears clean to the White Hacker!
        const detectedScammer = targetPlayer.role === 'scammer';
        nextChecks.push({
          round: roundNum,
          targetUserId: targetPlayer.userId,
          targetNick: targetPlayer.nick,
          isScammer: detectedScammer,
          blocked: false,
        });
      }
    }
  }

  // 5. Apply kill vs shield
  let killedUserId: number | null = null;
  let savedByDoctor = false;
  let summaryRu = '🌅 Ночь прошла тихо — все кошельки на месте.';
  let summaryEn = '🌅 Quiet night — every wallet stayed intact.';

  if (mafiaTargetId) {
    const victim = byId.get(mafiaTargetId);
    if (healedUserId === mafiaTargetId) {
      savedByDoctor = true;
      summaryRu = `🛡️ Ночью скамеры атаковали ${victim?.nick || 'игрока'}, но Админ вовремя перехватил взлом! Все живы.`;
      summaryEn = `🛡️ Scammers attacked ${victim?.nick || 'a player'} tonight, but the Admin shielded the wallet! Everyone survived.`;
    } else if (victim) {
      killedUserId = victim.userId;
      const roleMeta = victim.role ? MAFIA_ROLES[victim.role] : null;
      const roleSuffixRu = config.revealRoleOnDeath && roleMeta ? ` (${roleMeta.icon} ${roleMeta.ruShort})` : '';
      const roleSuffixEn = config.revealRoleOnDeath && roleMeta ? ` (${roleMeta.icon} ${roleMeta.enShort})` : '';
      summaryRu = `💀 Ночью у ${victim.nick}${roleSuffixRu} угнали сид-фразу — игрок выбыл из партии!`;
      summaryEn = `💀 ${victim.nick}${roleSuffixEn} had their seed phrase drained overnight — eliminated!`;
    }
  }

  const nextHistory = [
    ...gs.history,
    { round: roundNum, phase: 'night' as const, ru: summaryRu, en: summaryEn },
  ].slice(-24);

  return {
    killedUserId,
    savedByDoctor,
    summaryRu,
    summaryEn,
    nextState: {
      nightActions: { mafiaVotes: {} },
      lastDoctorTarget: healedUserId,
      lastBlockerTarget: blockedUserId,
      sheriffChecks: nextChecks.slice(-15),
      readyToVoteIds: [],
      lastSummaryRu: summaryRu,
      lastSummaryEn: summaryEn,
      eliminatedLastRoundId: killedUserId,
      history: nextHistory,
      potUsd: gs.potUsd ?? 0,
      payoutSettled: Boolean(gs.payoutSettled),
    },
  };
}

export interface DayVoteResolutionResult {
  eliminatedUserId: number | null;
  summaryRu: string;
  summaryEn: string;
  nextState: MafiaServerGameState;
}

export function resolveMafiaDayVote(
  roundNum: number,
  players: MafiaPlayerRow[],
  gs: MafiaServerGameState,
  config: MafiaRoomConfig
): DayVoteResolutionResult {
  const byId = new Map<number, MafiaPlayerRow>(players.map((p) => [p.userId, p]));
  const alivePlayers = players.filter((p) => p.alive);
  const aliveIds = new Set(alivePlayers.map((p) => p.userId));

  const tally = new Map<number, number>();
  let skipVotes = 0;

  for (const p of alivePlayers) {
    if (p.votedForUserId === 0 || p.votedForUserId === null) {
      skipVotes += 1;
    } else if (aliveIds.has(p.votedForUserId)) {
      tally.set(p.votedForUserId, (tally.get(p.votedForUserId) || 0) + 1);
    }
  }

  let topTarget: number | null = null;
  let topCount = 0;
  let tied = false;

  for (const [targetId, cnt] of tally.entries()) {
    if (cnt > topCount) {
      topCount = cnt;
      topTarget = targetId;
      tied = false;
    } else if (cnt === topCount) {
      tied = true;
    }
  }

  let eliminatedUserId: number | null = null;
  let summaryRu = '⚖️ Голоса разделились — город никого не выгнал. Наступает ночь.';
  let summaryEn = '⚖️ Votes were tied or skipped — nobody was banished. Night falls.';

  if (topTarget && !tied && topCount > skipVotes) {
    const target = byId.get(topTarget);
    if (target) {
      eliminatedUserId = target.userId;
      const roleMeta = target.role ? MAFIA_ROLES[target.role] : null;
      const roleSuffixRu = config.revealRoleOnDeath && roleMeta ? ` (${roleMeta.icon} ${roleMeta.ruShort})` : '';
      const roleSuffixEn = config.revealRoleOnDeath && roleMeta ? ` (${roleMeta.icon} ${roleMeta.enShort})` : '';
      summaryRu = `⚖️ Город забанил ${target.nick}${roleSuffixRu} (${topCount} гол.). Наступает ночь!`;
      summaryEn = `⚖️ Town banished ${target.nick}${roleSuffixEn} (${topCount} votes). Night falls!`;
    }
  } else if (skipVotes >= topCount && topCount > 0) {
    summaryRu = '⚖️ Большинство решило пропустить голосование — все остаются. Наступает ночь.';
    summaryEn = '⚖️ Majority skipped the vote — everyone stays. Night falls.';
  }

  const nextHistory = [
    ...gs.history,
    { round: roundNum, phase: 'day_vote' as const, ru: summaryRu, en: summaryEn },
  ].slice(-24);

  return {
    eliminatedUserId,
    summaryRu,
    summaryEn,
    nextState: {
      ...gs,
      nightActions: { mafiaVotes: {} },
      readyToVoteIds: [],
      lastSummaryRu: summaryRu,
      lastSummaryEn: summaryEn,
      eliminatedLastRoundId: eliminatedUserId,
      history: nextHistory,
    },
  };
}

/**
 * Builds the strictly role-sanitized room payload for a specific authenticated viewer.
 * Guarantees secret Mafia roles, Mafia chat, Ghost chat, and Sheriff intel never leak.
 */
export function buildSanitizedMafiaRoomView(params: {
  room: {
    id: number;
    code: string;
    title: string;
    hostUserId: number;
    isPublic: boolean;
    hasPassword: boolean;
    maxPlayers: number;
    status: MafiaPhase;
    roundNum: number;
    phaseEndsAt: string | null;
    winner: '' | MafiaTeam;
    config: MafiaRoomConfig;
    gameState: MafiaServerGameState;
  };
  players: MafiaPlayerRow[];
  messages: MafiaMessageRow[];
  viewerUserId: number;
  nowMs?: number;
}): MafiaRoomView {
  const { room, players, messages, viewerUserId } = params;
  const nowMs = params.nowMs ?? Date.now();
  const viewer = players.find((p) => p.userId === viewerUserId) || null;
  const viewerRole: MafiaRoleId | null = viewer?.role ? (viewer.role as MafiaRoleId) : null;
  const viewerIsMafia = isMafiaTeamRole(viewerRole);
  const viewerAlive = viewer ? viewer.alive : false;
  const isFinished = room.status === 'finished';

  // Count votes against each player during vote/finished
  const votesAgainstMap = new Map<number, number>();
  if (room.status === 'day_vote' || room.status === 'finished') {
    for (const p of players) {
      if (p.alive && p.votedForUserId && p.votedForUserId > 0) {
        votesAgainstMap.set(p.votedForUserId, (votesAgainstMap.get(p.votedForUserId) || 0) + 1);
      }
    }
  }

  const publicPlayers: MafiaPublicPlayerView[] = [...players]
    .sort((a, b) => a.seat - b.seat)
    .map((p) => {
      const isSelf = p.userId === viewerUserId;
      const pRole = p.role ? (p.role as MafiaRoleId) : null;
      const canSeeRole =
        isFinished ||
        isSelf ||
        (!p.alive && room.config.revealRoleOnDeath) ||
        (viewerIsMafia && isMafiaTeamRole(pRole));

      const seenMs = Date.parse(p.lastSeenAt || '');
      const isOnline = Number.isFinite(seenMs) ? nowMs - seenMs <= 45_000 : true;

      return {
        userId: p.userId,
        seat: p.seat,
        nick: p.nick,
        avatar: p.avatar,
        isHost: p.userId === room.hostUserId,
        isSelf,
        isReady: p.isReady,
        alive: p.alive,
        role: canSeeRole ? pRole : null,
        votedForUserId:
          room.status === 'day_vote' || room.status === 'finished' ? p.votedForUserId : null,
        votesAgainst: votesAgainstMap.get(p.userId) || 0,
        isOnline,
      };
    });

  // Strict message channel filtering
  const filteredMessages = messages
    .filter((m) => {
      if (m.channel === 'public' || m.channel === 'system') return true;
      if (m.channel === 'mafia') return isFinished || viewerIsMafia;
      if (m.channel === 'ghost') return isFinished || (viewer !== null && !viewerAlive);
      return false;
    })
    .map((m) => ({
      id: m.id,
      channel: m.channel,
      userId: m.userId,
      senderName: m.senderName,
      avatar: m.avatar,
      text: m.text,
      createdAt: m.createdAt,
      isSelf: m.userId === viewerUserId,
    }));

  // Viewer's private night action state
  let myNightTarget: number | null = null;
  let lastBlockedSelfTarget: number | null = null;
  if (viewer && viewerAlive && viewerRole) {
    if (isMafiaTeamRole(viewerRole)) {
      myNightTarget = room.gameState.nightActions.mafiaVotes[String(viewer.userId)] ?? null;
    } else if (viewerRole === 'doctor') {
      myNightTarget = room.gameState.nightActions.doctorTarget ?? null;
      lastBlockedSelfTarget = room.gameState.lastDoctorTarget;
    } else if (viewerRole === 'sheriff') {
      myNightTarget = room.gameState.nightActions.sheriffTarget ?? null;
    } else if (viewerRole === 'blocker') {
      myNightTarget = room.gameState.nightActions.blockerTarget ?? null;
      lastBlockedSelfTarget = room.gameState.lastBlockerTarget;
    }
  }

  const mafiaTeammateIds = viewerIsMafia
    ? players.filter((p) => isMafiaTeamRole(p.role)).map((p) => p.userId)
    : [];

  const mafiaTeamVotes: Record<string, number> = viewerIsMafia
    ? { ...room.gameState.nightActions.mafiaVotes }
    : {};

  const endsMs = room.phaseEndsAt ? Date.parse(room.phaseEndsAt) : Number.NaN;
  const secLeft = Number.isFinite(endsMs) ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000)) : 0;
  const aliveCount = players.filter((p) => p.alive).length;

  return {
    id: room.id,
    code: room.code,
    title: room.title,
    hostUserId: room.hostUserId,
    isPublic: room.isPublic,
    hasPassword: room.hasPassword,
    maxPlayers: room.maxPlayers,
    status: room.status,
    roundNum: room.roundNum,
    phaseEndsAt: room.phaseEndsAt,
    secLeft,
    winner: room.winner,
    config: room.config,
    players: publicPlayers,
    me: {
      userId: viewerUserId,
      isHost: viewerUserId === room.hostUserId,
      alive: viewerAlive,
      role: viewerRole,
      isReady: viewer?.isReady ?? false,
      readyToVote: room.gameState.readyToVoteIds.includes(viewerUserId),
      myNightTarget,
      myVoteTarget: viewer?.votedForUserId ?? null,
      canVote: room.status === 'day_vote' && viewerAlive,
      canActNight:
        room.status === 'night' &&
        viewerAlive &&
        Boolean(viewerRole && MAFIA_ROLES[viewerRole].hasNightAction),
      lastBlockedSelfTarget,
      sheriffChecks: viewerRole === 'sheriff' || isFinished ? room.gameState.sheriffChecks : [],
      mafiaTeammateIds,
      mafiaTeamVotes,
    },
    readyToVoteCount: room.gameState.readyToVoteIds.filter((uid) =>
      players.some((p) => p.userId === uid && p.alive)
    ).length,
    aliveCount,
    potUsd: Math.max(0, Math.floor(Number(room.gameState.potUsd) || 0)),
    lastSummaryRu: room.gameState.lastSummaryRu,
    lastSummaryEn: room.gameState.lastSummaryEn,
    history: room.gameState.history,
    messages: filteredMessages,
  };
}

/** Parses "[MAFIA_INVITE:CODE]" invite marker in global/clan chat messages. */
export function parseMafiaInviteChatText(text: string): { code: string; body: string } | null {
  const m = /^\[MAFIA_INVITE:([A-Z0-9]{4,8})\]\s*(.*)$/s.exec(text.trim());
  if (!m) return null;
  return { code: m[1], body: m[2].trim() };
}
