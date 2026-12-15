// Pure server-authoritative engine for 1v1 "Морской бой" (Crypto Battleship) rooms.
// Shared between frontend UI, local Bun server, and mirrored into Supabase Edge Function.

export type BattleshipPhase = 'waiting' | 'placing' | 'playing' | 'finished';
export type BattleshipDir = 'H' | 'V';
export type BattleshipShotKind = 'miss' | 'hit' | 'sunk' | 'auto_miss';
export type BattleshipSkillId = 'sonar' | 'torpedo_h' | 'torpedo_v' | 'cross';

export interface BattleshipSkillCharges {
  sonar: number;
  torpedo: number;
  cross: number;
}

export interface BattleshipSonarScan {
  x: number;
  y: number;
  count: number; // intact enemy ship cells inside 3x3 around (x, y)
}

export interface BattleshipShip {
  x: number; // 0..9 (column)
  y: number; // 0..9 (row)
  len: number; // 1..4
  dir: BattleshipDir;
}

export interface BattleshipShot {
  x: number;
  y: number;
  kind: BattleshipShotKind;
}

export interface BattleshipServerState {
  hostShips: BattleshipShip[];
  guestShips: BattleshipShip[];
  hostShots: BattleshipShot[]; // shots fired BY host AT guest's board
  guestShots: BattleshipShot[]; // shots fired BY guest AT host's board
  hostSkills: BattleshipSkillCharges;
  guestSkills: BattleshipSkillCharges;
  hostSonarScans: BattleshipSonarScan[];
  guestSonarScans: BattleshipSonarScan[];
  rematchVotes: number[];
  lastEventRu: string;
  lastEventEn: string;
  entryFeeUsd?: number;
  potUsd?: number;
  payoutSettled?: boolean;
}

export interface BattleshipMessageRow {
  id: number;
  userId: number | null;
  senderName: string;
  avatar: string;
  text: string;
  createdAt: string;
}

export interface BattleshipRoomSummary {
  id: number;
  code: string;
  title: string;
  hostUserId: number;
  hostNick: string;
  hostAvatar: string;
  guestUserId: number | null;
  guestNick: string;
  isPublic: boolean;
  hasPassword: boolean;
  status: BattleshipPhase;
  turnSec: number;
  entryFeeUsd: number;
  isJoined: boolean;
}

export interface BattleshipRoomView {
  id: number;
  code: string;
  title: string;
  isPublic: boolean;
  hasPassword: boolean;
  status: BattleshipPhase;
  turnSec: number;
  entryFeeUsd: number;
  potUsd: number;
  turnUserId: number | null;
  winnerUserId: number | null;
  phaseEndsAt: string | null;
  secLeft: number;
  lastEventRu: string;
  lastEventEn: string;
  host: {
    userId: number;
    nick: string;
    avatar: string;
    ready: boolean;
    isOnline: boolean;
  };
  guest: {
    userId: number;
    nick: string;
    avatar: string;
    ready: boolean;
    isOnline: boolean;
  } | null;
  me: {
    userId: number;
    side: 'host' | 'guest';
    isHost: boolean;
    isMyTurn: boolean;
    myReady: boolean;
    opponentReady: boolean;
    myShips: BattleshipShip[];
    /** Shots opponent fired at my board */
    incomingShots: BattleshipShot[];
    /** Shots I fired at opponent's board */
    myShots: BattleshipShot[];
    /** STRICT FOG OF WAR: Only sunk opponent ships during play; full fleet only when status === 'finished' */
    revealedEnemyShips: BattleshipShip[];
    myShipsRemaining: number;
    enemyShipsRemaining: number;
    mySkills: BattleshipSkillCharges;
    enemySkills: BattleshipSkillCharges;
    mySonarScans: BattleshipSonarScan[];
    rematchVoted: boolean;
    opponentRematchVoted: boolean;
  };
  messages: Array<{
    id: number;
    userId: number | null;
    senderName: string;
    avatar: string;
    text: string;
    createdAt: string;
    isSelf: boolean;
    isSystem: boolean;
  }>;
}

export const BS_GRID_SIZE = 10;
export const BS_FLEET_LENGTHS = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1] as const;
export const BS_TOTAL_SHIP_CELLS = 20;
export const BS_PLACE_SEC = 90;
export const BS_ALLOWED_TURN_SEC = [25, 40, 60] as const;
export const BS_ALLOWED_ENTRY_FEE = [0, 5, 25] as const;
export const BS_COL_LABELS_RU = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'] as const;
export const BS_COL_LABELS_EN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

export function createDefaultBattleshipSkills(): BattleshipSkillCharges {
  return { sonar: 1, torpedo: 1, cross: 1 };
}

export function formatBattleshipCoord(x: number, y: number, lang: 'ru' | 'en'): string {
  const col = lang === 'en' ? BS_COL_LABELS_EN[x] || '?' : BS_COL_LABELS_RU[x] || '?';
  return `${col}${y + 1}`;
}

export function generateBattleshipRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

export function sanitizeBattleshipRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function sanitizeBattleshipTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36);
}

export function sanitizeBattleshipChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

export function normalizeBattleshipTurnSec(raw: unknown): number {
  const n = Number(raw);
  return (BS_ALLOWED_TURN_SEC as readonly number[]).includes(n) ? n : 40;
}

export function normalizeBattleshipEntryFee(raw: unknown): number {
  const n = Number(raw);
  return (BS_ALLOWED_ENTRY_FEE as readonly number[]).includes(n) ? n : 0;
}

export async function hashBattleshipPassword(password: string): Promise<string> {
  const clean = password.trim().slice(0, 24);
  if (!clean) return '';
  const saltBytes = new Uint8Array(12);
  crypto.getRandomValues(saltBytes);
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const data = new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${saltHex}:${hashHex}`;
}

export async function verifyBattleshipPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return true;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  const clean = (password || '').trim().slice(0, 24);
  if (!clean) return false;
  const data = new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`);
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

export function createEmptyBattleshipState(): BattleshipServerState {
  return {
    hostShips: [],
    guestShips: [],
    hostShots: [],
    guestShots: [],
    hostSkills: createDefaultBattleshipSkills(),
    guestSkills: createDefaultBattleshipSkills(),
    hostSonarScans: [],
    guestSonarScans: [],
    rematchVotes: [],
    lastEventRu: '',
    lastEventEn: '',
    entryFeeUsd: 0,
    potUsd: 0,
    payoutSettled: false,
  };
}

export function normalizeBattleshipState(raw: unknown): BattleshipServerState {
  const base = createEmptyBattleshipState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rec = raw as Record<string, unknown>;
  const parseShips = (arr: unknown): BattleshipShip[] => {
    if (!Array.isArray(arr)) return [];
    const out: BattleshipShip[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const x = Number(r.x);
      const y = Number(r.y);
      const len = Number(r.len);
      const dir = r.dir === 'V' ? 'V' : 'H';
      if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(len)) {
        out.push({ x, y, len, dir });
      }
    }
    return out;
  };
  const parseShots = (arr: unknown): BattleshipShot[] => {
    if (!Array.isArray(arr)) return [];
    const out: BattleshipShot[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const x = Number(r.x);
      const y = Number(r.y);
      const k = r.kind;
      if (
        Number.isInteger(x) &&
        Number.isInteger(y) &&
        x >= 0 &&
        x < BS_GRID_SIZE &&
        y >= 0 &&
        y < BS_GRID_SIZE &&
        (k === 'miss' || k === 'hit' || k === 'sunk' || k === 'auto_miss')
      ) {
        out.push({ x, y, kind: k });
      }
    }
    return out;
  };
  const parseSkills = (obj: unknown): BattleshipSkillCharges => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return createDefaultBattleshipSkills();
    }
    const r = obj as Record<string, unknown>;
    const clampCharge = (v: unknown) =>
      Number.isInteger(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : 1;
    return {
      sonar: clampCharge(r.sonar),
      torpedo: clampCharge(r.torpedo),
      cross: clampCharge(r.cross),
    };
  };
  const parseScans = (arr: unknown): BattleshipSonarScan[] => {
    if (!Array.isArray(arr)) return [];
    const out: BattleshipSonarScan[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const x = Number(r.x);
      const y = Number(r.y);
      const count = Number(r.count);
      if (
        Number.isInteger(x) &&
        Number.isInteger(y) &&
        Number.isInteger(count) &&
        x >= 0 &&
        x < BS_GRID_SIZE &&
        y >= 0 &&
        y < BS_GRID_SIZE &&
        count >= 0 &&
        count <= 9
      ) {
        out.push({ x, y, count });
      }
    }
    return out;
  };
  return {
    hostShips: parseShips(rec.hostShips),
    guestShips: parseShips(rec.guestShips),
    hostShots: parseShots(rec.hostShots),
    guestShots: parseShots(rec.guestShots),
    hostSkills: parseSkills(rec.hostSkills),
    guestSkills: parseSkills(rec.guestSkills),
    hostSonarScans: parseScans(rec.hostSonarScans),
    guestSonarScans: parseScans(rec.guestSonarScans),
    rematchVotes: Array.isArray(rec.rematchVotes)
      ? rec.rematchVotes.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0)
      : [],
    lastEventRu: typeof rec.lastEventRu === 'string' ? rec.lastEventRu.slice(0, 220) : '',
    lastEventEn: typeof rec.lastEventEn === 'string' ? rec.lastEventEn.slice(0, 220) : '',
    entryFeeUsd: normalizeBattleshipEntryFee(rec.entryFeeUsd),
    potUsd: Math.max(0, Math.floor(Number(rec.potUsd) || 0)),
    payoutSettled: Boolean(rec.payoutSettled),
  };
}

export function getShipCells(ship: BattleshipShip): Array<{ x: number; y: number }> {
  const cells: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < ship.len; i++) {
    cells.push({
      x: ship.dir === 'H' ? ship.x + i : ship.x,
      y: ship.dir === 'V' ? ship.y + i : ship.y,
    });
  }
  return cells;
}

/** Checks if a single candidate ship can be added to a partial fleet without overlap or diagonal touching. */
export function canPlaceShipOnDraft(
  existingShips: BattleshipShip[],
  candidate: BattleshipShip
): boolean {
  if (!Number.isInteger(candidate.x) || !Number.isInteger(candidate.y)) return false;
  if (!Number.isInteger(candidate.len) || candidate.len < 1 || candidate.len > 4) return false;
  if (candidate.dir !== 'H' && candidate.dir !== 'V') return false;

  const cells = getShipCells(candidate);
  for (const c of cells) {
    if (c.x < 0 || c.x >= BS_GRID_SIZE || c.y < 0 || c.y >= BS_GRID_SIZE) return false;
  }

  const forbidden = new Set<string>();
  for (const s of existingShips) {
    for (const c of getShipCells(s)) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx >= 0 && nx < BS_GRID_SIZE && ny >= 0 && ny < BS_GRID_SIZE) {
            forbidden.add(`${nx},${ny}`);
          }
        }
      }
    }
  }

  for (const c of cells) {
    if (forbidden.has(`${c.x},${c.y}`)) return false;
  }
  return true;
}

/** Strict server validation for a complete classic 10-ship Battleship fleet. */
export function validateFleet(rawShips: unknown): { ok: true; ships: BattleshipShip[] } | { ok: false; error: string } {
  if (!Array.isArray(rawShips) || rawShips.length !== BS_FLEET_LENGTHS.length) {
    return { ok: false, error: 'invalid_fleet_count' };
  }

  const ships: BattleshipShip[] = [];
  for (const item of rawShips) {
    if (!item || typeof item !== 'object') return { ok: false, error: 'invalid_ship' };
    const r = item as Record<string, unknown>;
    const x = Number(r.x);
    const y = Number(r.y);
    const len = Number(r.len);
    const dir: BattleshipDir = r.dir === 'V' ? 'V' : r.dir === 'H' ? 'H' : 'H';
    if (r.dir !== 'H' && r.dir !== 'V') return { ok: false, error: 'invalid_ship_dir' };
    const candidate: BattleshipShip = { x, y, len, dir };
    if (!canPlaceShipOnDraft(ships, candidate)) {
      return { ok: false, error: 'invalid_ship_placement' };
    }
    ships.push(candidate);
  }

  const expectedSorted = [...BS_FLEET_LENGTHS].sort((a, b) => b - a);
  const actualSorted = ships.map((s) => s.len).sort((a, b) => b - a);
  for (let i = 0; i < expectedSorted.length; i++) {
    if (expectedSorted[i] !== actualSorted[i]) {
      return { ok: false, error: 'invalid_fleet_composition' };
    }
  }

  return { ok: true, ships };
}

/** Generates a random valid 10x10 fleet respecting classic no-touch rules. */
export function generateRandomFleet(): BattleshipShip[] {
  for (let attempt = 0; attempt < 80; attempt++) {
    const fleet: BattleshipShip[] = [];
    let ok = true;
    for (const len of BS_FLEET_LENGTHS) {
      let placed = false;
      for (let tries = 0; tries < 120; tries++) {
        const dir: BattleshipDir = Math.random() < 0.5 ? 'H' : 'V';
        const maxX = dir === 'H' ? BS_GRID_SIZE - len : BS_GRID_SIZE - 1;
        const maxY = dir === 'V' ? BS_GRID_SIZE - len : BS_GRID_SIZE - 1;
        const x = Math.floor(Math.random() * (maxX + 1));
        const y = Math.floor(Math.random() * (maxY + 1));
        const candidate: BattleshipShip = { x, y, len, dir };
        if (canPlaceShipOnDraft(fleet, candidate)) {
          fleet.push(candidate);
          placed = true;
          break;
        }
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok && fleet.length === BS_FLEET_LENGTHS.length) return fleet;
  }

  // Deterministic guaranteed-valid fallback fleet
  return [
    { x: 0, y: 0, len: 4, dir: 'H' },
    { x: 6, y: 0, len: 3, dir: 'H' },
    { x: 0, y: 2, len: 3, dir: 'H' },
    { x: 5, y: 2, len: 2, dir: 'H' },
    { x: 8, y: 2, len: 2, dir: 'H' },
    { x: 0, y: 4, len: 2, dir: 'H' },
    { x: 4, y: 4, len: 1, dir: 'H' },
    { x: 6, y: 4, len: 1, dir: 'H' },
    { x: 8, y: 4, len: 1, dir: 'H' },
    { x: 0, y: 6, len: 1, dir: 'H' },
  ];
}

export function isShipSunk(ship: BattleshipShip, shots: BattleshipShot[]): boolean {
  const hitSet = new Set(
    shots.filter((s) => s.kind === 'hit' || s.kind === 'sunk').map((s) => `${s.x},${s.y}`)
  );
  return getShipCells(ship).every((c) => hitSet.has(`${c.x},${c.y}`));
}

export function countRemainingShips(ships: BattleshipShip[], shots: BattleshipShot[]): number {
  let alive = 0;
  for (const s of ships) {
    if (!isShipSunk(s, shots)) alive += 1;
  }
  return alive;
}

export interface BattleshipShotResult {
  ok: true;
  outcome: 'miss' | 'hit' | 'sunk';
  sunkShip: BattleshipShip | null;
  nextShots: BattleshipShot[];
  allSunk: boolean;
}

export function applyBattleshipShot(
  targetShips: BattleshipShip[],
  existingShots: BattleshipShot[],
  x: number,
  y: number
): BattleshipShotResult | { ok: false; error: string } {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID_SIZE || y < 0 || y >= BS_GRID_SIZE) {
    return { ok: false, error: 'invalid_coord' };
  }
  const existing = existingShots.find((s) => s.x === x && s.y === y);
  if (existing && existing.kind !== 'auto_miss') {
    return { ok: false, error: 'already_shot' };
  }
  if (existing && existing.kind === 'auto_miss') {
    return { ok: false, error: 'already_shot' };
  }

  let hitShip: BattleshipShip | null = null;
  for (const ship of targetShips) {
    if (getShipCells(ship).some((c) => c.x === x && c.y === y)) {
      hitShip = ship;
      break;
    }
  }

  const nextShots: BattleshipShot[] = existingShots.map((s) => ({ ...s }));
  if (!hitShip) {
    nextShots.push({ x, y, kind: 'miss' });
    return { ok: true, outcome: 'miss', sunkShip: null, nextShots, allSunk: false };
  }

  nextShots.push({ x, y, kind: 'hit' });

  const sunk = isShipSunk(hitShip, nextShots);
  if (!sunk) {
    return { ok: true, outcome: 'hit', sunkShip: null, nextShots, allSunk: false };
  }

  // Upgrade all cells of this sunk ship to 'sunk' and auto-mark 8-neighbor perimeter as 'auto_miss'
  const sunkKeys = new Set(getShipCells(hitShip).map((c) => `${c.x},${c.y}`));
  for (const s of nextShots) {
    if (sunkKeys.has(`${s.x},${s.y}`)) {
      s.kind = 'sunk';
    }
  }

  const occupiedShotKeys = new Set(nextShots.map((s) => `${s.x},${s.y}`));
  for (const c of getShipCells(hitShip)) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const key = `${nx},${ny}`;
        if (
          nx >= 0 &&
          nx < BS_GRID_SIZE &&
          ny >= 0 &&
          ny < BS_GRID_SIZE &&
          !occupiedShotKeys.has(key)
        ) {
          occupiedShotKeys.add(key);
          nextShots.push({ x: nx, y: ny, kind: 'auto_miss' });
        }
      }
    }
  }

  const allSunk = countRemainingShips(targetShips, nextShots) === 0;
  return { ok: true, outcome: 'sunk', sunkShip: hitShip, nextShots, allSunk };
}

export function getBattleshipSkillCells(
  skill: BattleshipSkillId,
  x: number,
  y: number
): Array<{ x: number; y: number }> {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID_SIZE || y < 0 || y >= BS_GRID_SIZE) {
    return [];
  }
  const offsets: Array<[number, number]> =
    skill === 'sonar'
      ? [
          [-1, -1], [0, -1], [1, -1],
          [-1, 0], [0, 0], [1, 0],
          [-1, 1], [0, 1], [1, 1],
        ]
      : skill === 'torpedo_h'
        ? [[-1, 0], [0, 0], [1, 0]]
        : skill === 'torpedo_v'
          ? [[0, -1], [0, 0], [0, 1]]
          : [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

  const cells: Array<{ x: number; y: number }> = [];
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < BS_GRID_SIZE && ny >= 0 && ny < BS_GRID_SIZE) {
      cells.push({ x: nx, y: ny });
    }
  }
  return cells;
}

export function applyBattleshipSonar(
  targetShips: BattleshipShip[],
  existingShots: BattleshipShot[],
  existingScans: BattleshipSonarScan[],
  x: number,
  y: number
):
  | { ok: true; count: number; scan: BattleshipSonarScan; nextScans: BattleshipSonarScan[] }
  | { ok: false; error: string } {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID_SIZE || y < 0 || y >= BS_GRID_SIZE) {
    return { ok: false, error: 'invalid_coord' };
  }
  if (existingScans.some((sc) => sc.x === x && sc.y === y)) {
    return { ok: false, error: 'already_scanned' };
  }

  const hitKeys = new Set(
    existingShots.filter((s) => s.kind === 'hit' || s.kind === 'sunk').map((s) => `${s.x},${s.y}`)
  );
  const intactEnemyCells = new Set<string>();
  for (const ship of targetShips) {
    for (const c of getShipCells(ship)) {
      const k = `${c.x},${c.y}`;
      if (!hitKeys.has(k)) intactEnemyCells.add(k);
    }
  }

  let count = 0;
  for (const cell of getBattleshipSkillCells('sonar', x, y)) {
    if (intactEnemyCells.has(`${cell.x},${cell.y}`)) count += 1;
  }

  const scan: BattleshipSonarScan = { x, y, count };
  return { ok: true, count, scan, nextScans: [...existingScans, scan] };
}

export interface BattleshipSalvoResult {
  ok: true;
  outcome: 'miss' | 'hit' | 'sunk';
  hitCount: number;
  missCount: number;
  sunkShips: BattleshipShip[];
  nextShots: BattleshipShot[];
  allSunk: boolean;
  keepTurn: boolean;
}

export function applyBattleshipSalvo(
  targetShips: BattleshipShip[],
  existingShots: BattleshipShot[],
  skill: 'torpedo_h' | 'torpedo_v' | 'cross',
  x: number,
  y: number
): BattleshipSalvoResult | { ok: false; error: string } {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID_SIZE || y < 0 || y >= BS_GRID_SIZE) {
    return { ok: false, error: 'invalid_coord' };
  }
  const taken = new Set(existingShots.map((s) => `${s.x},${s.y}`));
  const pattern = getBattleshipSkillCells(skill, x, y).filter((c) => !taken.has(`${c.x},${c.y}`));
  if (pattern.length === 0) {
    return { ok: false, error: 'already_shot' };
  }

  let runningShots = existingShots.map((s) => ({ ...s }));
  let hitCount = 0;
  let missCount = 0;
  const sunkShips: BattleshipShip[] = [];
  let allSunk = false;

  for (const c of pattern) {
    const res = applyBattleshipShot(targetShips, runningShots, c.x, c.y);
    if (!res.ok) continue;
    runningShots = res.nextShots;
    if (res.outcome === 'miss') {
      missCount += 1;
    } else if (res.outcome === 'hit') {
      hitCount += 1;
    } else if (res.outcome === 'sunk') {
      hitCount += 1;
      if (res.sunkShip) sunkShips.push(res.sunkShip);
      if (res.allSunk) {
        allSunk = true;
        break;
      }
    }
  }

  const outcome: 'miss' | 'hit' | 'sunk' =
    sunkShips.length > 0 ? 'sunk' : hitCount > 0 ? 'hit' : 'miss';
  const keepTurn = !allSunk && skill !== 'cross' && hitCount > 0;

  return {
    ok: true,
    outcome,
    hitCount,
    missCount,
    sunkShips,
    nextShots: runningShots,
    allSunk,
    keepTurn,
  };
}

export function pickRandomUnshotCell(existingShots: BattleshipShot[]): { x: number; y: number } | null {
  const taken = new Set(existingShots.map((s) => `${s.x},${s.y}`));
  const avail: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < BS_GRID_SIZE; y++) {
    for (let x = 0; x < BS_GRID_SIZE; x++) {
      if (!taken.has(`${x},${y}`)) avail.push({ x, y });
    }
  }
  if (avail.length === 0) return null;
  return avail[Math.floor(Math.random() * avail.length)] ?? avail[0];
}

function buildBotEmptySonarSet(sonarScans: BattleshipSonarScan[]): Set<string> {
  const cleared = new Set<string>();
  for (const sc of sonarScans) {
    if (sc.count === 0) {
      for (const c of getBattleshipSkillCells('sonar', sc.x, sc.y)) {
        cleared.add(`${c.x},${c.y}`);
      }
    }
  }
  return cleared;
}

/**
 * Smart hunt-and-target AI for solo 1v1 Battleship against the bot.
 * 1. If any unsunk 'hit' cells exist: extends aligned hit lines first, then orthogonal neighbors.
 * 2. Otherwise hunts with checkerboard parity ((x + y) % 2 === 0) before remaining single cells.
 */
export function pickBotBattleshipShot(
  existingShots: BattleshipShot[],
  sonarScans: BattleshipSonarScan[] = []
): { x: number; y: number } | null {
  const taken = new Set(existingShots.map((s) => `${s.x},${s.y}`));
  const clearedBySonar = buildBotEmptySonarSet(sonarScans);
  const inBoundsFree = (x: number, y: number): boolean =>
    x >= 0 && x < BS_GRID_SIZE && y >= 0 && y < BS_GRID_SIZE && !taken.has(`${x},${y}`);

  const activeHits = existingShots.filter((s) => s.kind === 'hit');
  if (activeHits.length > 0) {
    const lineTargets: Array<{ x: number; y: number }> = [];
    const seenLine = new Set<string>();
    const addLineTarget = (x: number, y: number) => {
      const k = `${x},${y}`;
      if (inBoundsFree(x, y) && !seenLine.has(k)) {
        seenLine.add(k);
        lineTargets.push({ x, y });
      }
    };

    if (activeHits.length >= 2) {
      const hitSet = new Set(activeHits.map((h) => `${h.x},${h.y}`));
      for (const h of activeHits) {
        if (hitSet.has(`${h.x + 1},${h.y}`) || hitSet.has(`${h.x - 1},${h.y}`)) {
          addLineTarget(h.x - 1, h.y);
          addLineTarget(h.x + 1, h.y);
        }
        if (hitSet.has(`${h.x},${h.y + 1}`) || hitSet.has(`${h.x},${h.y - 1}`)) {
          addLineTarget(h.x, h.y - 1);
          addLineTarget(h.x, h.y + 1);
        }
      }
    }
    if (lineTargets.length > 0) {
      const nonEmptyLine = lineTargets.filter((c) => !clearedBySonar.has(`${c.x},${c.y}`));
      const pickPool = nonEmptyLine.length > 0 ? nonEmptyLine : lineTargets;
      return pickPool[Math.floor(Math.random() * pickPool.length)] ?? pickPool[0];
    }

    const adjTargets: Array<{ x: number; y: number }> = [];
    const seenAdj = new Set<string>();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const h of activeHits) {
      for (const [dx, dy] of dirs) {
        const nx = h.x + dx;
        const ny = h.y + dy;
        const k = `${nx},${ny}`;
        if (inBoundsFree(nx, ny) && !seenAdj.has(k)) {
          seenAdj.add(k);
          adjTargets.push({ x: nx, y: ny });
        }
      }
    }
    if (adjTargets.length > 0) {
      const nonEmptyAdj = adjTargets.filter((c) => !clearedBySonar.has(`${c.x},${c.y}`));
      const pickPool = nonEmptyAdj.length > 0 ? nonEmptyAdj : adjTargets;
      return pickPool[Math.floor(Math.random() * pickPool.length)] ?? pickPool[0];
    }
  }

  // Prioritize unshot cells inside positive (>0) sonar scan zones when hunting
  const hotCells: Array<{ x: number; y: number }> = [];
  for (const sc of sonarScans) {
    if (sc.count <= 0) continue;
    for (const c of getBattleshipSkillCells('sonar', sc.x, sc.y)) {
      const k = `${c.x},${c.y}`;
      if (!taken.has(k) && !clearedBySonar.has(k)) {
        hotCells.push(c);
      }
    }
  }
  if (hotCells.length > 0) {
    const hotParity = hotCells.filter((c) => (c.x + c.y) % 2 === 0);
    const pool = hotParity.length > 0 ? hotParity : hotCells;
    return pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
  }

  const parityCells: Array<{ x: number; y: number }> = [];
  const otherCells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < BS_GRID_SIZE; y++) {
    for (let x = 0; x < BS_GRID_SIZE; x++) {
      const k = `${x},${y}`;
      if (taken.has(k) || clearedBySonar.has(k)) continue;
      if ((x + y) % 2 === 0) parityCells.push({ x, y });
      else otherCells.push({ x, y });
    }
  }
  const pool = parityCells.length > 0 ? parityCells : otherCells;
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
  }
  return pickRandomUnshotCell(existingShots);
}

export type BotBattleshipAction =
  | { type: 'shot'; x: number; y: number }
  | { type: 'skill'; skill: BattleshipSkillId; x: number; y: number };

/**
 * Picks either a balanced tactical skill or a smart hunt-and-target shot for the solo Bot.
 * Strictly obeys fog of war (never reads playerShips).
 */
export function pickBotBattleshipAction(
  existingShots: BattleshipShot[],
  botSkills: BattleshipSkillCharges,
  sonarScans: BattleshipSonarScan[]
): BotBattleshipAction | null {
  const taken = new Set(existingShots.map((s) => `${s.x},${s.y}`));
  const clearedBySonar = buildBotEmptySonarSet(sonarScans);
  const unshotCount = 100 - taken.size;
  const activeHits = existingShots.filter((s) => s.kind === 'hit');

  // 1. Tactical Sonar when hunting and plenty of board remains
  if (botSkills.sonar > 0 && activeHits.length === 0 && unshotCount >= 40 && Math.random() < 0.25) {
    const candidates: Array<{ x: number; y: number }> = [];
    for (let y = 1; y <= 8; y++) {
      for (let x = 1; x <= 8; x++) {
        if (sonarScans.some((s) => s.x === x && s.y === y)) continue;
        const zone = getBattleshipSkillCells('sonar', x, y);
        const free = zone.filter((c) => !taken.has(`${c.x},${c.y}`) && !clearedBySonar.has(`${c.x},${c.y}`));
        if (free.length >= 7) candidates.push({ x, y });
      }
    }
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
      return { type: 'skill', skill: 'sonar', x: pick.x, y: pick.y };
    }
  }

  // 2. Torpedo along an active hit line (or across a hot sonar zone)
  if (botSkills.torpedo > 0 && activeHits.length >= 1 && Math.random() < 0.45) {
    const hitSet = new Set(activeHits.map((h) => `${h.x},${h.y}`));
    const hAnchor = activeHits.find((h) => hitSet.has(`${h.x + 1},${h.y}`) || hitSet.has(`${h.x - 1},${h.y}`));
    if (hAnchor) {
      for (const cx of [hAnchor.x - 1, hAnchor.x, hAnchor.x + 1]) {
        if (cx < 0 || cx >= BS_GRID_SIZE) continue;
        const cells = getBattleshipSkillCells('torpedo_h', cx, hAnchor.y).filter((c) => !taken.has(`${c.x},${c.y}`));
        if (cells.length >= 2) return { type: 'skill', skill: 'torpedo_h', x: cx, y: hAnchor.y };
      }
    }
    const vAnchor = activeHits.find((h) => hitSet.has(`${h.x},${h.y + 1}`) || hitSet.has(`${h.x},${h.y - 1}`));
    if (vAnchor) {
      for (const cy of [vAnchor.y - 1, vAnchor.y, vAnchor.y + 1]) {
        if (cy < 0 || cy >= BS_GRID_SIZE) continue;
        const cells = getBattleshipSkillCells('torpedo_v', vAnchor.x, cy).filter((c) => !taken.has(`${c.x},${c.y}`));
        if (cells.length >= 2) return { type: 'skill', skill: 'torpedo_v', x: vAnchor.x, y: cy };
      }
    }
  }

  // 3. Cross Salvo to break open unexplored sea (ends turn, balanced!)
  if (botSkills.cross > 0 && activeHits.length === 0 && unshotCount >= 26 && Math.random() < 0.2) {
    const candidates: Array<{ x: number; y: number }> = [];
    for (let y = 1; y <= 8; y++) {
      for (let x = 1; x <= 8; x++) {
        const free = getBattleshipSkillCells('cross', x, y).filter(
          (c) => !taken.has(`${c.x},${c.y}`) && !clearedBySonar.has(`${c.x},${c.y}`)
        );
        if (free.length >= 4) candidates.push({ x, y });
      }
    }
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
      return { type: 'skill', skill: 'cross', x: pick.x, y: pick.y };
    }
  }

  const shot = pickBotBattleshipShot(existingShots, sonarScans);
  if (!shot) return null;
  return { type: 'shot', x: shot.x, y: shot.y };
}

/**
 * Strictly fog-of-war sanitized room view for a specific authenticated participant.
 * Guarantees opponent's un-sunk ships NEVER leak over the wire before the match ends.
 */
export function buildSanitizedBattleshipView(params: {
  room: {
    id: number;
    code: string;
    title: string;
    isPublic: boolean;
    hasPassword: boolean;
    status: BattleshipPhase;
    turnSec: number;
    turnUserId: number | null;
    winnerUserId: number | null;
    phaseEndsAt: string | null;
    hostUserId: number;
    hostNick: string;
    hostAvatar: string;
    hostReady: boolean;
    hostLastSeen: string;
    guestUserId: number | null;
    guestNick: string;
    guestAvatar: string;
    guestReady: boolean;
    guestLastSeen: string | null;
    gameState: BattleshipServerState;
  };
  messages: BattleshipMessageRow[];
  viewerUserId: number;
  nowMs?: number;
}): BattleshipRoomView {
  const { room, messages, viewerUserId } = params;
  const nowMs = params.nowMs ?? Date.now();
  const isHost = viewerUserId === room.hostUserId;
  const side: 'host' | 'guest' = isHost ? 'host' : 'guest';
  const gs = room.gameState;

  const myShips = isHost ? gs.hostShips : gs.guestShips;
  const enemyShips = isHost ? gs.guestShips : gs.hostShips;
  const myShots = isHost ? gs.hostShots : gs.guestShots;
  const incomingShots = isHost ? gs.guestShots : gs.hostShots;

  const isFinished = room.status === 'finished';
  const revealedEnemyShips = isFinished
    ? enemyShips
    : enemyShips.filter((ship) => isShipSunk(ship, myShots));

  const endsMs = room.phaseEndsAt ? Date.parse(room.phaseEndsAt) : Number.NaN;
  const secLeft = Number.isFinite(endsMs) ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000)) : 0;

  const hostSeenMs = Date.parse(room.hostLastSeen || '');
  const guestSeenMs = room.guestLastSeen ? Date.parse(room.guestLastSeen) : Number.NaN;
  const opponentId = isHost ? room.guestUserId : room.hostUserId;

  return {
    id: room.id,
    code: room.code,
    title: room.title,
    isPublic: room.isPublic,
    hasPassword: room.hasPassword,
    status: room.status,
    turnSec: room.turnSec,
    entryFeeUsd: normalizeBattleshipEntryFee(gs.entryFeeUsd),
    potUsd: Math.max(0, Math.floor(Number(gs.potUsd) || 0)),
    turnUserId: room.turnUserId,
    winnerUserId: room.winnerUserId,
    phaseEndsAt: room.phaseEndsAt,
    secLeft,
    lastEventRu: gs.lastEventRu,
    lastEventEn: gs.lastEventEn,
    host: {
      userId: room.hostUserId,
      nick: room.hostNick,
      avatar: room.hostAvatar,
      ready: room.hostReady,
      isOnline: Number.isFinite(hostSeenMs) ? nowMs - hostSeenMs <= 45_000 : true,
    },
    guest: room.guestUserId
      ? {
          userId: room.guestUserId,
          nick: room.guestNick,
          avatar: room.guestAvatar,
          ready: room.guestReady,
          isOnline: Number.isFinite(guestSeenMs) ? nowMs - guestSeenMs <= 45_000 : true,
        }
      : null,
    me: {
      userId: viewerUserId,
      side,
      isHost,
      isMyTurn: room.status === 'playing' && room.turnUserId === viewerUserId,
      myReady: isHost ? room.hostReady : room.guestReady,
      opponentReady: isHost ? room.guestReady : room.hostReady,
      myShips,
      incomingShots,
      myShots,
      revealedEnemyShips,
      myShipsRemaining: countRemainingShips(myShips, incomingShots),
      enemyShipsRemaining: countRemainingShips(enemyShips, myShots),
      mySkills: isHost ? gs.hostSkills : gs.guestSkills,
      enemySkills: isHost ? gs.guestSkills : gs.hostSkills,
      mySonarScans: isHost ? gs.hostSonarScans : gs.guestSonarScans,
      rematchVoted: gs.rematchVotes.includes(viewerUserId),
      opponentRematchVoted: Boolean(opponentId && gs.rematchVotes.includes(opponentId)),
    },
    messages: messages.map((m) => ({
      id: m.id,
      userId: m.userId,
      senderName: m.senderName,
      avatar: m.avatar,
      text: m.text,
      createdAt: m.createdAt,
      isSelf: m.userId === viewerUserId,
      isSystem: m.userId === null,
    })),
  };
}

/** Parses "[BS_INVITE:CODE]" invite marker in global/clan chat messages. */
export function parseBattleshipInviteChatText(text: string): { code: string; body: string } | null {
  const m = /^\[BS_INVITE:([A-Z0-9]{4,8})\]\s*(.*)$/s.exec(text.trim());
  if (!m) return null;
  return { code: m[1], body: m[2].trim() };
}
