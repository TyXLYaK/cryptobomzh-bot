import { db, withTransaction } from '../db';
import { notifyPlayerViaTelegramBot } from '../extraRoutes';
import { depositRewardToBoostVault } from '../../src/core/boostVault';
import { computeCopySessionState } from '../../src/core/copytrade';
import { computeFuturesPnlAtPrice } from '../../src/core/futuresSettlement';
import { getListingRoundOutcome, getListingRoundState } from '../../src/core/listing';
import {
  MIN_CLAN_TOURNAMENT_MEMBERS,
  TOURNAMENT_TIER_CONFIGS,
  computeExchangeTournamentRoiPct,
  getTournamentCycleWindow,
  getTournamentRewardForRank,
  getTournamentTierConfig,
  resolveEligibleTierForWorth,
  type ClanTournamentMemberContributionDto,
  type TournamentRewardTierDef,
  type TournamentScope,
  type TournamentStandingRowDto,
  type TournamentStatus,
  type TournamentSummaryDto,
  type TournamentTier,
} from '../../src/core/tournaments';
import type {
  ActiveCopyPos,
  ActiveListingPos,
  ActiveOptionPos,
  FuturesPosition,
  GameState,
} from '../../src/types/game';
import {
  getMemberRoleFromClan,
  resolveVerifiedNameStyleId,
  type ServerRouteContext,
} from './shared';

let lastSyncMs = 0;

function safeWorth(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

function round2(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function extractExchangeProfit(state: Record<string, unknown> | null | undefined): number {
  if (!state || typeof state !== 'object') return 0;
  const stats = state.stats;
  if (!stats || typeof stats !== 'object') return 0;
  return round2((stats as Record<string, unknown>).exchangeProfitTotal);
}

/**
 * Adds any positive unrealized profit from currently open Spot, Futures, Option,
 * Listing, or Copy-Trading positions to the registration baseline so players cannot
 * open a profitable trade before entering, register, and immediately settle it for
 * free tournament score.
 */
function computePositiveUnrealizedExchangePnl(
  state: Record<string, unknown> | null | undefined,
  coinsRaw: unknown,
  nowMs = Date.now()
): number {
  if (!state || typeof state !== 'object') return 0;
  const priceMap = new Map<string, number>();
  if (Array.isArray(coinsRaw)) {
    for (const c of coinsRaw) {
      if (c && typeof c === 'object') {
        const rec = c as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id : '';
        const price = Number(rec.price);
        if (id && Number.isFinite(price) && price > 0) {
          priceMap.set(id, price);
        }
      }
    }
  }

  let total = 0;

  if (priceMap.size > 0) {
    // 1) Open futures position
    const fp = state.futuresPos;
    if (fp && typeof fp === 'object' && !Array.isArray(fp)) {
      const pos = fp as Partial<FuturesPosition>;
      const curPrice = typeof pos.coinId === 'string' ? priceMap.get(pos.coinId) : undefined;
      if (
        curPrice &&
        Number.isFinite(Number(pos.entryPrice)) &&
        Number(pos.entryPrice) > 0 &&
        Number.isFinite(Number(pos.margin)) &&
        Number(pos.margin) > 0 &&
        Number.isFinite(Number(pos.leverage)) &&
        Number(pos.leverage) > 0 &&
        (pos.side === 'long' || pos.side === 'short')
      ) {
        const { pnl } = computeFuturesPnlAtPrice(pos as FuturesPosition, curPrice);
        if (Number.isFinite(pnl) && pnl > 0) {
          total += pnl;
        }
      }
    }

    // 2) Open spot holdings with positive unrealized gain
    const holdings = state.holdings;
    const avgPrices = state.avgEntryPrices;
    if (
      holdings &&
      typeof holdings === 'object' &&
      !Array.isArray(holdings) &&
      avgPrices &&
      typeof avgPrices === 'object' &&
      !Array.isArray(avgPrices)
    ) {
      const hRec = holdings as Record<string, unknown>;
      const aRec = avgPrices as Record<string, unknown>;
      for (const [coinId, rawQty] of Object.entries(hRec)) {
        const qty = Number(rawQty);
        const entry = Number(aRec[coinId]);
        const curPrice = priceMap.get(coinId);
        if (
          Number.isFinite(qty) &&
          qty > 0 &&
          Number.isFinite(entry) &&
          entry > 0 &&
          curPrice &&
          curPrice > entry
        ) {
          total += (curPrice - entry) * qty;
        }
      }
    }

    // 3) Open turbo option currently in-the-money
    const ao = state.activeOption;
    if (ao && typeof ao === 'object' && !Array.isArray(ao)) {
      const opt = ao as Partial<ActiveOptionPos>;
      const curPrice = typeof opt.coinId === 'string' ? priceMap.get(opt.coinId) : undefined;
      const strike = Number(opt.strikePrice);
      const stake = Number(opt.stake);
      const mult = Number(opt.payoutMult);
      if (
        curPrice &&
        Number.isFinite(strike) &&
        strike > 0 &&
        Number.isFinite(stake) &&
        stake > 0 &&
        Number.isFinite(mult) &&
        mult > 1 &&
        mult <= 5
      ) {
        const winning =
          (opt.direction === 'up' && curPrice > strike) ||
          (opt.direction === 'down' && curPrice < strike);
        if (winning) {
          total += stake * (mult - 1);
        }
      }
    }
  }

  // 4) Open Launchpad listing position (independent of spot priceMap)
  const al = state.activeListing;
  if (al && typeof al === 'object' && !Array.isArray(al)) {
    const listing = al as Partial<ActiveListingPos>;
    const roundId = Math.floor(Number(listing.roundId));
    const invested = Number(listing.investedUsd);
    const netStake = Number(listing.netStakeUsd);
    if (
      Number.isSafeInteger(roundId) &&
      roundId > 0 &&
      Number.isFinite(invested) &&
      invested > 0 &&
      Number.isFinite(netStake) &&
      netStake > 0
    ) {
      const curRound = getListingRoundState(nowMs);
      const mult =
        curRound.roundId === roundId
          ? curRound.currentMult
          : curRound.roundId > roundId
            ? getListingRoundOutcome(roundId).closeMult
            : 1;
      if (Number.isFinite(mult) && mult > 0) {
        const estPnl = netStake * mult - invested;
        if (Number.isFinite(estPnl) && estPnl > 0) {
          total += estPnl;
        }
      }
    }
  }

  // 5) Open Copy-Trading session (independent of spot priceMap)
  const ac = state.activeCopy;
  if (ac && typeof ac === 'object' && !Array.isArray(ac)) {
    const copyPos = ac as Partial<ActiveCopyPos>;
    const invested = Number(copyPos.investedUsd);
    const netStake = Number(copyPos.netStakeUsd);
    const startSlot = Number(copyPos.startSlotId);
    const slPct = Number(copyPos.stopLossPct);
    const profitShare = Number(copyPos.profitShareRate);
    if (
      typeof copyPos.traderId === 'string' &&
      copyPos.traderId.length > 0 &&
      Number.isFinite(invested) &&
      invested > 0 &&
      Number.isFinite(netStake) &&
      netStake > 0 &&
      Number.isFinite(startSlot) &&
      Number.isFinite(slPct) &&
      Number.isFinite(profitShare) &&
      profitShare >= 0 &&
      profitShare <= 1
    ) {
      try {
        const computed = computeCopySessionState(copyPos as ActiveCopyPos, nowMs);
        if (Number.isFinite(computed.pnlUsd) && computed.pnlUsd > 0) {
          total += computed.pnlUsd;
        }
      } catch {
        // Ignore malformed legacy copy session snapshots
      }
    }
  }

  return round2(Math.max(0, total));
}

export async function loadPlayerTournamentStats(
  uid: number
): Promise<{ tournamentWins: number; tournamentPodiums: number }> {
  try {
    const soloRes = await db.query<{ wins: string | number; podiums: string | number }>(
      `select
         count(*) filter (where final_rank = 1)::int as wins,
         count(*) filter (where final_rank is not null and final_rank <= 3)::int as podiums
       from tournament_entries
       where user_id = $1`,
      [uid]
    );
    const clanRes = await db.query<{ wins: string | number; podiums: string | number }>(
      `select
         count(*) filter (where e.final_rank = 1)::int as wins,
         count(*) filter (where e.final_rank is not null and e.final_rank <= 3)::int as podiums
       from tournament_clan_entries e
       join tournaments t on t.id = e.tournament_id
       where t.status = 'finished'
         and (e.member_baselines ? $1::text)`,
      [String(uid)]
    );
    const wins =
      Math.max(0, Math.floor(Number(soloRes.rows[0]?.wins) || 0)) +
      Math.max(0, Math.floor(Number(clanRes.rows[0]?.wins) || 0));
    const podiums =
      Math.max(0, Math.floor(Number(soloRes.rows[0]?.podiums) || 0)) +
      Math.max(0, Math.floor(Number(clanRes.rows[0]?.podiums) || 0));
    return { tournamentWins: wins, tournamentPodiums: podiums };
  } catch {
    return { tournamentWins: 0, tournamentPodiums: 0 };
  }
}

function parseMemberBaselines(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanId = String(k || '').trim();
    if (!/^\d+$/.test(cleanId)) continue;
    const n = Number(v);
    out[cleanId] = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }
  return out;
}

function asScope(raw: string): TournamentScope {
  return raw === 'clan' ? 'clan' : 'solo';
}

function asTier(raw: string): TournamentTier {
  if (raw === 'mid' || raw === 'whale') return raw;
  return 'rookie';
}

function asStatus(raw: string): TournamentStatus {
  if (raw === 'open' || raw === 'finished') return raw;
  return 'active';
}

function canRegisterClanRole(role: string): boolean {
  return role === 'leader' || role === 'deputy' || role === 'officer';
}

async function computeClanVerifiedWorth(clanTag: string): Promise<{ totalWorth: number; memberCount: number }> {
  if (!clanTag) return { totalWorth: 0, memberCount: 0 };
  const res = await db.query<{ total_worth: string | number; member_count: string | number }>(
    `select coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth,
            count(*)::int as member_count
     from players p
     where p.syndicate_tag = $1 and p.is_banned = false and (p.score_verified = true or coalesce(p.cheat_strikes, 0) = 0)`,
    [clanTag]
  );
  return {
    totalWorth: safeWorth(res.rows[0]?.total_worth),
    memberCount: Math.max(0, Math.floor(Number(res.rows[0]?.member_count) || 0)),
  };
}

type TxClient = Parameters<Parameters<typeof withTransaction>[0]>[0];

async function creditTournamentRewardToPlayer(
  tx: TxClient,
  uid: number,
  reward: TournamentRewardTierDef,
  nowMs: number
): Promise<{
  balance: number;
  starsBalance: number;
  seasonBonusPoints: number;
  boostVault: ReturnType<typeof depositRewardToBoostVault>['vault'];
  adminRevision: number;
  saveSeq: number;
} | null> {
  const pRes = await tx.query<{ is_banned: boolean; stars_balance: number }>(
    `select is_banned, stars_balance from players where user_id = $1 for update`,
    [uid]
  );
  const p = pRes.rows[0];
  if (!p || p.is_banned) return null;

  const nextStars = Math.max(0, Math.floor(Number(p.stars_balance) || 0)) + reward.stars;
  await tx.query(`update players set stars_balance = $2 where user_id = $1`, [uid, nextStars]);

  const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
    `select state from saves where user_id = $1 for update`,
    [uid]
  );
  const snap =
    saveRes.rows[0]?.state && typeof saveRes.rows[0].state === 'object'
      ? { ...saveRes.rows[0].state }
      : {};
  const nextBalance =
    Math.round((Math.max(0, Number(snap.balance) || 0) + reward.cashUsd) * 100) / 100;
  const nextSeasonBonus =
    Math.max(0, Math.round(Number(snap.seasonBonusPoints) || 0)) + reward.seasonPoints;
  const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
  const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;

  const vaultDep = depositRewardToBoostVault(
    snap.boostVault as GameState['boostVault'] | undefined,
    reward.boostId ? { boostId: reward.boostId, boostHours: reward.boostHours ?? 24 } : {},
    nowMs
  );

  const nextState = {
    ...snap,
    balance: nextBalance,
    seasonBonusPoints: nextSeasonBonus,
    boostVault: vaultDep.vault,
    adminRevision: nextAdminRev,
    saveSeq: nextSaveSeq,
  };
  await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
    uid,
    JSON.stringify(nextState),
  ]);

  return {
    balance: nextBalance,
    starsBalance: nextStars,
    seasonBonusPoints: nextSeasonBonus,
    boostVault: vaultDep.vault,
    adminRevision: nextAdminRev,
    saveSeq: nextSaveSeq,
  };
}

function formatTournamentRewardSummary(reward: TournamentRewardTierDef): string {
  const cashStr = `$${Math.round(reward.cashUsd).toLocaleString('en-US')}`;
  const boostStr = reward.boostId ? `, +буст (${reward.boostHours ?? 24} ч)` : '';
  return `${cashStr}, +${reward.stars} ⭐, +${reward.seasonPoints} SP${boostStr}`;
}

function formatSignedRoi(roiPct: number): string {
  return `${roiPct >= 0 ? '+' : ''}${roiPct.toFixed(2)}%`;
}

/**
 * Ensures all 6 (scope x tier) active cycles exist and finalizes expired tournaments
 * using exchange-only realized profit ROI %, auto-crediting rewards atomically and
 * notifying all participants via Telegram bot and Android APK notifications.
 */
export async function ensureActiveTournamentsAndFinalize(
  nowMs = Date.now(),
  force = false,
  botToken = ''
): Promise<void> {
  if (!force && nowMs - lastSyncMs < 15_000) return;
  lastSyncMs = nowMs;

  // 1) Finalize expired tournaments atomically
  const expiredRes = await db.query<{ id: number; scope: string; tier: string; ends_at: string }>(
    `select id, scope, tier, ends_at
     from tournaments
     where status in ('open', 'active') and ends_at <= to_timestamp($1 / 1000.0)
     limit 24`,
    [nowMs]
  );

  for (const row of expiredRes.rows) {
    const tId = Number(row.id);
    const scope = asScope(row.scope);
    const tier = asTier(row.tier);
    const cfg = getTournamentTierConfig(scope, tier);

    const pendingNotifications: Array<{ userId: number; title: string; body: string }> = [];

    await withTransaction(async (tx) => {
      const lockRes = await tx.query<{ status: string }>(
        `select status from tournaments where id = $1 for update`,
        [tId]
      );
      if (!lockRes.rows[0] || lockRes.rows[0].status === 'finished') return;

      if (scope === 'solo') {
        const entries = await tx.query<{
          user_id: string;
          start_net_worth: number;
          start_exchange_profit: number;
          joined_at: string;
          live_worth: number;
          is_active_player: boolean;
          state: Record<string, unknown> | null;
        }>(
          `select e.user_id, e.start_net_worth, e.start_exchange_profit, e.joined_at,
                  coalesce(greatest(0, p.net_worth), e.current_net_worth) as live_worth,
                  (p.user_id is not null) as is_active_player,
                  s.state
           from tournament_entries e
           left join players p on p.user_id = e.user_id and p.is_banned = false
           left join saves s on s.user_id = e.user_id
           where e.tournament_id = $1`,
          [tId]
        );
        const ranked = entries.rows
          .map((e) => {
            const startWorth = safeWorth(e.start_net_worth);
            const curWorth = safeWorth(e.live_worth);
            const startEx = round2(e.start_exchange_profit);
            const curEx = extractExchangeProfit(e.state);
            const profitDelta = round2(curEx - startEx);
            const roiPct = computeExchangeTournamentRoiPct(profitDelta, startWorth, cfg.roiBaselineFloor);
            return {
              userId: String(e.user_id),
              isActivePlayer: Boolean(e.is_active_player),
              curWorth,
              profitDelta,
              roiPct,
              joinedAtMs: Date.parse(e.joined_at) || 0,
            };
          })
          .sort((a, b) => b.roiPct - a.roiPct || b.profitDelta - a.profitDelta || a.joinedAtMs - b.joinedAtMs);

        for (let i = 0; i < ranked.length; i++) {
          const item = ranked[i];
          const rank = i + 1;
          await tx.query(
            `update tournament_entries
             set current_net_worth = $3,
                 current_exchange_profit = $4,
                 roi_pct = $5,
                 final_rank = $6
             where tournament_id = $1 and user_id = $2`,
            [tId, item.userId, item.curWorth, item.profitDelta, item.roiPct, rank]
          );

          const uidNum = Number(item.userId);
          if (!item.isActivePlayer || !Number.isSafeInteger(uidNum) || uidNum <= 0) continue;

          const reward = item.profitDelta > 0 ? getTournamentRewardForRank('solo', tier, rank) : null;
          let autoCredited = false;
          if (reward) {
            const claimRes = await tx.query<{ user_id: string }>(
              `update tournament_entries
               set reward_claimed_at = now()
               where tournament_id = $1 and user_id = $2 and reward_claimed_at is null
               returning user_id`,
              [tId, uidNum]
            );
            if (claimRes.rows[0]) {
              const credited = await creditTournamentRewardToPlayer(tx, uidNum, reward, nowMs);
              autoCredited = Boolean(credited);
            }
          }

          if (reward && autoCredited) {
            pendingNotifications.push({
              userId: uidNum,
              title: `🏆 ${cfg.titleRu} — #${rank}`,
              body: `Турнир «${cfg.titleRu}» завершён! Вы заняли #${rank} (ROI ${formatSignedRoi(item.roiPct)}). Награда зачислена автоматически: ${formatTournamentRewardSummary(reward)}.`,
            });
          } else {
            pendingNotifications.push({
              userId: uidNum,
              title: `🏁 ${cfg.titleRu} — #${rank}`,
              body: `Турнир «${cfg.titleRu}» завершён! Вы заняли #${rank} (ROI ${formatSignedRoi(item.roiPct)}). Новый цикл уже стартовал!`,
            });
          }
        }
      } else {
        const entries = await tx.query<{
          clan_tag: string;
          start_total_worth: number;
          member_baselines: unknown;
          joined_at: string;
        }>(
          `select clan_tag, start_total_worth, member_baselines, joined_at
           from tournament_clan_entries
           where tournament_id = $1`,
          [tId]
        );
        const ranked: Array<{
          clanTag: string;
          curWorth: number;
          profitDelta: number;
          roiPct: number;
          joinedAtMs: number;
          notifyMemberIds: number[];
        }> = [];
        for (const e of entries.rows) {
          const baselines = parseMemberBaselines(e.member_baselines);
          const memberIds = Object.keys(baselines).map((id) => Number(id));
          const notifyMemberIds: number[] = [];
          let profitDelta = 0;
          if (memberIds.length > 0) {
            const mRes = await tx.query<{ user_id: string; state: Record<string, unknown> | null }>(
              `select p.user_id, s.state
               from players p
               left join saves s on s.user_id = p.user_id
               where p.user_id = any($1::bigint[]) and p.is_banned = false`,
              [memberIds]
            );
            for (const m of mRes.rows) {
              const uidKey = String(m.user_id);
              const uidNum = Number(uidKey);
              if (Number.isSafeInteger(uidNum) && uidNum > 0) notifyMemberIds.push(uidNum);
              const base = baselines[uidKey] ?? 0;
              profitDelta = round2(profitDelta + (extractExchangeProfit(m.state) - base));
            }
          }
          const wRes = await tx.query<{ total_worth: string | number }>(
            `select coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth
             from players p
             where p.syndicate_tag = $1 and p.is_banned = false`,
            [e.clan_tag]
          );
          const startWorth = safeWorth(e.start_total_worth);
          const curWorth = safeWorth(wRes.rows[0]?.total_worth);
          const roiPct = computeExchangeTournamentRoiPct(profitDelta, startWorth, cfg.roiBaselineFloor);
          ranked.push({
            clanTag: e.clan_tag,
            curWorth,
            profitDelta,
            roiPct,
            joinedAtMs: Date.parse(e.joined_at) || 0,
            notifyMemberIds,
          });
        }
        ranked.sort((a, b) => b.roiPct - a.roiPct || b.profitDelta - a.profitDelta || a.joinedAtMs - b.joinedAtMs);
        for (let i = 0; i < ranked.length; i++) {
          const item = ranked[i];
          const rank = i + 1;
          await tx.query(
            `update tournament_clan_entries
             set current_total_worth = $3,
                 current_exchange_profit = $4,
                 roi_pct = $5,
                 final_rank = $6
             where tournament_id = $1 and clan_tag = $2`,
            [tId, item.clanTag, item.curWorth, item.profitDelta, item.roiPct, rank]
          );

          const reward = item.profitDelta > 0 ? getTournamentRewardForRank('clan', tier, rank) : null;
          const rewardedIds = new Set<number>();

          if (reward) {
            if ((reward.clanTreasuryUsd || 0) > 0 || (reward.clanXp || 0) > 0) {
              const treasuryRes = await tx.query<{ clan_tag: string }>(
                `update tournament_clan_entries
                 set treasury_paid_at = now()
                 where tournament_id = $1 and clan_tag = $2 and treasury_paid_at is null
                 returning clan_tag`,
                [tId, item.clanTag]
              );
              if (treasuryRes.rows[0]) {
                await tx.query(
                  `update clans
                   set treasury_usd = coalesce(treasury_usd, 0) + $2,
                       clan_xp = coalesce(clan_xp, 0) + $3
                   where tag = $1`,
                  [item.clanTag, reward.clanTreasuryUsd || 0, reward.clanXp || 0]
                );
              }
            }

            const eligibleMembersRes = await tx.query<{ user_id: string }>(
              `select user_id
               from players
               where syndicate_tag = $1
                 and is_banned = false
                 and clan_joined_at is not null
                 and clan_joined_at <= $2::timestamptz`,
              [item.clanTag, row.ends_at]
            );
            for (const em of eligibleMembersRes.rows) {
              const memberUid = Number(em.user_id);
              if (!Number.isSafeInteger(memberUid) || memberUid <= 0) continue;
              const insRes = await tx.query<{ user_id: string }>(
                `insert into tournament_clan_reward_claims (tournament_id, clan_tag, user_id)
                 values ($1, $2, $3)
                 on conflict (tournament_id, user_id) do nothing
                 returning user_id`,
                [tId, item.clanTag, memberUid]
              );
              if (!insRes.rows[0]) continue;
              const credited = await creditTournamentRewardToPlayer(tx, memberUid, reward, nowMs);
              if (credited) {
                rewardedIds.add(memberUid);
                pendingNotifications.push({
                  userId: memberUid,
                  title: `🏆 [${item.clanTag}] ${cfg.titleRu} — #${rank}`,
                  body: `Клановый турнир «${cfg.titleRu}» завершён! Ваш клан [${item.clanTag}] занял #${rank} (ROI ${formatSignedRoi(item.roiPct)}). Награда зачислена автоматически: ${formatTournamentRewardSummary(reward)}.`,
                });
              }
            }
          }

          const allSeen = new Set<number>(item.notifyMemberIds);
          for (const uidNum of allSeen) {
            if (rewardedIds.has(uidNum)) continue;
            pendingNotifications.push({
              userId: uidNum,
              title: `🏁 [${item.clanTag}] ${cfg.titleRu} — #${rank}`,
              body: `Клановый турнир «${cfg.titleRu}» завершён! Ваш клан [${item.clanTag}] занял #${rank} (ROI ${formatSignedRoi(item.roiPct)}). Новый цикл уже стартовал!`,
            });
          }
        }
      }

      await tx.query(`update tournaments set status = 'finished' where id = $1`, [tId]);
    });

    for (const n of pendingNotifications) {
      void notifyPlayerViaTelegramBot(botToken, n.userId, n.body, {
        category: 'tournament',
        title: n.title,
      }).catch(() => {});
    }
  }

  // 2) Ensure current active cycle exists for every (scope, tier)
  for (const cfg of TOURNAMENT_TIER_CONFIGS) {
    const win = getTournamentCycleWindow(cfg.scope, cfg.tier, nowMs);
    await db.query(
      `insert into tournaments (scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status, cycle_key)
       values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, 'active', $8)
       on conflict (cycle_key) do nothing`,
      [
        cfg.scope,
        cfg.tier,
        cfg.titleRu,
        cfg.titleEn,
        cfg.maxParticipants,
        win.startsAtIso,
        win.endsAtIso,
        win.cycleKey,
      ]
    );
  }
}

async function computeLiveSoloStandings(
  tId: number,
  tier: TournamentTier,
  status: TournamentStatus,
  viewerUid: number | null
): Promise<TournamentStandingRowDto[]> {
  const cfg = getTournamentTierConfig('solo', tier);
  const res = await db.query<{
    user_id: string;
    display_name: string | null;
    avatar: string | null;
    syndicate_tag: string | null;
    start_net_worth: number;
    current_net_worth: number;
    start_exchange_profit: number;
    current_exchange_profit: number;
    roi_pct: number;
    final_rank: number | null;
    joined_at: string;
    live_worth: number;
    state: Record<string, unknown> | null;
  }>(
    `select e.user_id, p.display_name, p.avatar, p.syndicate_tag,
            e.start_net_worth, e.current_net_worth,
            e.start_exchange_profit, e.current_exchange_profit,
            e.roi_pct, e.final_rank, e.joined_at,
            coalesce(greatest(0, p.net_worth), e.current_net_worth) as live_worth,
            s.state
     from tournament_entries e
     left join players p on p.user_id = e.user_id
     left join saves s on s.user_id = e.user_id
     where e.tournament_id = $1
     limit 500`,
    [tId]
  );

  const mapped = res.rows.map((r) => {
    const isMe = viewerUid !== null && String(r.user_id) === String(viewerUid);
    const hidden = Boolean(r.state?.profileHidden) && !isMe;
    const startWorth = safeWorth(r.start_net_worth);
    const currentWorth = status === 'finished' ? safeWorth(r.current_net_worth) : safeWorth(r.live_worth);
    const exchangeProfit =
      status === 'finished'
        ? round2(r.current_exchange_profit)
        : round2(extractExchangeProfit(r.state) - round2(r.start_exchange_profit));
    const roiPct =
      status === 'finished'
        ? round2(r.roi_pct)
        : computeExchangeTournamentRoiPct(exchangeProfit, startWorth, cfg.roiBaselineFloor);
    return {
      subjectId: String(r.user_id),
      name: hidden ? 'Скрытый трейдер' : String(r.display_name || 'CryptoBum'),
      avatar: hidden ? '🕵️' : String(r.avatar || '👤'),
      nameStyleId: hidden ? 'name_default' : resolveVerifiedNameStyleId(r.state),
      clanTag: hidden ? '' : String(r.syndicate_tag || '').trim().toUpperCase(),
      startWorth,
      currentWorth,
      exchangeProfit,
      roiPct,
      isMe,
      finalRank: r.final_rank ? Math.max(1, Math.floor(Number(r.final_rank))) : null,
      joinedAtMs: Date.parse(r.joined_at) || 0,
    };
  });

  mapped.sort((a, b) => {
    if (status === 'finished' && a.finalRank && b.finalRank) return a.finalRank - b.finalRank;
    return b.roiPct - a.roiPct || b.exchangeProfit - a.exchangeProfit || a.joinedAtMs - b.joinedAtMs;
  });

  return mapped.map((item, idx) => {
    const rank = status === 'finished' && item.finalRank ? item.finalRank : idx + 1;
    return {
      rank,
      subjectId: item.subjectId,
      name: item.name,
      avatar: item.avatar,
      nameStyleId: item.nameStyleId,
      clanTag: item.clanTag || undefined,
      startWorth: item.startWorth,
      currentWorth: item.currentWorth,
      exchangeProfit: item.exchangeProfit,
      roiPct: item.roiPct,
      isMe: item.isMe,
      reward: item.exchangeProfit > 0 ? getTournamentRewardForRank('solo', tier, rank) : null,
    };
  });
}

async function computeLiveClanStandings(
  tId: number,
  tier: TournamentTier,
  status: TournamentStatus,
  viewerClanTag: string
): Promise<TournamentStandingRowDto[]> {
  const cfg = getTournamentTierConfig('clan', tier);
  const res = await db.query<{
    clan_tag: string;
    clan_name: string | null;
    clan_icon: string | null;
    start_total_worth: number;
    start_member_count: number;
    current_total_worth: number;
    member_baselines: unknown;
    current_exchange_profit: number;
    roi_pct: number;
    final_rank: number | null;
    joined_at: string;
  }>(
    `select e.clan_tag, c.name as clan_name, c.icon as clan_icon,
            e.start_total_worth, e.start_member_count, e.current_total_worth,
            e.member_baselines, e.current_exchange_profit,
            e.roi_pct, e.final_rank, e.joined_at
     from tournament_clan_entries e
     left join clans c on c.tag = e.clan_tag
     where e.tournament_id = $1
     limit 200`,
    [tId]
  );

  const memberCurrentExMap = new Map<string, number>();
  const worthByTag = new Map<string, { totalWorth: number; memberCount: number }>();

  if (status !== 'finished' && res.rows.length > 0) {
    const allMemberIds = new Set<number>();
    const tags: string[] = [];
    for (const r of res.rows) {
      tags.push(r.clan_tag);
      const baselines = parseMemberBaselines(r.member_baselines);
      for (const uidStr of Object.keys(baselines)) {
        allMemberIds.add(Number(uidStr));
      }
    }

    if (allMemberIds.size > 0) {
      const mRes = await db.query<{ user_id: string; state: Record<string, unknown> | null }>(
        `select p.user_id, s.state
         from players p
         left join saves s on s.user_id = p.user_id
         where p.user_id = any($1::bigint[]) and p.is_banned = false`,
        [Array.from(allMemberIds)]
      );
      for (const m of mRes.rows) {
        memberCurrentExMap.set(String(m.user_id), extractExchangeProfit(m.state));
      }
    }

    const aggRes = await db.query<{
      syndicate_tag: string;
      total_worth: string | number;
      member_count: string | number;
    }>(
      `select p.syndicate_tag,
              coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth,
              count(*)::int as member_count
       from players p
       where p.syndicate_tag = any($1::text[])
         and p.is_banned = false
       group by p.syndicate_tag`,
      [tags]
    );
    for (const row of aggRes.rows) {
      worthByTag.set(row.syndicate_tag, {
        totalWorth: safeWorth(row.total_worth),
        memberCount: Math.max(1, Math.floor(Number(row.member_count) || 1)),
      });
    }
  }

  const mapped = res.rows.map((r) => {
    const startWorth = safeWorth(r.start_total_worth);
    const live = worthByTag.get(r.clan_tag);
    const currentWorth = status === 'finished' ? safeWorth(r.current_total_worth) : live?.totalWorth ?? startWorth;
    const memberCount = live?.memberCount ?? Math.max(1, Math.floor(Number(r.start_member_count) || 1));

    let exchangeProfit = round2(r.current_exchange_profit);
    if (status !== 'finished') {
      const baselines = parseMemberBaselines(r.member_baselines);
      let deltaSum = 0;
      for (const [uidStr, base] of Object.entries(baselines)) {
        const cur = memberCurrentExMap.get(uidStr);
        if (cur !== undefined) {
          deltaSum += cur - base;
        }
      }
      exchangeProfit = round2(deltaSum);
    }

    const roiPct =
      status === 'finished'
        ? round2(r.roi_pct)
        : computeExchangeTournamentRoiPct(exchangeProfit, startWorth, cfg.roiBaselineFloor);
    return {
      subjectId: r.clan_tag,
      name: String(r.clan_name || r.clan_tag),
      avatar: String(r.clan_icon || '🛡️'),
      clanTag: r.clan_tag,
      memberCount,
      startWorth,
      currentWorth,
      exchangeProfit,
      roiPct,
      isMe: Boolean(viewerClanTag) && r.clan_tag === viewerClanTag,
      finalRank: r.final_rank ? Math.max(1, Math.floor(Number(r.final_rank))) : null,
      joinedAtMs: Date.parse(r.joined_at) || 0,
    };
  });

  mapped.sort((a, b) => {
    if (status === 'finished' && a.finalRank && b.finalRank) return a.finalRank - b.finalRank;
    return b.roiPct - a.roiPct || b.exchangeProfit - a.exchangeProfit || a.joinedAtMs - b.joinedAtMs;
  });

  return mapped.map((item, idx) => {
    const rank = status === 'finished' && item.finalRank ? item.finalRank : idx + 1;
    return {
      rank,
      subjectId: item.subjectId,
      name: item.name,
      avatar: item.avatar,
      clanTag: item.clanTag,
      memberCount: item.memberCount,
      startWorth: item.startWorth,
      currentWorth: item.currentWorth,
      exchangeProfit: item.exchangeProfit,
      roiPct: item.roiPct,
      isMe: item.isMe,
      reward: item.exchangeProfit > 0 ? getTournamentRewardForRank('clan', tier, rank) : null,
    };
  });
}

export async function handleTournamentRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId } = ctx;

  if (path === '/api/tournaments' && req.method === 'GET') {
    const nowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(nowMs, false, ctx.botToken);
    const uid = authUserId(req);

    let playerNetWorth = 0;
    let playerScoreVerified = false;
    let clanTag = '';
    let clanName = '';
    let clanTotalWorth = 0;
    let clanMemberCount = 0;
    let clanRole = '';
    let playerClanJoinedAtMs = 0;

    if (uid) {
      const pRes = await db.query<{
        net_worth: number;
        score_verified: boolean;
        cheat_strikes: number;
        is_banned: boolean;
        syndicate_tag: string | null;
        clan_joined_at: string | null;
      }>(
        `select net_worth, score_verified, coalesce(cheat_strikes, 0) as cheat_strikes, is_banned, syndicate_tag, clan_joined_at
         from players where user_id = $1`,
        [uid]
      );
      const p = pRes.rows[0];
      if (p) {
        playerNetWorth = safeWorth(p.net_worth);
        playerScoreVerified = !p.is_banned && (Boolean(p.score_verified) || Number(p.cheat_strikes || 0) === 0);
        clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        playerClanJoinedAtMs = p.clan_joined_at ? Date.parse(p.clan_joined_at) || 0 : 0;
      }
      if (clanTag) {
        const cRes = await db.query<{
          name: string;
          founder_user_id: string;
          member_roles: unknown;
        }>(`select name, founder_user_id, member_roles from clans where tag = $1`, [clanTag]);
        const c = cRes.rows[0];
        if (c) {
          clanName = c.name;
          clanRole = getMemberRoleFromClan(String(c.founder_user_id || ''), c.member_roles, String(uid));
          const cw = await computeClanVerifiedWorth(clanTag);
          clanTotalWorth = cw.totalWorth;
          clanMemberCount = cw.memberCount;
        }
      }
    }

    const playerSoloTier = resolveEligibleTierForWorth('solo', playerNetWorth);
    const clanTier = clanTag ? resolveEligibleTierForWorth('clan', clanTotalWorth) : null;
    const canRegisterClan = Boolean(clanTag) && canRegisterClanRole(clanRole);

    const activeRes = await db.query<{
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }>(
      `select id, scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status
       from tournaments
       where status in ('open', 'active')
       order by scope desc,
                case tier when 'rookie' then 1 when 'mid' then 2 else 3 end asc`
    );

    const finishedRes = await db.query<{
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }>(
      `select id, scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status
       from tournaments
       where status = 'finished'
       order by ends_at desc
       limit 12`
    );

    const allIds = [...activeRes.rows, ...finishedRes.rows].map((r) => Number(r.id));
    const soloCounts = new Map<number, number>();
    const clanCounts = new Map<number, number>();
    const mySoloEntries = new Map<number, { claimed: boolean }>();
    const myClanClaims = new Set<number>();

    if (allIds.length > 0) {
      const scRes = await db.query<{ tournament_id: number; cnt: string | number }>(
        `select tournament_id, count(*)::int as cnt
         from tournament_entries
         where tournament_id = any($1::int[])
         group by tournament_id`,
        [allIds]
      );
      for (const r of scRes.rows) soloCounts.set(Number(r.tournament_id), Number(r.cnt) || 0);

      const ccRes = await db.query<{ tournament_id: number; cnt: string | number }>(
        `select tournament_id, count(*)::int as cnt
         from tournament_clan_entries
         where tournament_id = any($1::int[])
         group by tournament_id`,
        [allIds]
      );
      for (const r of ccRes.rows) clanCounts.set(Number(r.tournament_id), Number(r.cnt) || 0);

      if (uid) {
        const msRes = await db.query<{ tournament_id: number; reward_claimed_at: string | null }>(
          `select tournament_id, reward_claimed_at
           from tournament_entries
           where tournament_id = any($1::int[]) and user_id = $2`,
          [allIds, uid]
        );
        for (const r of msRes.rows) {
          mySoloEntries.set(Number(r.tournament_id), { claimed: Boolean(r.reward_claimed_at) });
        }

        const mcRes = await db.query<{ tournament_id: number }>(
          `select tournament_id
           from tournament_clan_reward_claims
           where tournament_id = any($1::int[]) and user_id = $2`,
          [allIds, uid]
        );
        for (const r of mcRes.rows) myClanClaims.add(Number(r.tournament_id));
      }
    }

    const buildSummary = async (row: {
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }): Promise<TournamentSummaryDto> => {
      const tId = Number(row.id);
      const scope = asScope(row.scope);
      const tier = asTier(row.tier);
      const status = asStatus(row.status);
      const cfg = getTournamentTierConfig(scope, tier);
      const filledCount = scope === 'solo' ? soloCounts.get(tId) || 0 : clanCounts.get(tId) || 0;

      let eligible = false;
      let ineligibleReason: TournamentSummaryDto['ineligibleReason'] = '';
      if (!uid) {
        eligible = false;
        ineligibleReason = '';
      } else if (!playerScoreVerified) {
        eligible = false;
        ineligibleReason = 'unverified';
      } else if (scope === 'solo') {
        if (playerNetWorth < cfg.minWorth) {
          ineligibleReason = 'worth_too_low';
        } else if (cfg.maxWorthExclusive !== null && playerNetWorth >= cfg.maxWorthExclusive) {
          ineligibleReason = 'worth_too_high';
        } else {
          eligible = true;
        }
      } else {
        if (!clanTag) {
          ineligibleReason = 'no_clan';
        } else if (!canRegisterClan) {
          ineligibleReason = 'clan_role_required';
        } else if (clanMemberCount < MIN_CLAN_TOURNAMENT_MEMBERS) {
          ineligibleReason = 'clan_min_members';
        } else if (clanTotalWorth < cfg.minWorth) {
          ineligibleReason = 'worth_too_low';
        } else if (cfg.maxWorthExclusive !== null && clanTotalWorth >= cfg.maxWorthExclusive) {
          ineligibleReason = 'worth_too_high';
        } else {
          eligible = true;
        }
      }

      let registered = false;
      let myRank: number | null = null;
      let myRoiPct: number | null = null;
      let myExchangeProfit: number | null = null;
      let myStartWorth: number | null = null;
      let myCurrentWorth: number | null = null;
      let rewardClaimed = false;
      let claimableReward: TournamentSummaryDto['claimableReward'] = null;

      if (scope === 'solo' && uid && mySoloEntries.has(tId)) {
        registered = true;
        rewardClaimed = Boolean(mySoloEntries.get(tId)?.claimed);
        const standings = await computeLiveSoloStandings(tId, tier, status, uid);
        const me = standings.find((s) => s.isMe);
        if (me) {
          myRank = me.rank;
          myRoiPct = me.roiPct;
          myExchangeProfit = me.exchangeProfit;
          myStartWorth = me.startWorth;
          myCurrentWorth = me.currentWorth;
          if (status === 'finished' && !rewardClaimed && me.reward) {
            claimableReward = me.reward;
          }
        }
      } else if (scope === 'clan' && clanTag && filledCount > 0) {
        const standings = await computeLiveClanStandings(tId, tier, status, clanTag);
        const mine = standings.find((s) => s.isMe);
        if (mine) {
          registered = true;
          myRank = mine.rank;
          myRoiPct = mine.roiPct;
          myExchangeProfit = mine.exchangeProfit;
          myStartWorth = mine.startWorth;
          myCurrentWorth = mine.currentWorth;
          rewardClaimed = uid ? myClanClaims.has(tId) : false;
          const endsAtMs = Date.parse(row.ends_at) || 0;
          const joinedBeforeEnd = playerClanJoinedAtMs > 0 && playerClanJoinedAtMs <= endsAtMs;
          if (status === 'finished' && uid && !rewardClaimed && mine.reward && joinedBeforeEnd) {
            claimableReward = mine.reward;
          }
        }
      }

      return {
        id: tId,
        scope,
        tier,
        titleRu: row.title_ru,
        titleEn: row.title_en,
        badgeRu: cfg.badgeRu,
        badgeEn: cfg.badgeEn,
        descRu: cfg.descRu,
        descEn: cfg.descEn,
        minWorth: cfg.minWorth,
        maxWorthExclusive: cfg.maxWorthExclusive,
        maxParticipants: Number(row.max_participants) || cfg.maxParticipants,
        filledCount,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        status,
        rewards: cfg.rewards,
        eligible,
        ineligibleReason,
        registered,
        myRank,
        myRoiPct,
        myExchangeProfit,
        myStartWorth,
        myCurrentWorth,
        rewardClaimed,
        claimableReward,
      };
    };

    const tournaments: TournamentSummaryDto[] = [];
    for (const row of activeRes.rows) tournaments.push(await buildSummary(row));

    const finished: TournamentSummaryDto[] = [];
    for (const row of finishedRes.rows) {
      const dto = await buildSummary(row);
      if (dto.registered || dto.claimableReward || dto.filledCount > 0) {
        finished.push(dto);
      }
    }

    const claimableCount = finished.filter((t) => Boolean(t.claimableReward)).length;
    const tStats = uid
      ? await loadPlayerTournamentStats(uid)
      : { tournamentWins: 0, tournamentPodiums: 0 };

    return sendJson({
      ok: true,
      serverNow: new Date(nowMs).toISOString(),
      playerNetWorth,
      playerScoreVerified,
      playerSoloTier,
      clanTag,
      clanName,
      clanTotalWorth,
      clanTier,
      clanRole,
      canRegisterClan,
      tournaments,
      finished,
      claimableCount,
      playerTournamentWins: tStats.tournamentWins,
      playerTournamentPodiums: tStats.tournamentPodiums,
    });
  }

  if (path === '/api/tournaments/standings' && req.method === 'GET') {
    const rawId = Number(url.searchParams.get('tournamentId'));
    if (!Number.isSafeInteger(rawId) || rawId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }
    await ensureActiveTournamentsAndFinalize(Date.now(), false, ctx.botToken);
    const uid = authUserId(req);
    let viewerClanTag = '';
    if (uid) {
      const mRes = await db.query<{ syndicate_tag: string | null }>(
        `select syndicate_tag from players where user_id = $1`,
        [uid]
      );
      viewerClanTag = String(mRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
    }
    const tRes = await db.query<{ id: number; scope: string; tier: string; status: string }>(
      `select id, scope, tier, status from tournaments where id = $1`,
      [rawId]
    );
    const t = tRes.rows[0];
    if (!t) return sendJson({ ok: false, error: 'tournament_not_found' }, 404);

    const scope = asScope(t.scope);
    const tier = asTier(t.tier);
    const status = asStatus(t.status);
    const rows =
      scope === 'solo'
        ? await computeLiveSoloStandings(t.id, tier, status, uid)
        : await computeLiveClanStandings(t.id, tier, status, viewerClanTag);

    return sendJson({ ok: true, tournamentId: t.id, scope, tier, status, rows });
  }

  if (path === '/api/tournaments/clan-active' && req.method === 'GET') {
    const nowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(nowMs, false, ctx.botToken);
    const uid = authUserId(req);
    if (!uid) {
      return sendJson({
        ok: true,
        inClan: false,
        clanTag: '',
        registered: false,
        tournament: null,
        members: [],
      });
    }

    const pRes = await db.query<{ syndicate_tag: string | null }>(
      `select syndicate_tag from players where user_id = $1`,
      [uid]
    );
    const clanTag = String(pRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
    if (!clanTag) {
      return sendJson({
        ok: true,
        inClan: false,
        clanTag: '',
        registered: false,
        tournament: null,
        members: [],
      });
    }

    const activeEntryRes = await db.query<{
      tournament_id: number;
      start_total_worth: number;
      member_baselines: unknown;
      tier: string;
      title_ru: string;
      title_en: string;
      starts_at: string;
      ends_at: string;
      status: string;
    }>(
      `select e.tournament_id, e.start_total_worth, e.member_baselines,
              t.tier, t.title_ru, t.title_en, t.starts_at, t.ends_at, t.status
       from tournament_clan_entries e
       join tournaments t on t.id = e.tournament_id
       where e.clan_tag = $1 and t.scope = 'clan' and t.status in ('open', 'active')
       order by t.ends_at asc
       limit 1`,
      [clanTag]
    );
    const entry = activeEntryRes.rows[0];
    if (!entry) {
      return sendJson({
        ok: true,
        inClan: true,
        clanTag,
        registered: false,
        tournament: null,
        members: [],
      });
    }

    const tId = Number(entry.tournament_id);
    const tier = asTier(entry.tier);
    const status = asStatus(entry.status);
    const cfg = getTournamentTierConfig('clan', tier);
    const baselines = parseMemberBaselines(entry.member_baselines);

    const [standings, clanMetaRes, membersRes] = await Promise.all([
      computeLiveClanStandings(tId, tier, status, clanTag),
      db.query<{ founder_user_id: string; member_roles: unknown }>(
        `select founder_user_id, member_roles from clans where tag = $1`,
        [clanTag]
      ),
      db.query<{
        user_id: string;
        display_name: string | null;
        avatar: string | null;
        updated_at: string | null;
        state: Record<string, unknown> | null;
      }>(
        `select p.user_id, p.display_name, p.avatar, p.updated_at, s.state
         from players p
         left join saves s on s.user_id = p.user_id
         where p.syndicate_tag = $1 and p.is_banned = false`,
        [clanTag]
      ),
    ]);

    const mine = standings.find((s) => s.isMe);
    const founderId = String(clanMetaRes.rows[0]?.founder_user_id || '');
    const memberRoles = clanMetaRes.rows[0]?.member_roles;
    const onlineCutoffMs = nowMs - 5 * 60_000;

    const rawMembers = membersRes.rows.map((m) => {
      const uidStr = String(m.user_id);
      const inBaseline = Object.prototype.hasOwnProperty.call(baselines, uidStr);
      const exchangeProfit = inBaseline
        ? round2(extractExchangeProfit(m.state) - (baselines[uidStr] ?? 0))
        : 0;
      const updatedMs = m.updated_at ? Date.parse(m.updated_at) || 0 : 0;
      return {
        userId: uidStr,
        nick: String(m.display_name || 'CryptoBum'),
        avatar: String(m.avatar || '👤'),
        role: getMemberRoleFromClan(founderId, memberRoles, uidStr),
        isMe: uidStr === String(uid),
        isOnline: updatedMs >= onlineCutoffMs,
        inBaseline,
        exchangeProfit,
      };
    });

    const positiveSum = rawMembers.reduce(
      (sum, m) => sum + (m.exchangeProfit > 0 ? m.exchangeProfit : 0),
      0
    );

    const members: ClanTournamentMemberContributionDto[] = rawMembers
      .map((m) => ({
        ...m,
        sharePct:
          positiveSum > 0 && m.exchangeProfit > 0
            ? round2((m.exchangeProfit / positiveSum) * 100)
            : 0,
      }))
      .sort(
        (a, b) =>
          b.exchangeProfit - a.exchangeProfit ||
          Number(b.inBaseline) - Number(a.inBaseline) ||
          a.nick.localeCompare(b.nick)
      );

    return sendJson({
      ok: true,
      inClan: true,
      clanTag,
      registered: true,
      tournament: {
        id: tId,
        tier,
        titleRu: entry.title_ru,
        titleEn: entry.title_en,
        badgeRu: cfg.badgeRu,
        badgeEn: cfg.badgeEn,
        minWorth: cfg.minWorth,
        maxWorthExclusive: cfg.maxWorthExclusive,
        startsAt: entry.starts_at,
        endsAt: entry.ends_at,
        filledCount: standings.length,
        rank: mine?.rank ?? null,
        startWorth: mine?.startWorth ?? safeWorth(entry.start_total_worth),
        exchangeProfit: mine?.exchangeProfit ?? 0,
        roiPct: mine?.roiPct ?? 0,
        rewards: cfg.rewards,
      },
      members,
    });
  }

  if (path === '/api/tournaments/register' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

    const body = await readJson(req, 4096);
    const tournamentId = Number(body?.tournamentId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }

    const regNowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(regNowMs, false, ctx.botToken);

    const result = await withTransaction(async (tx) => {
      const pRes = await tx.query<{
        net_worth: number;
        score_verified: boolean;
        cheat_strikes: number;
        is_banned: boolean;
        syndicate_tag: string | null;
      }>(
        `select net_worth, score_verified, coalesce(cheat_strikes, 0) as cheat_strikes, is_banned, syndicate_tag
         from players where user_id = $1`,
        [uid]
      );
      const p = pRes.rows[0];
      if (!p) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (p.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };
      if (!p.score_verified && Number(p.cheat_strikes || 0) > 0) {
        return { ok: false as const, status: 403, error: 'score_unverified' };
      }

      const tRes = await tx.query<{
        id: number;
        scope: string;
        tier: string;
        status: string;
        ends_at: string;
      }>(
        `select id, scope, tier, status, ends_at
         from tournaments
         where id = $1
         for update`,
        [tournamentId]
      );
      const t = tRes.rows[0];
      if (!t) return { ok: false as const, status: 404, error: 'tournament_not_found' };
      if (t.status === 'finished' || (Date.parse(t.ends_at) || 0) <= Date.now()) {
        return { ok: false as const, status: 400, error: 'tournament_ended' };
      }

      const scope = asScope(t.scope);
      const tier = asTier(t.tier);
      const cfg = getTournamentTierConfig(scope, tier);

      if (scope === 'solo') {
        const playerWorth = safeWorth(p.net_worth);
        if (playerWorth < cfg.minWorth) {
          return { ok: false as const, status: 403, error: 'worth_too_low' };
        }
        if (cfg.maxWorthExclusive !== null && playerWorth >= cfg.maxWorthExclusive) {
          return { ok: false as const, status: 403, error: 'worth_too_high' };
        }

        const dup = await tx.query<{ user_id: string }>(
          `select user_id from tournament_entries where tournament_id = $1 and user_id = $2`,
          [tournamentId, uid]
        );
        if (dup.rows[0]) return { ok: false as const, status: 409, error: 'already_registered' };

        const saveRes = await tx.query<{ state: Record<string, unknown> | null; coins: unknown }>(
          `select state, coins from saves where user_id = $1`,
          [uid]
        );
        const startExchangeProfit = round2(
          extractExchangeProfit(saveRes.rows[0]?.state) +
            computePositiveUnrealizedExchangePnl(saveRes.rows[0]?.state, saveRes.rows[0]?.coins, regNowMs)
        );

        await tx.query(
          `insert into tournament_entries
             (tournament_id, user_id, start_net_worth, current_net_worth, start_exchange_profit, current_exchange_profit, roi_pct)
           values ($1, $2, $3, $3, $4, 0, 0)`,
          [tournamentId, uid, playerWorth, startExchangeProfit]
        );
        return { ok: true as const, scope, tier, startWorth: playerWorth };
      }

      // Clan registration — snapshot member roster exchange-profit baselines
      const clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
      if (!clanTag) return { ok: false as const, status: 403, error: 'no_clan' };

      const cRes = await tx.query<{ founder_user_id: string; member_roles: unknown }>(
        `select founder_user_id, member_roles from clans where tag = $1`,
        [clanTag]
      );
      const clan = cRes.rows[0];
      if (!clan) return { ok: false as const, status: 404, error: 'clan_not_found' };
      const role = getMemberRoleFromClan(String(clan.founder_user_id || ''), clan.member_roles, String(uid));
      if (!canRegisterClanRole(role)) {
        return { ok: false as const, status: 403, error: 'clan_role_required' };
      }

      const dup = await tx.query<{ clan_tag: string }>(
        `select clan_tag from tournament_clan_entries where tournament_id = $1 and clan_tag = $2`,
        [tournamentId, clanTag]
      );
      if (dup.rows[0]) return { ok: false as const, status: 409, error: 'already_registered' };

      const memRes = await tx.query<{
        user_id: string;
        net_worth: number;
        state: Record<string, unknown> | null;
        coins: unknown;
      }>(
        `select p.user_id, greatest(0, p.net_worth) as net_worth, s.state, s.coins
         from players p
         left join saves s on s.user_id = p.user_id
         where p.syndicate_tag = $1 and p.is_banned = false and (p.score_verified = true or coalesce(p.cheat_strikes, 0) = 0)`,
        [clanTag]
      );

      if (memRes.rows.length < MIN_CLAN_TOURNAMENT_MEMBERS) {
        return { ok: false as const, status: 403, error: 'clan_min_members' };
      }

      let totalWorth = 0;
      const memberBaselines: Record<string, number> = {};
      for (const m of memRes.rows) {
        totalWorth += safeWorth(m.net_worth);
        memberBaselines[String(m.user_id)] = round2(
          extractExchangeProfit(m.state) + computePositiveUnrealizedExchangePnl(m.state, m.coins, regNowMs)
        );
      }
      totalWorth = safeWorth(totalWorth);
      const memberCount = memRes.rows.length;

      if (totalWorth < cfg.minWorth) {
        return { ok: false as const, status: 403, error: 'worth_too_low' };
      }
      if (cfg.maxWorthExclusive !== null && totalWorth >= cfg.maxWorthExclusive) {
        return { ok: false as const, status: 403, error: 'worth_too_high' };
      }

      await tx.query(
        `insert into tournament_clan_entries
           (tournament_id, clan_tag, registered_by_user, start_total_worth, start_member_count, current_total_worth, member_baselines, current_exchange_profit, roi_pct)
         values ($1, $2, $3, $4, $5, $4, $6::jsonb, 0, 0)`,
        [tournamentId, clanTag, uid, totalWorth, memberCount, JSON.stringify(memberBaselines)]
      );
      return { ok: true as const, scope, tier, startWorth: totalWorth, clanTag };
    });

    if (!result.ok) {
      return sendJson({ ok: false, error: result.error }, result.status);
    }
    return sendJson(result);
  }

  if (path === '/api/tournaments/claim' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

    const body = await readJson(req, 4096);
    const tournamentId = Number(body?.tournamentId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }

    const nowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(nowMs, true, ctx.botToken);

    const out = await withTransaction(async (tx) => {
      const pRes = await tx.query<{
        is_banned: boolean;
        stars_balance: number;
        syndicate_tag: string | null;
        clan_joined_at: string | null;
      }>(
        `select is_banned, stars_balance, syndicate_tag, clan_joined_at
         from players where user_id = $1 for update`,
        [uid]
      );
      const p = pRes.rows[0];
      if (!p) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (p.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };

      const tRes = await tx.query<{ id: number; scope: string; tier: string; status: string; ends_at: string }>(
        `select id, scope, tier, status, ends_at from tournaments where id = $1 for update`,
        [tournamentId]
      );
      const t = tRes.rows[0];
      if (!t) return { ok: false as const, status: 404, error: 'tournament_not_found' };
      if (t.status !== 'finished') {
        return { ok: false as const, status: 400, error: 'tournament_not_finished' };
      }

      const scope = asScope(t.scope);
      const tier = asTier(t.tier);
      let rank: number | null = null;
      let reward: TournamentRewardTierDef | null = null;
      let creditClanTreasury = false;
      let clanTag = '';

      if (scope === 'solo') {
        const eRes = await tx.query<{
          final_rank: number | null;
          current_exchange_profit: number;
          reward_claimed_at: string | null;
        }>(
          `select final_rank, current_exchange_profit, reward_claimed_at
           from tournament_entries
           where tournament_id = $1 and user_id = $2
           for update`,
          [tournamentId, uid]
        );
        const e = eRes.rows[0];
        if (!e) return { ok: false as const, status: 404, error: 'entry_not_found' };
        if (e.reward_claimed_at) return { ok: false as const, status: 409, error: 'already_claimed' };
        if (round2(e.current_exchange_profit) <= 0) {
          return { ok: false as const, status: 400, error: 'no_exchange_profit' };
        }
        rank = e.final_rank ? Math.max(1, Math.floor(Number(e.final_rank))) : null;
        reward = getTournamentRewardForRank('solo', tier, rank);
        if (!reward) return { ok: false as const, status: 400, error: 'no_reward_for_rank' };
        await tx.query(
          `update tournament_entries set reward_claimed_at = now() where tournament_id = $1 and user_id = $2`,
          [tournamentId, uid]
        );
      } else {
        clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return { ok: false as const, status: 403, error: 'no_clan' };
        const joinedAtMs = p.clan_joined_at ? Date.parse(p.clan_joined_at) || 0 : 0;
        const endsAtMs = Date.parse(t.ends_at) || 0;
        if (!joinedAtMs || joinedAtMs > endsAtMs) {
          return { ok: false as const, status: 403, error: 'joined_after_end' };
        }
        const eRes = await tx.query<{
          final_rank: number | null;
          current_exchange_profit: number;
          treasury_paid_at: string | null;
        }>(
          `select final_rank, current_exchange_profit, treasury_paid_at
           from tournament_clan_entries
           where tournament_id = $1 and clan_tag = $2
           for update`,
          [tournamentId, clanTag]
        );
        const e = eRes.rows[0];
        if (!e) return { ok: false as const, status: 404, error: 'entry_not_found' };
        if (round2(e.current_exchange_profit) <= 0) {
          return { ok: false as const, status: 400, error: 'no_exchange_profit' };
        }
        rank = e.final_rank ? Math.max(1, Math.floor(Number(e.final_rank))) : null;
        reward = getTournamentRewardForRank('clan', tier, rank);
        if (!reward) return { ok: false as const, status: 400, error: 'no_reward_for_rank' };

        const insRes = await tx.query<{ user_id: string }>(
          `insert into tournament_clan_reward_claims (tournament_id, clan_tag, user_id)
           values ($1, $2, $3)
           on conflict (tournament_id, user_id) do nothing
           returning user_id`,
          [tournamentId, clanTag, uid]
        );
        if (!insRes.rows[0]) {
          return { ok: false as const, status: 409, error: 'already_claimed' };
        }
        if (!e.treasury_paid_at && ((reward.clanTreasuryUsd || 0) > 0 || (reward.clanXp || 0) > 0)) {
          creditClanTreasury = true;
          await tx.query(
            `update tournament_clan_entries set treasury_paid_at = now() where tournament_id = $1 and clan_tag = $2`,
            [tournamentId, clanTag]
          );
          await tx.query(
            `update clans
             set treasury_usd = coalesce(treasury_usd, 0) + $2,
                 clan_xp = coalesce(clan_xp, 0) + $3
             where tag = $1`,
            [clanTag, reward.clanTreasuryUsd || 0, reward.clanXp || 0]
          );
        }
      }

      const credited = await creditTournamentRewardToPlayer(tx, uid, reward, nowMs);
      if (!credited) {
        return { ok: false as const, status: 403, error: 'account_banned' };
      }

      return {
        ok: true as const,
        tournamentId,
        rank,
        reward,
        creditClanTreasury,
        balance: credited.balance,
        starsBalance: credited.starsBalance,
        seasonBonusPoints: credited.seasonBonusPoints,
        boostVault: credited.boostVault,
        adminRevision: credited.adminRevision,
        saveSeq: credited.saveSeq,
      };
    });

    if (!out.ok) {
      return sendJson({ ok: false, error: out.error }, out.status);
    }
    return sendJson(out);
  }

  return null;
}
