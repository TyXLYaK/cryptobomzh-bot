import { db, withTransaction, type DbAdapter } from './db';
import { notifyPlayerViaTelegramBot } from './extraRoutes';
import { rtNotifyRoomDirty } from './realtime';
import { hashBattleshipPassword, verifyBattleshipPassword } from '../src/core/battleship';
import {
  catchUpRaceState,
  computeMultiplayerMmrDeltas,
  createInitialRaceState,
  formatLapTimeMs,
  generateRaceRoomCode,
  getRaceRankTitle,
  normalizePaceMode,
  normalizeRaceCarClass,
  normalizeRaceMode,
  normalizeRacePerk,
  normalizeRaceTrackId,
  normalizeRaceUpgrades,
  normalizeRaceWeatherPreset,
  normalizeTireCompound,
  pickAllowedCarForPlayer,
  populateBotsAndStartRace,
  RACE_CAR_SPECS,
  RACE_DAILY_REWARD_CAP,
  RACE_ENTRY_FEE_USD,
  RACE_ERS_BOOST_COST,
  RACE_ERS_DEFEND_COST,
  RACE_FASTEST_LAP_MMR_BONUS,
  RACE_PRIZES_USD,
  RACE_SETUP_SEC,
  RACE_TICK_MS,
  RACE_TRACKS,
  RACE_UPGRADES,
  sanitizeRaceChatText,
  sanitizeRaceRoomCode,
  sanitizeRaceTitle,
  type RaceLapRecordEntry,
  type RaceLeaderboardEntry,
  type RacePhase,
  type RaceRoomSummary,
  type RaceRoomView,
  type RaceServerState,
  type RaceUpgradesMap,
} from '../src/core/race';

export interface RaceRouteContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes?: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  botToken?: string;
}

interface DbRaceRoom {
  id: number | string;
  code: string;
  title: string;
  host_user_id: number | string;
  host_nick: string;
  host_avatar: string;
  is_public: boolean;
  password_hash: string;
  status: RacePhase;
  track_id: string;
  car_class: string;
  mode: string;
  fill_bots: boolean;
  entry_fee_usd: number;
  max_players: number;
  participant_ids: Array<number | string> | null;
  phase_ends_at: string | null;
  game_state: unknown;
  created_at: string;
  updated_at: string;
}

interface DbRacePlayer {
  user_id: number | string;
  display_name: string;
  avatar: string;
  race_mmr: number;
  race_wins: number;
  race_podiums: number;
  race_games: number;
  race_favorite_car: string;
  race_upgrades: unknown;
  race_rewards_today: number;
  race_reward_day: string;
  state_json: unknown;
}

function todayUtcStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function applyRaceCashMutation(
  targetUserId: number,
  balanceDelta: number,
  requireSufficient: boolean,
  executor: DbAdapter
): Promise<{ ok: true; balance: number; adminRevision: number } | { ok: false; error: string }> {
  const saveRes = await executor.query<{ state: unknown; coins: unknown }>(
    `select state, coins from saves where user_id = $1 for update`,
    [targetUserId]
  );
  const saveRow = saveRes.rows[0];
  const stateObj: Record<string, unknown> =
    saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
      ? { ...(saveRow.state as Record<string, unknown>) }
      : { balance: 100, holdings: {} };

  const prevBal = Math.max(0, Number(stateObj.balance) || 0);
  if (requireSufficient && balanceDelta < 0 && prevBal + balanceDelta < -0.005) {
    return { ok: false, error: 'insufficient_balance' };
  }
  const nextBal = Math.max(0, Number((prevBal + balanceDelta).toFixed(2)));
  const nextAdminRev = Math.max(0, Math.floor(Number(stateObj.adminRevision) || 0)) + 1;
  const nextSaveSeq = Math.max(0, Math.floor(Number(stateObj.saveSeq) || 0)) + 1;

  const nextState: Record<string, unknown> = {
    ...stateObj,
    balance: nextBal,
    adminRevision: nextAdminRev,
    saveSeq: nextSaveSeq,
  };
  const coinsSnapshot = Array.isArray(saveRow?.coins) ? saveRow.coins : [];

  await executor.query(
    `insert into saves (user_id, state, coins, updated_at)
     values ($1, $2::jsonb, $3::jsonb, now())
     on conflict (user_id) do update set
       state = excluded.state,
       coins = excluded.coins,
       updated_at = now()`,
    [targetUserId, JSON.stringify(nextState), JSON.stringify(coinsSnapshot)]
  );
  await executor.query(`update players set balance = $2, updated_at = now() where user_id = $1`, [
    targetUserId,
    nextBal,
  ]);

  return { ok: true, balance: nextBal, adminRevision: nextAdminRev };
}

async function loadRacePlayer(uid: number, executor: DbAdapter = db): Promise<DbRacePlayer | null> {
  const res = await executor.query<DbRacePlayer>(
    `select p.user_id, p.display_name, p.avatar,
            p.race_mmr, p.race_wins, p.race_podiums, p.race_games,
            p.race_favorite_car, p.race_upgrades, p.race_rewards_today, p.race_reward_day,
            s.state as state_json
     from players p
     left join saves s on s.user_id = p.user_id
     where p.user_id = $1`,
    [uid]
  );
  return res.rows[0] || null;
}

function extractHighestCarId(stateJson: unknown): string {
  if (stateJson && typeof stateJson === 'object' && !Array.isArray(stateJson)) {
    const cid = (stateJson as Record<string, unknown>).carId;
    if (typeof cid === 'string' && RACE_CAR_SPECS[cid]) return cid;
  }
  return 'car_none';
}

function extractBalance(stateJson: unknown): number {
  if (stateJson && typeof stateJson === 'object' && !Array.isArray(stateJson)) {
    const bal = Number((stateJson as Record<string, unknown>).balance);
    if (Number.isFinite(bal) && bal >= 0) return Number(bal.toFixed(2));
  }
  return 100;
}

function extractAdminRevision(stateJson: unknown): number {
  if (stateJson && typeof stateJson === 'object' && !Array.isArray(stateJson)) {
    return Math.max(0, Math.floor(Number((stateJson as Record<string, unknown>).adminRevision) || 0));
  }
  return 0;
}

function normalizeServerState(raw: unknown): RaceServerState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialRaceState({
      trackId: 'avenue',
      carClass: 'all',
      mode: 'ranked',
      fillBots: true,
      hostUserId: 0,
      hostNick: 'Гонщик',
      hostAvatar: '🏎️',
      hostHighestCarId: 'car_none',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
  }
  const obj = raw as RaceServerState;
  return {
    ...obj,
    racers: Array.isArray(obj.racers) ? obj.racers : [],
    feed: Array.isArray(obj.feed) ? obj.feed : [],
    forecast: Array.isArray(obj.forecast) ? obj.forecast : [],
    rematchVotes: Array.isArray(obj.rematchVotes) ? obj.rematchVotes : [],
  };
}

async function addRaceSysMsg(roomId: number, text: string, executor: DbAdapter = db): Promise<void> {
  await executor.query(
    `insert into race_messages (room_id, user_id, sender_name, avatar, text)
     values ($1, null, 'Пит-Уолл', '🏁', $2)`,
    [roomId, text.slice(0, 220)]
  );
}

async function finalizeFinishedRaceTx(
  room: DbRaceRoom,
  gs: RaceServerState,
  tx: DbAdapter
): Promise<{
  gs: RaceServerState;
  rewardsByUser: Record<number, { prizeUsd: number; mmrDelta: number; capped: boolean }>;
}> {
  if (gs.rewardsDistributed) {
    return { gs, rewardsByUser: {} };
  }
  const nextGs: RaceServerState = { ...gs, rewardsDistributed: true };
  const humanRacers = nextGs.racers.filter((r) => !r.isBot && r.userId && r.userId > 0);
  const rewardsByUser: Record<number, { prizeUsd: number; mmrDelta: number; capped: boolean }> = {};
  const today = todayUtcStr();

  const isRankedEligible = nextGs.mode === 'ranked' && humanRacers.length >= 2;

  // Load MMR for humans
  const mmrParticipants: Array<{ userId: number; position: number; mmr: number }> = [];
  for (const hr of humanRacers) {
    const uid = Number(hr.userId);
    const pRes = await tx.query<{ race_mmr: number; race_rewards_today: number; race_reward_day: string }>(
      `select race_mmr, race_rewards_today, race_reward_day from players where user_id = $1 for update`,
      [uid]
    );
    const prow = pRes.rows[0];
    if (prow) {
      mmrParticipants.push({
        userId: uid,
        position: hr.position,
        mmr: Math.max(600, Number(prow.race_mmr) || 1000),
      });
    }
  }

  const mmrDeltas = isRankedEligible ? computeMultiplayerMmrDeltas(mmrParticipants) : {};

  // Overall fastest lap (both Ranked and Bot/Practice track records!)
  const fastestLapRacer = [...nextGs.racers]
    .filter((r) => typeof r.bestLapMs === 'number' && Number.isFinite(r.bestLapMs) && (r.bestLapMs || 0) >= 3500)
    .sort((a, b) => (a.bestLapMs || 999999) - (b.bestLapMs || 999999))[0] || null;
  if (fastestLapRacer) {
    nextGs.fastestLapSlot = fastestLapRacer.slot;
    nextGs.fastestLapMs = fastestLapRacer.bestLapMs;
    if (isRankedEligible && !fastestLapRacer.isBot && fastestLapRacer.userId) {
      const fUid = Number(fastestLapRacer.userId);
      mmrDeltas[fUid] = (mmrDeltas[fUid] || 0) + RACE_FASTEST_LAP_MMR_BONUS;
    }
  }

  const trackId = normalizeRaceTrackId(room.track_id || nextGs.trackId);
  const raceMode = normalizeRaceMode(room.mode || nextGs.mode);

  for (const hr of humanRacers) {
    const uid = Number(hr.userId);
    const pRes = await tx.query<{ race_mmr: number; race_rewards_today: number; race_reward_day: string }>(
      `select race_mmr, race_rewards_today, race_reward_day from players where user_id = $1`,
      [uid]
    );
    const prow = pRes.rows[0];
    if (!prow) continue;

    const rewardsUsedToday = prow.race_reward_day === today ? Math.max(0, Number(prow.race_rewards_today) || 0) : 0;
    const isWin = hr.position === 1;
    const isPodium = hr.position <= 3;

    let prizeUsd = 0;
    let capped = false;
    let nextRewardsToday = rewardsUsedToday;

    if (isRankedEligible) {
      const basePrize = RACE_PRIZES_USD[Math.max(0, Math.min(3, hr.position - 1))] || 0;
      if (rewardsUsedToday < RACE_DAILY_REWARD_CAP) {
        prizeUsd = basePrize;
        nextRewardsToday = rewardsUsedToday + 1;
        if (prizeUsd > 0) {
          await applyRaceCashMutation(uid, prizeUsd, false, tx);
        }
      } else {
        capped = basePrize > 0;
      }
    }

    const mmrDelta = isRankedEligible ? (mmrDeltas[uid] || 0) : 0;
    const nextMmr = Math.max(600, (Number(prow.race_mmr) || 1000) + mmrDelta);

    await tx.query(
      `update players
       set race_mmr = $2,
           race_wins = race_wins + $3,
           race_podiums = race_podiums + $4,
           race_games = race_games + $5,
           race_favorite_car = $6,
           race_rewards_today = $7,
           race_reward_day = $8,
           updated_at = now()
       where user_id = $1`,
      [
        uid,
        isRankedEligible ? nextMmr : Number(prow.race_mmr) || 1000,
        isRankedEligible && isWin ? 1 : 0,
        isRankedEligible && isPodium ? 1 : 0,
        isRankedEligible ? 1 : 0,
        hr.carId,
        nextRewardsToday,
        today,
      ]
    );

    // Record best lap in track leaderboard for BOTH Ranked and Bot/Practice races!
    if (typeof hr.bestLapMs === 'number' && Number.isFinite(hr.bestLapMs) && hr.bestLapMs >= 3500) {
      const lapMs = Math.round(hr.bestLapMs);
      const carClass = RACE_CAR_SPECS[hr.carId]?.carClass || 'D';
      const prevTopRes = await tx.query<{ top_ms: number | null }>(
        `select min(best_lap_ms) as top_ms from race_lap_records where track_id = $1 and car_class = $2`,
        [trackId, carClass]
      );
      const prevTopMs = prevTopRes.rows[0]?.top_ms != null ? Number(prevTopRes.rows[0].top_ms) : null;
      await tx.query(
        `insert into race_lap_records (user_id, track_id, car_class, car_id, best_lap_ms, mode, updated_at)
         values ($1, $2, $3, $4, $5, $6, now())
         on conflict (user_id, track_id, car_class) do update
         set car_id = excluded.car_id,
             best_lap_ms = excluded.best_lap_ms,
             mode = excluded.mode,
             updated_at = now()
         where excluded.best_lap_ms < race_lap_records.best_lap_ms`,
        [uid, trackId, carClass, hr.carId, lapMs, raceMode]
      );
      // Announce in global chat ONLY for a genuine new #1 all-time track record (with 10-min anti-spam cooldown)
      if (prevTopMs !== null && lapMs < prevTopMs) {
        try {
          const recentRec = await tx.query<{ id: number }>(
            `select id from chat_messages
             where channel = 'global'
               and role = 'system'
               and sender_name = 'CryptoHobo · Рекорд'
               and created_at > now() - interval '10 minutes'
             limit 1`
          );
          if (recentRec.rows.length === 0) {
            const trackRu = RACE_TRACKS[trackId]?.ruName || trackId;
            const recText = `🏆 ${hr.nick} побил абсолютный рекорд трассы «${trackRu}» (${carClass}): ${formatLapTimeMs(lapMs)} (было ${formatLapTimeMs(prevTopMs)})!`.slice(
              0,
              195
            );
            await tx.query(
              `insert into chat_messages (channel, clan_tag, user_id, sender_name, avatar, role, text, message_frame_id)
               values ('global', '', $1, 'CryptoHobo · Рекорд', '🏆', 'system', $2, 'msg_default')`,
              [uid, recText]
            );
          }
        } catch {
          // Non-critical global announcement must never abort race settlement
        }
      }
    }

    rewardsByUser[uid] = { prizeUsd, mmrDelta, capped };
  }

  const winner = [...nextGs.racers].sort((a, b) => a.position - b.position)[0];
  if (winner) {
    const flNote = fastestLapRacer?.bestLapMs
      ? ` ⚡ Лучший круг: ${fastestLapRacer.nick} (${formatLapTimeMs(fastestLapRacer.bestLapMs)}${
          isRankedEligible && !fastestLapRacer.isBot ? `, +${RACE_FASTEST_LAP_MMR_BONUS} MMR` : ''
        }).`
      : '';
    await addRaceSysMsg(
      room.id as number,
      `🏆 Финиш! 1-е место: ${winner.nick} (${RACE_CAR_SPECS[winner.carId]?.ruName || winner.carId})!${flNote}`,
      tx
    );
  }

  return { gs: nextGs, rewardsByUser };
}

async function advanceRoomLazy(roomId: number): Promise<DbRaceRoom | null> {
  return withTransaction(async (tx) => {
    const rRes = await tx.query<DbRaceRoom>(`select * from race_rooms where id = $1 for update`, [roomId]);
    const room = rRes.rows[0];
    if (!room) return null;

    let gs = normalizeServerState(room.game_state);
    const now = Date.now();

    if (room.status === 'setup' && room.phase_ends_at) {
      const humans = gs.racers.filter((r) => !r.isBot);
      if (normalizeRaceMode(room.mode) === 'ranked' && humans.length < 2) {
        for (const h of humans) h.ready = false;
        const upd = await tx.query<DbRaceRoom>(
          `update race_rooms
           set status = 'waiting', phase_ends_at = null, game_state = $2::jsonb, updated_at = now()
           where id = $1 returning *`,
          [roomId, JSON.stringify(gs)]
        );
        await addRaceSysMsg(
          roomId,
          `⏸️ Соперник вышел до старта — возвращаемся в лобби ожидания (для рейтинга нужно 2+ игрока).`,
          tx
        );
        return upd.rows[0] || room;
      }
      const endMs = new Date(room.phase_ends_at).getTime();
      const allReady = humans.every((r) => r.ready);
      if ((Number.isFinite(endMs) && now >= endMs) || allReady) {
        const started = populateBotsAndStartRace(gs, now);
        const upd = await tx.query<DbRaceRoom>(
          `update race_rooms
           set status = 'racing', phase_ends_at = null, game_state = $2::jsonb, updated_at = now()
           where id = $1 returning *`,
          [roomId, JSON.stringify(started)]
        );
        await addRaceSysMsg(roomId, `🚦 Старт Гран-При! Всем удачной тактики на пит-уолле!`, tx);
        return upd.rows[0] || room;
      }
    }

    if (room.status === 'racing') {
      const caught = catchUpRaceState(gs, now);
      if (caught.changed) {
        gs = caught.state;
        let nextStatus: RacePhase = 'racing';
        if (caught.raceEnded) {
          nextStatus = 'finished';
          const fin = await finalizeFinishedRaceTx(room, gs, tx);
          gs = fin.gs;
        }
        const upd = await tx.query<DbRaceRoom>(
          `update race_rooms
           set status = $2, game_state = $3::jsonb, updated_at = now()
           where id = $1 returning *`,
          [roomId, nextStatus, JSON.stringify(gs)]
        );
        return upd.rows[0] || room;
      }
    }

    return room;
  });
}

async function buildRaceRoomView(roomId: number, viewerUserId: number): Promise<RaceRoomView | null> {
  const room = await advanceRoomLazy(roomId);
  if (!room) return null;
  const gs = normalizeServerState(room.game_state);

  const msgRes = await db.query<{
    id: number;
    user_id: number | string | null;
    sender_name: string;
    avatar: string;
    text: string;
    created_at: string;
  }>(`select id, user_id, sender_name, avatar, text, created_at from race_messages where room_id = $1 order by id desc limit 40`, [
    Number(room.id),
  ]);

  const meRacer = gs.racers.find((r) => !r.isBot && Number(r.userId) === viewerUserId) || null;
  const endMs = room.phase_ends_at ? new Date(room.phase_ends_at).getTime() : 0;
  const secLeft = room.phase_ends_at && Number.isFinite(endMs) ? Math.max(0, Math.ceil((endMs - Date.now()) / 1000)) : 0;

  return {
    id: Number(room.id),
    code: room.code,
    title: room.title,
    hostUserId: Number(room.host_user_id),
    isPublic: Boolean(room.is_public),
    hasPassword: Boolean(room.password_hash),
    status: room.status,
    mode: normalizeRaceMode(room.mode),
    trackId: normalizeRaceTrackId(room.track_id),
    carClass: normalizeRaceCarClass(room.car_class),
    fillBots: Boolean(room.fill_bots),
    entryFeeUsd: Number(room.entry_fee_usd) || 0,
    maxPlayers: Number(room.max_players) || 4,
    phaseEndsAt: room.phase_ends_at,
    secLeft,
    tick: gs.tick,
    tickMs: RACE_TICK_MS,
    lastTickAtMs: gs.lastTickAtMs,
    serverNowMs: Date.now(),
    weather: gs.weather,
    weatherPreset: normalizeRaceWeatherPreset(gs.weatherPreset),
    rainLevel: gs.rainLevel,
    forecast: gs.forecast,
    racers: gs.racers,
    feed: gs.feed,
    fastestLapSlot: gs.fastestLapSlot ?? null,
    fastestLapMs: gs.fastestLapMs ?? null,
    safetyCarTicks: gs.safetyCarTicks || 0,
    safetyCarReason: gs.safetyCarReason || null,
    rematchTrackId: gs.rematchTrackId ? normalizeRaceTrackId(gs.rematchTrackId) : undefined,
    rematchWeatherPreset: gs.rematchWeatherPreset ? normalizeRaceWeatherPreset(gs.rematchWeatherPreset) : undefined,
    me: meRacer
      ? {
          userId: viewerUserId,
          slot: meRacer.slot,
          isHost: Number(room.host_user_id) === viewerUserId,
          ready: meRacer.ready,
          carId: meRacer.carId,
          startTire: meRacer.startTire,
          perk: meRacer.perk,
          pace: meRacer.pace,
          ers: meRacer.ers,
          ersBoostTicks: meRacer.ersBoostTicks,
          ersDefendTicks: meRacer.ersDefendTicks || 0,
          punctured: Boolean(meRacer.punctured),
          bestLapMs: meRacer.bestLapMs ?? null,
          pitQueuedCompound: meRacer.pitQueuedCompound,
          pitRemainingTicks: meRacer.pitRemainingTicks,
          rematchVoted: gs.rematchVotes.includes(viewerUserId),
        }
      : null,
    messages: [...msgRes.rows]
      .reverse()
      .map((m) => ({
        id: Number(m.id),
        userId: m.user_id !== null ? Number(m.user_id) : null,
        senderName: m.sender_name,
        avatar: m.avatar,
        text: m.text,
        createdAt: m.created_at,
        isSelf: m.user_id !== null && Number(m.user_id) === viewerUserId,
        isSystem: m.user_id === null,
      })),
  };
}

async function buildMyRaceEconomy(uid: number): Promise<{
  balance: number;
  adminRevision: number;
  mmr: number;
  wins: number;
  podiums: number;
  games: number;
  upgrades: RaceUpgradesMap;
  rewardsToday: number;
  dailyRewardCap: number;
  highestCarId: string;
}> {
  const p = await loadRacePlayer(uid);
  const today = todayUtcStr();
  const rewardsToday =
    p && p.race_reward_day === today ? Math.max(0, Number(p.race_rewards_today) || 0) : 0;
  return {
    balance: extractBalance(p?.state_json),
    adminRevision: extractAdminRevision(p?.state_json),
    mmr: Math.max(600, Number(p?.race_mmr) || 1000),
    wins: Math.max(0, Number(p?.race_wins) || 0),
    podiums: Math.max(0, Number(p?.race_podiums) || 0),
    games: Math.max(0, Number(p?.race_games) || 0),
    upgrades: normalizeRaceUpgrades(p?.race_upgrades),
    rewardsToday,
    dailyRewardCap: RACE_DAILY_REWARD_CAP,
    highestCarId: extractHighestCarId(p?.state_json),
  };
}

async function cleanupStaleWaitingRooms(): Promise<void> {
  // Refund waiting/setup rooms older than 3 hours before deleting them
  await withTransaction(async (tx) => {
    const staleRes = await tx.query<DbRaceRoom>(
      `select * from race_rooms
       where (updated_at < now() - interval '3 hours')
          or (status in ('waiting', 'setup') and updated_at < now() - interval '45 minutes')
       for update`
    );
    for (const r of staleRes.rows) {
      if ((r.status === 'waiting' || r.status === 'setup') && normalizeRaceMode(r.mode) === 'ranked' && Number(r.entry_fee_usd) > 0) {
        const gs = normalizeServerState(r.game_state);
        for (const racer of gs.racers) {
          if (!racer.isBot && racer.userId && racer.userId > 0) {
            await applyRaceCashMutation(Number(racer.userId), Number(r.entry_fee_usd), false, tx);
          }
        }
      }
      await tx.query(`delete from race_rooms where id = $1`, [Number(r.id)]);
    }
  });
}

export async function handleRaceRoutes(ctx: RaceRouteContext): Promise<Response | null> {
  const { req, path, sendJson, readJson, authUserId } = ctx;
  if (!path.startsWith('/api/race/')) return null;

  const uid = authUserId(req);
  if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

  if (path === '/api/race/profile' && req.method === 'GET') {
    const economy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, profile: economy });
  }

  if (path === '/api/race/upgrades/buy' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const upgradeId = typeof body?.upgradeId === 'string' ? body.upgradeId : '';
    const spec = RACE_UPGRADES.find((u) => u.id === upgradeId);
    if (!spec) return sendJson({ ok: false, error: 'invalid_upgrade' }, 400);

    const txRes = await withTransaction(async (tx) => {
      const pRes = await tx.query<{ race_upgrades: unknown }>(
        `select race_upgrades from players where user_id = $1 for update`,
        [uid]
      );
      const upgrades = normalizeRaceUpgrades(pRes.rows[0]?.race_upgrades);
      const curLvl = upgrades[spec.id] || 0;
      if (curLvl >= spec.maxLevel) {
        return { ok: false as const, error: 'max_level_reached', status: 400 };
      }
      const cost = spec.prices[curLvl];
      const debit = await applyRaceCashMutation(uid, -cost, true, tx);
      if (!debit.ok) {
        return { ok: false as const, error: 'insufficient_balance', status: 400 };
      }
      upgrades[spec.id] = curLvl + 1;
      await tx.query(`update players set race_upgrades = $2::jsonb, updated_at = now() where user_id = $1`, [
        uid,
        JSON.stringify(upgrades),
      ]);
      return {
        ok: true as const,
        upgrades,
        balance: debit.balance,
        adminRevision: debit.adminRevision,
        spentUsd: cost,
      };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    return sendJson(txRes);
  }

  if (path === '/api/race/leaderboard' && req.method === 'GET') {
    const rowsRes = await db.query<{
      user_id: string;
      display_name: string;
      avatar: string;
      syndicate_tag: string;
      race_favorite_car: string;
      race_mmr: number;
      race_wins: number;
      race_podiums: number;
      race_games: number;
    }>(
      `select user_id::text, display_name, avatar, syndicate_tag,
              race_favorite_car, race_mmr, race_wins, race_podiums, race_games
       from players
       where is_banned = false and (race_games > 0 or user_id = $1)
       order by race_mmr desc, race_wins desc, race_podiums desc, user_id asc
       limit 50`,
      [uid]
    );

    const entries: RaceLeaderboardEntry[] = rowsRes.rows.map((r, i) => {
      const mmr = Math.max(600, Number(r.race_mmr) || 1000);
      const games = Math.max(0, Number(r.race_games) || 0);
      const wins = Math.max(0, Number(r.race_wins) || 0);
      const podiums = Math.max(0, Number(r.race_podiums) || 0);
      const title = getRaceRankTitle(mmr);
      return {
        rank: i + 1,
        userId: Number(r.user_id),
        displayName: r.display_name || 'Гонщик',
        avatar: r.avatar || '🏎️',
        syndicateTag: r.syndicate_tag || '',
        favoriteCarId: r.race_favorite_car || 'car_none',
        mmr,
        wins,
        podiums,
        games,
        winRatePct: games > 0 ? Math.round((wins / games) * 100) : 0,
        rankTitleRu: title.ru,
        rankTitleEn: title.en,
      };
    });

    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, entries, myEconomy });
  }

  if (path === '/api/race/lap-records' && req.method === 'GET') {
    const trackId = normalizeRaceTrackId(ctx.url.searchParams.get('trackId'));
    const rawClass = ctx.url.searchParams.get('carClass') || 'all';
    const carClass = rawClass === 'D' || rawClass === 'B' || rawClass === 'S' ? rawClass : 'all';

    const params: unknown[] = [trackId];
    let classWhere = '';
    if (carClass !== 'all') {
      params.push(carClass);
      classWhere = `and r.car_class = $2`;
    }

    const lapRes = await db.query<{
      user_id: string;
      display_name: string;
      avatar: string;
      syndicate_tag: string;
      track_id: string;
      car_class: string;
      car_id: string;
      best_lap_ms: number;
      mode: string;
      updated_at: string;
    }>(
      `select r.user_id::text, p.display_name, p.avatar, p.syndicate_tag,
              r.track_id, r.car_class, r.car_id, r.best_lap_ms, r.mode, r.updated_at::text
       from race_lap_records r
       join players p on p.user_id = r.user_id
       where p.is_banned = false and r.track_id = $1 ${classWhere}
       order by r.best_lap_ms asc, r.updated_at asc
       limit 50`,
      params
    );

    const entries: RaceLapRecordEntry[] = lapRes.rows.map((r, i) => ({
      rank: i + 1,
      userId: Number(r.user_id),
      displayName: r.display_name || 'Гонщик',
      avatar: r.avatar || '🏎️',
      syndicateTag: r.syndicate_tag || '',
      trackId: normalizeRaceTrackId(r.track_id),
      carId: r.car_id || 'car_none',
      carClass: r.car_class === 'B' || r.car_class === 'S' ? r.car_class : 'D',
      bestLapMs: Math.max(3500, Number(r.best_lap_ms) || 10000),
      mode: normalizeRaceMode(r.mode),
      updatedAt: r.updated_at,
    }));

    return sendJson({ ok: true, trackId, carClass, entries });
  }

  if (path === '/api/race/rooms' && req.method === 'GET') {
    await cleanupStaleWaitingRooms();
    const myRes = await db.query<{ code: string }>(
      `select code from race_rooms where participant_ids @> array[$1]::bigint[] order by updated_at desc limit 1`,
      [uid]
    );
    const listRes = await db.query<DbRaceRoom>(
      `select * from race_rooms
       where is_public = true and status in ('waiting', 'setup', 'racing')
       order by case when status = 'waiting' then 0 when status = 'setup' then 1 else 2 end, updated_at desc
       limit 24`
    );

    const rooms: RaceRoomSummary[] = listRes.rows.map((r) => {
      const gs = normalizeServerState(r.game_state);
      const humanCount = gs.racers.filter((x) => !x.isBot).length;
      const pIds = Array.isArray(r.participant_ids) ? r.participant_ids.map(Number) : [];
      return {
        id: Number(r.id),
        code: r.code,
        title: r.title,
        hostUserId: Number(r.host_user_id),
        hostNick: r.host_nick,
        hostAvatar: r.host_avatar,
        trackId: normalizeRaceTrackId(r.track_id),
        carClass: normalizeRaceCarClass(r.car_class),
        mode: normalizeRaceMode(r.mode),
        weatherPreset: normalizeRaceWeatherPreset(gs.weatherPreset),
        fillBots: Boolean(r.fill_bots),
        entryFeeUsd: Number(r.entry_fee_usd) || 0,
        maxPlayers: Number(r.max_players) || 4,
        humanCount,
        isPublic: Boolean(r.is_public),
        hasPassword: Boolean(r.password_hash),
        status: r.status,
        isJoined: pIds.includes(uid),
      };
    });

    return sendJson({ ok: true, rooms, activeRoomCode: myRes.rows[0]?.code || null });
  }

  if (path === '/api/race/room' && req.method === 'GET') {
    const code = sanitizeRaceRoomCode(ctx.url.searchParams.get('code') || '');
    const roomRes = code
      ? await db.query<{ id: number }>(
          `select id from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[]`,
          [code, uid]
        )
      : await db.query<{ id: number }>(
          `select id from race_rooms where participant_ids @> array[$1]::bigint[] order by updated_at desc limit 1`,
          [uid]
        );
    const roomId = Number(roomRes.rows[0]?.id || 0);
    if (!roomId) return sendJson({ ok: false, error: 'not_found' }, 404);

    const view = await buildRaceRoomView(roomId, uid);
    if (!view) return sendJson({ ok: false, error: 'not_found' }, 404);
    const myEconomy = view.status === 'racing' ? undefined : await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, room: view, ...(myEconomy ? { myEconomy } : {}) });
  }

  if (path === '/api/race/rooms/create' && req.method === 'POST') {
    const body = await readJson(req, 3_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

    const trackId = normalizeRaceTrackId(body.trackId);
    const carClass = normalizeRaceCarClass(body.carClass);
    const mode = normalizeRaceMode(body.mode);
    const weatherPreset = normalizeRaceWeatherPreset(body.weatherPreset);
    const fillBots = mode === 'practice' && body.quickStart === true ? true : body.fillBots !== false;
    const isPublic = mode === 'practice' && body.quickStart === true ? false : body.isPublic !== false;
    const quickStart = mode === 'practice' && body.quickStart === true;
    const rawPw = typeof body.password === 'string' ? body.password.trim() : '';
    const passwordHash = rawPw ? await hashBattleshipPassword(rawPw) : '';
    const entryFee = mode === 'ranked' ? RACE_ENTRY_FEE_USD : 0;

    const txRes = await withTransaction(async (tx) => {
      // Prevent creating a new room while already inside an active one
      const activeRes = await tx.query<{ id: number; status: string }>(
        `select id, status from race_rooms where participant_ids @> array[$1]::bigint[] and status <> 'finished' limit 1`,
        [uid]
      );
      if (activeRes.rows[0]) {
        return { ok: false as const, error: 'already_in_room', status: 409 };
      }

      const p = await loadRacePlayer(uid, tx);
      if (!p) return { ok: false as const, error: 'player_not_found', status: 404 };

      let balance = extractBalance(p.state_json);
      let adminRevision = extractAdminRevision(p.state_json);
      if (entryFee > 0) {
        const debit = await applyRaceCashMutation(uid, -entryFee, true, tx);
        if (!debit.ok) return { ok: false as const, error: 'insufficient_balance', status: 400 };
        balance = debit.balance;
        adminRevision = debit.adminRevision;
      }

      const nick = p.display_name || 'Гонщик';
      const avatar = p.avatar || '🏎️';
      const title =
        sanitizeRaceTitle(body.title) ||
        (quickStart ? `Боты: ${nick.slice(0, 18)}` : `Гран-При: ${nick.slice(0, 18)}`);
      const gs = createInitialRaceState({
        trackId,
        carClass,
        mode,
        weatherPreset,
        fillBots,
        hostUserId: uid,
        hostNick: nick,
        hostAvatar: avatar,
        hostHighestCarId: extractHighestCarId(p.state_json),
        hostUpgrades: normalizeRaceUpgrades(p.race_upgrades),
      });

      const initialStatus: RacePhase = quickStart ? 'setup' : 'waiting';
      const initialPhaseEndsAt = quickStart
        ? new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString()
        : null;

      const code = generateRaceRoomCode();
      const ins = await tx.query<{ id: number }>(
        `insert into race_rooms (
           code, title, host_user_id, host_nick, host_avatar,
           is_public, password_hash, status, track_id, car_class,
           mode, fill_bots, entry_fee_usd, max_players, participant_ids, phase_ends_at, game_state
         ) values (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, $12, $13, 4, array[$3]::bigint[], $14, $15::jsonb
         ) returning id`,
        [
          code,
          title,
          uid,
          nick,
          avatar,
          isPublic,
          passwordHash,
          initialStatus,
          trackId,
          carClass,
          mode,
          fillBots,
          entryFee,
          initialPhaseEndsAt,
          JSON.stringify(gs),
        ]
      );
      const roomId = Number(ins.rows[0].id);
      await addRaceSysMsg(
        roomId,
        quickStart
          ? `🤖 Соло-заезд с ботами ($0 вход, без MMR · лучший круг идёт в рейтинг трассы). Выберите машину и шины!`
          : mode === 'ranked'
            ? `🏎️ Заезд создан (взнос $${entryFee}, 2–4 игрока). Ждём соперников!`
            : `🏁 Тренировочный заезд создан ($0 вход, лучший круг идёт в рейтинг трассы).`,
        tx
      );
      return { ok: true as const, roomId, balance, adminRevision };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (view?.code) rtNotifyRoomDirty('race', view.code, true);
    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, room: view, myEconomy });
  }

  if (path === '/api/race/rooms/join' && req.method === 'POST') {
    const body = await readJson(req, 2_000);
    const code = sanitizeRaceRoomCode(body?.code);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!code) return sendJson({ ok: false, error: 'room_not_found' }, 404);

    const txRes = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(`select * from race_rooms where code = $1 for update`, [code]);
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, error: 'room_not_found', status: 404 };

      const pIds = Array.isArray(room.participant_ids) ? room.participant_ids.map(Number) : [];
      if (pIds.includes(uid)) {
        return {
          ok: true as const,
          roomId: Number(room.id),
          newlyJoined: false,
          hostUserId: Number(room.host_user_id) || 0,
          roomCode: String(room.code || ''),
          joinerNick: '',
        };
      }

      const activeOther = await tx.query<{ id: number }>(
        `select id from race_rooms
         where participant_ids @> array[$1]::bigint[] and status <> 'finished' and id <> $2
         limit 1`,
        [uid, Number(room.id)]
      );
      if (activeOther.rows.length > 0) {
        return { ok: false as const, error: 'already_in_room', status: 409 };
      }

      if (room.status !== 'waiting') {
        return { ok: false as const, error: 'already_started', status: 409 };
      }
      if (pIds.length >= (Number(room.max_players) || 4)) {
        return { ok: false as const, error: 'room_full', status: 409 };
      }
      if (room.password_hash) {
        const okPw = await verifyBattleshipPassword(password, room.password_hash);
        if (!okPw) return { ok: false as const, error: 'wrong_password', status: 403 };
      }

      const p = await loadRacePlayer(uid, tx);
      if (!p) return { ok: false as const, error: 'player_not_found', status: 404 };

      const entryFee = Number(room.entry_fee_usd) || 0;
      if (entryFee > 0) {
        const debit = await applyRaceCashMutation(uid, -entryFee, true, tx);
        if (!debit.ok) return { ok: false as const, error: 'insufficient_balance', status: 400 };
      }

      const gs = normalizeServerState(room.game_state);
      const usedSlots = new Set(gs.racers.map((x) => x.slot));
      let nextSlot = 0;
      while (usedSlots.has(nextSlot) && nextSlot < 4) nextSlot++;
      if (nextSlot >= 4) return { ok: false as const, error: 'room_full', status: 409 };

      const highestCarId = extractHighestCarId(p.state_json);
      const carClass = normalizeRaceCarClass(room.car_class);
      const pickedCar = pickAllowedCarForPlayer(highestCarId, highestCarId, carClass);
      const nick = p.display_name || 'Гонщик';
      const avatar = p.avatar || '🏎️';
      const now = Date.now();

      gs.racers.push({
        slot: nextSlot,
        userId: uid,
        isBot: false,
        nick,
        avatar,
        carId: pickedCar,
        carClass: RACE_CAR_SPECS[pickedCar]?.carClass || 'D',
        upgrades: normalizeRaceUpgrades(p.race_upgrades),
        perk: 'fast_pit',
        startTire: gs.weather === 'rain' ? 'wet' : 'medium',
        ready: false,
        joinedAtMs: now,
        lastSeenMs: now,
        position: gs.racers.length + 1,
        lap: 0,
        lapDistanceM: 0,
        totalDistanceM: 0,
        lastSpeedMs: 0,
        tireCompound: gs.weather === 'rain' ? 'wet' : 'medium',
        tireWear: 100,
        tireTemp: 62,
        pace: 'balanced',
        ers: 30,
        ersBoostTicks: 0,
        ersDefendTicks: 0,
        punctured: false,
        inSlipstream: false,
        pitQueuedCompound: null,
        pitRemainingTicks: 0,
        pitStopsCount: 0,
        finished: false,
        finishTimeMs: null,
        gapToLeaderSec: 0,
        bestLapTicks: null,
        bestLapMs: null,
        lapStartMs: 0,
        currentLapTicks: 0,
      });

      const nextPIds = [...pIds, uid];
      await tx.query(
        `update race_rooms
         set participant_ids = $2::bigint[], game_state = $3::jsonb, updated_at = now()
         where id = $1`,
        [Number(room.id), nextPIds, JSON.stringify(gs)]
      );
      await addRaceSysMsg(room.id as number, `👋 ${nick} выходит на стартовую решётку.`, tx);

      return {
        ok: true as const,
        roomId: Number(room.id),
        newlyJoined: true,
        hostUserId: Number(room.host_user_id) || 0,
        roomCode: String(room.code || ''),
        joinerNick: nick,
      };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    if (txRes.newlyJoined && txRes.hostUserId > 0 && txRes.hostUserId !== uid) {
      void notifyPlayerViaTelegramBot(
        ctx.botToken || '',
        txRes.hostUserId,
        `🏎️ ${txRes.joinerNick} зашёл в твою гоночную комнату #${txRes.roomCode}! Заходи в игру, чтобы начать заезд.`,
        { category: 'race', title: '🏎️ Новый гонщик в комнате' }
      );
    }
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (txRes.newlyJoined && view?.code) {
      rtNotifyRoomDirty('race', view.code, true);
    }
    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, room: view, myEconomy });
  }

  if (path === '/api/race/rooms/leave' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const code = sanitizeRaceRoomCode(body?.code);
    if (!code) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(
        `select * from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[] for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return;
      const roomId = Number(room.id);
      const gs = normalizeServerState(room.game_state);
      const pIds = (room.participant_ids || []).map(Number).filter((x) => x !== uid);

      // Refund entry fee if leaving before race starts ('waiting' or 'setup')
      if ((room.status === 'waiting' || room.status === 'setup') && Number(room.entry_fee_usd) > 0) {
        await applyRaceCashMutation(uid, Number(room.entry_fee_usd), false, tx);
      }

      if (pIds.length === 0) {
        await tx.query(`delete from race_rooms where id = $1`, [roomId]);
        return;
      }

      const leaving = gs.racers.find((r) => !r.isBot && Number(r.userId) === uid);
      if (room.status === 'racing') {
        // Convert disconnected racer cleanly to a steady AI car so other racers finish fairly
        if (leaving) {
          leaving.isBot = true;
          leaving.userId = null;
          leaving.nick = `${leaving.nick} (Бот)`;
          leaving.botStyle = 'balanced';
        }
      } else {
        gs.racers = gs.racers.filter((r) => r.isBot || Number(r.userId) !== uid);
      }

      const nextHost = Number(room.host_user_id) === uid ? pIds[0] : Number(room.host_user_id);
      const nextHostRacer = gs.racers.find((r) => !r.isBot && Number(r.userId) === nextHost);
      const remainingHumans = gs.racers.filter((r) => !r.isBot);
      const revertRankedSetup =
        room.status === 'setup' &&
        normalizeRaceMode(room.mode) === 'ranked' &&
        remainingHumans.length < 2;
      if (revertRankedSetup) {
        for (const h of remainingHumans) h.ready = false;
      }
      await tx.query(
        `update race_rooms
         set host_user_id = $2,
             host_nick = $3,
             host_avatar = $4,
             participant_ids = $5::bigint[],
             status = $6,
             phase_ends_at = $7,
             game_state = $8::jsonb,
             updated_at = now()
         where id = $1`,
        [
          roomId,
          nextHost,
          nextHostRacer?.nick || room.host_nick,
          nextHostRacer?.avatar || room.host_avatar,
          pIds,
          revertRankedSetup ? 'waiting' : room.status,
          revertRankedSetup ? null : room.phase_ends_at,
          JSON.stringify(gs),
        ]
      );
      if (leaving) {
        await addRaceSysMsg(
          roomId,
          revertRankedSetup
            ? `🚪 ${leaving.nick} покинул боксы. Возвращаемся в лобби (для рейтинга нужно 2+ игрока).`
            : `🚪 ${leaving.nick} покинул боксы.`,
          tx
        );
      }
    });

    rtNotifyRoomDirty('race', code, true);
    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, myEconomy });
  }

  if (path === '/api/race/rooms/setup' && req.method === 'POST') {
    const body = await readJson(req, 2_000);
    const code = sanitizeRaceRoomCode(body?.code);
    if (!code) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    const txRes = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(
        `select * from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[] for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, error: 'not_in_room', status: 404 };
      if (room.status !== 'waiting' && room.status !== 'setup') {
        return { ok: false as const, error: 'wrong_phase', status: 400 };
      }

      const p = await loadRacePlayer(uid, tx);
      const highestCarId = extractHighestCarId(p?.state_json);
      const gs = normalizeServerState(room.game_state);
      const me = gs.racers.find((r) => !r.isBot && Number(r.userId) === uid);
      if (!me) return { ok: false as const, error: 'not_in_room', status: 404 };

      if (body?.carId !== undefined) {
        const picked = pickAllowedCarForPlayer(body.carId, highestCarId, normalizeRaceCarClass(room.car_class));
        me.carId = picked;
        me.carClass = RACE_CAR_SPECS[picked]?.carClass || 'D';
      }
      if (body?.startTire !== undefined) {
        me.startTire = normalizeTireCompound(body.startTire);
        me.tireCompound = me.startTire;
      }
      if (body?.perk !== undefined) {
        me.perk = normalizeRacePerk(body.perk);
      }
      if (typeof body?.ready === 'boolean') {
        me.ready = body.ready;
      }

      // If in setup and all humans ready, launch immediately!
      let nextStatus: RacePhase = room.status;
      let nextPhaseEnds = room.phase_ends_at;
      let finalGs = gs;
      const humanCount = gs.racers.filter((r) => !r.isBot).length;
      const allHumansReady = gs.racers.filter((r) => !r.isBot).every((r) => r.ready);
      const canLaunch =
        room.status === 'setup' &&
        allHumansReady &&
        (normalizeRaceMode(room.mode) === 'practice' || humanCount >= 2);

      if (canLaunch) {
        finalGs = populateBotsAndStartRace(gs, Date.now());
        nextStatus = 'racing';
        nextPhaseEnds = null;
        await addRaceSysMsg(Number(room.id), `🚦 Все готовы! Огни гаснут — ПОЕХАЛИ!`, tx);
      }

      await tx.query(
        `update race_rooms
         set status = $2, phase_ends_at = $3, game_state = $4::jsonb, updated_at = now()
         where id = $1`,
        [Number(room.id), nextStatus, nextPhaseEnds, JSON.stringify(finalGs)]
      );
      return { ok: true as const, roomId: Number(room.id) };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (view?.code) rtNotifyRoomDirty('race', view.code, view.status === 'racing');
    return sendJson({ ok: true, room: view });
  }

  if (path === '/api/race/rooms/start' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const code = sanitizeRaceRoomCode(body?.code);
    if (!code) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    const txRes = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(
        `select * from race_rooms where code = $1 and host_user_id = $2 for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, error: 'only_host_can_start', status: 403 };
      if (room.status !== 'waiting' && room.status !== 'setup') {
        return { ok: false as const, error: 'wrong_phase', status: 400 };
      }

      const gs = normalizeServerState(room.game_state);
      const humanCount = gs.racers.filter((r) => !r.isBot).length;
      if (normalizeRaceMode(room.mode) === 'ranked' && humanCount < 2) {
        return { ok: false as const, error: 'need_2_humans_for_ranked', status: 400 };
      }

      if (room.status === 'waiting') {
        const endsAt = new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString();
        await tx.query(
          `update race_rooms set status = 'setup', phase_ends_at = $2, updated_at = now() where id = $1`,
          [Number(room.id), endsAt]
        );
        await addRaceSysMsg(
          Number(room.id),
          `⏱️ Брифинг перед стартом (${RACE_SETUP_SEC} сек): выберите машину, шины и перк!`,
          tx
        );
      } else {
        const started = populateBotsAndStartRace(gs, Date.now());
        await tx.query(
          `update race_rooms set status = 'racing', phase_ends_at = null, game_state = $2::jsonb, updated_at = now() where id = $1`,
          [Number(room.id), JSON.stringify(started)]
        );
        await addRaceSysMsg(Number(room.id), `🚦 Старт Гран-При!`, tx);
      }

      return { ok: true as const, roomId: Number(room.id) };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (view?.code) rtNotifyRoomDirty('race', view.code, true);
    return sendJson({ ok: true, room: view });
  }

  if (path === '/api/race/rooms/control' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const code = sanitizeRaceRoomCode(body?.code);
    if (!code) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    const txRes = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(
        `select * from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[] for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, error: 'not_in_room', status: 404 };
      if (room.status !== 'racing') return { ok: false as const, error: 'wrong_phase', status: 400 };

      let gs = normalizeServerState(room.game_state);
      const caught = catchUpRaceState(gs, Date.now());
      gs = caught.state;

      const me = gs.racers.find((r) => !r.isBot && Number(r.userId) === uid);
      if (!me) return { ok: false as const, error: 'not_in_room', status: 404 };

      if (!me.finished && !caught.raceEnded) {
        if (body?.pace !== undefined) {
          me.pace = normalizePaceMode(body.pace);
        }
        if (body?.pitCompound !== undefined) {
          me.pitQueuedCompound = body.pitCompound === null ? null : normalizeTireCompound(body.pitCompound);
        }
        const actionDurTicks = Math.max(3, Math.round(4.5 / (RACE_TICK_MS / 1000)));
        const scActive = (gs.safetyCarTicks || 0) > 0;
        if (
          !scActive &&
          body?.activateErs === true &&
          me.ersBoostTicks === 0 &&
          (me.ersDefendTicks || 0) === 0 &&
          me.ers >= RACE_ERS_BOOST_COST &&
          me.pitRemainingTicks === 0 &&
          !me.punctured
        ) {
          me.ers = Number(Math.max(0, me.ers - RACE_ERS_BOOST_COST).toFixed(1));
          me.ersBoostTicks = actionDurTicks;
        } else if (
          !scActive &&
          body?.activateDefend === true &&
          (me.ersDefendTicks || 0) === 0 &&
          me.ersBoostTicks === 0 &&
          me.ers >= RACE_ERS_DEFEND_COST &&
          me.pitRemainingTicks === 0 &&
          !me.punctured
        ) {
          me.ers = Number(Math.max(0, me.ers - RACE_ERS_DEFEND_COST).toFixed(1));
          me.ersDefendTicks = actionDurTicks;
        }
      }

      let nextStatus: RacePhase = 'racing';
      if (caught.raceEnded) {
        nextStatus = 'finished';
        const fin = await finalizeFinishedRaceTx(room, gs, tx);
        gs = fin.gs;
      }

      await tx.query(
        `update race_rooms set status = $2, game_state = $3::jsonb, updated_at = now() where id = $1`,
        [Number(room.id), nextStatus, JSON.stringify(gs)]
      );
      return { ok: true as const, roomId: Number(room.id) };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (view?.code) rtNotifyRoomDirty('race', view.code, view.status === 'finished');
    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, room: view, myEconomy });
  }

  if (path === '/api/race/rooms/rematch' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const code = sanitizeRaceRoomCode(body?.code);
    if (!code) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    const txRes = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbRaceRoom>(
        `select * from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[] for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, error: 'not_in_room', status: 404 };
      if (room.status !== 'finished') return { ok: false as const, error: 'wrong_phase', status: 400 };

      const gs = normalizeServerState(room.game_state);
      const isHost = Number(room.host_user_id) === uid;
      if (isHost && typeof body?.trackId === 'string') {
        gs.rematchTrackId = normalizeRaceTrackId(body.trackId);
      }
      if (isHost && typeof body?.weatherPreset === 'string') {
        gs.rematchWeatherPreset = normalizeRaceWeatherPreset(body.weatherPreset);
      }
      const nextTrackId = gs.rematchTrackId
        ? normalizeRaceTrackId(gs.rematchTrackId)
        : normalizeRaceTrackId(room.track_id);
      const nextWeatherPreset = gs.rematchWeatherPreset
        ? normalizeRaceWeatherPreset(gs.rematchWeatherPreset)
        : normalizeRaceWeatherPreset(gs.weatherPreset);

      const votes = new Set(gs.rematchVotes);
      votes.add(uid);
      const humans = gs.racers.filter((r) => !r.isBot && r.userId);
      if (normalizeRaceMode(room.mode) === 'ranked' && humans.length < 2) {
        return { ok: false as const, error: 'need_2_humans_for_ranked', status: 400 };
      }
      const allVoted = humans.every((h) => votes.has(Number(h.userId)));

      if (allVoted) {
        const fee = Number(room.entry_fee_usd) || 0;
        if (fee > 0) {
          // Verify and deduct entry fee from all returning humans cleanly
          const charged: number[] = [];
          for (const h of humans) {
            const d = await applyRaceCashMutation(Number(h.userId), -fee, true, tx);
            if (!d.ok) {
              for (const refundUid of charged) {
                await applyRaceCashMutation(refundUid, fee, false, tx);
              }
              return { ok: false as const, error: 'insufficient_balance_for_rematch', status: 400 };
            }
            charged.push(Number(h.userId));
          }
        }
        const hostRacer = humans[0];
        const fresh = createInitialRaceState({
          trackId: nextTrackId,
          carClass: normalizeRaceCarClass(room.car_class),
          mode: normalizeRaceMode(room.mode),
          weatherPreset: nextWeatherPreset,
          fillBots: Boolean(room.fill_bots),
          hostUserId: Number(room.host_user_id),
          hostNick: hostRacer?.nick || room.host_nick,
          hostAvatar: hostRacer?.avatar || room.host_avatar,
          hostHighestCarId: hostRacer?.carId || 'car_none',
          hostUpgrades: hostRacer?.upgrades || { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
        });
        // Preserve all human slots in setup
        fresh.racers = humans.map((h, i) => ({
          ...h,
          slot: i,
          ready: false,
          position: i + 1,
          lap: 0,
          lapDistanceM: 0,
          totalDistanceM: 0,
          tireWear: 100,
          tireTemp: 62,
          ers: 30,
          ersBoostTicks: 0,
          ersDefendTicks: 0,
          punctured: false,
          inSlipstream: false,
          pitQueuedCompound: null,
          pitRemainingTicks: 0,
          pitStopsCount: 0,
          finished: false,
          finishTimeMs: null,
          gapToLeaderSec: 0,
          bestLapTicks: null,
          bestLapMs: null,
          lapStartMs: 0,
          currentLapTicks: 0,
        }));
        const setupEnds = new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString();
        await tx.query(
          `update race_rooms
           set status = 'setup', track_id = $4, phase_ends_at = $2, game_state = $3::jsonb, updated_at = now()
           where id = $1`,
          [Number(room.id), setupEnds, JSON.stringify(fresh), nextTrackId]
        );
        const trackLabel = RACE_TRACKS[nextTrackId]?.ruName || nextTrackId;
        await addRaceSysMsg(Number(room.id), `🔄 Реванш на трассе «${trackLabel}»! Подготовка машин (${RACE_SETUP_SEC} сек).`, tx);
      } else {
        gs.rematchVotes = Array.from(votes);
        await tx.query(`update race_rooms set game_state = $2::jsonb, updated_at = now() where id = $1`, [
          Number(room.id),
          JSON.stringify(gs),
        ]);
      }

      return { ok: true as const, roomId: Number(room.id) };
    });

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, txRes.status);
    const view = await buildRaceRoomView(txRes.roomId, uid);
    if (view?.code) rtNotifyRoomDirty('race', view.code, view.status === 'setup');
    const myEconomy = await buildMyRaceEconomy(uid);
    return sendJson({ ok: true, room: view, myEconomy });
  }

  if (path === '/api/race/rooms/chat' && req.method === 'POST') {
    const body = await readJson(req, 1_500);
    const code = sanitizeRaceRoomCode(body?.code);
    const text = sanitizeRaceChatText(body?.text);
    if (!text) return sendJson({ ok: false, error: 'empty_message' }, 400);

    const rRes = await db.query<DbRaceRoom>(
      `select * from race_rooms where code = $1 and participant_ids @> array[$2]::bigint[]`,
      [code, uid]
    );
    const room = rRes.rows[0];
    if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);

    const recentMsg = await db.query<{ created_at: string }>(
      `select created_at from race_messages
       where room_id = $1 and user_id = $2
       order by id desc limit 1`,
      [Number(room.id), uid]
    );
    const lastSentMs = recentMsg.rows[0]?.created_at ? Date.parse(String(recentMsg.rows[0].created_at)) : 0;
    if (Number.isFinite(lastSentMs) && Date.now() - lastSentMs < 1500) {
      return sendJson({ ok: false, error: 'chat_rate_limited' }, 429);
    }

    const gs = normalizeServerState(room.game_state);
    const me = gs.racers.find((r) => !r.isBot && Number(r.userId) === uid);
    await db.query(
      `insert into race_messages (room_id, user_id, sender_name, avatar, text)
       values ($1, $2, $3, $4, $5)`,
      [Number(room.id), uid, me?.nick || 'Гонщик', me?.avatar || '🏎️', text]
    );
    const view = await buildRaceRoomView(Number(room.id), uid);
    rtNotifyRoomDirty('race', code, false);
    return sendJson({ ok: true, room: view });
  }

  return sendJson({ ok: false, error: 'not_found' }, 404);
}
