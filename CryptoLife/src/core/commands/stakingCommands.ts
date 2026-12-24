import type { CoinId, GameState, StakingHistoryEntry, StakingPosition } from '../../types/game';
import {
  formatCoinQty,
  getActionFocusCost,
  getTodayDateKey,
  getUpdatedAvgEntry,
  getYesterdayDateKey,
  hasClan,
} from '../../utils/gameEngine';
import {
  getEffectiveStakingAprPct,
  getStakingAccrual,
  getStakingMaxSlots,
  getStakingMaxTotalUsd,
  getTotalStakedUsdForState,
  STAKING_LIMITS,
  STAKING_TERM_MAP,
  VALID_STAKING_TERM_IDS,
} from '../staking';
import { isFeatureUnlocked } from '../unlocks';
import {
  type CommandContext,
  type CommandResult,
  type GameCommand,
  clampFocus,
  fail,
  notEnoughFocusMsg,
} from './types';

function formatNowTime(nowMs: number): string {
  const d = new Date(nowMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function appendStakingHistory(
  prev: StakingHistoryEntry[] | undefined,
  entry: StakingHistoryEntry
): StakingHistoryEntry[] {
  const base = Array.isArray(prev) ? prev : [];
  return [entry, ...base].slice(0, STAKING_LIMITS.maxHistoryEntries);
}

function updateStakingStreak(
  state: GameState,
  nowMs: number
): { stakingStreak: number; lastStakingClaimDate: string } {
  const ref = new Date(nowMs);
  const todayKey = getTodayDateKey(ref);
  const yesterdayKey = getYesterdayDateKey(ref);
  const prevDate = state.lastStakingClaimDate ?? null;
  const prevStreak = Math.max(0, Math.floor(Number(state.stakingStreak) || 0));
  if (prevDate === todayKey) {
    return { stakingStreak: Math.max(1, prevStreak), lastStakingClaimDate: todayKey };
  }
  if (prevDate === yesterdayKey) {
    return {
      stakingStreak: Math.min(STAKING_LIMITS.maxStreakBonusDays, prevStreak + 1),
      lastStakingClaimDate: todayKey,
    };
  }
  return { stakingStreak: 1, lastStakingClaimDate: todayKey };
}

export function handleStakingCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext
): CommandResult | null {
  switch (cmd.type) {
    case 'openStake': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (!isFeatureUnlocked('staking', state, ctx.coins)) {
        return fail(state, 'locked', {
          ru: 'Стейкинг откроется на 5-м этапе (после Кланов: улучши жильё или сделай 6 сделок)',
          en: 'Staking unlocks at Stage 5 (after Clans: upgrade housing or reach 6 trades)',
        });
      }
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin || coin.price <= 0) {
        return fail(state, 'invalid', { ru: 'Монета не найдена', en: 'Coin not found' });
      }
      if (!VALID_STAKING_TERM_IDS.has(cmd.termId)) {
        return fail(state, 'invalid', { ru: 'Неверный пул стейкинга', en: 'Invalid staking pool' });
      }
      const term = STAKING_TERM_MAP.get(cmd.termId);
      if (!term) return fail(state, 'invalid');

      const positions = Array.isArray(state.stakingPositions) ? state.stakingPositions : [];
      const maxSlots = getStakingMaxSlots(state.housingId);
      if (positions.length >= maxSlots) {
        return fail(state, 'limit', {
          ru: `Все слоты стейкинга заняты (${positions.length}/${maxSlots}) — улучши жильё`,
          en: `All staking slots are full (${positions.length}/${maxSlots}) — upgrade housing`,
        });
      }

      const rawQty = Number(cmd.qty);
      const heldQty = Math.max(0, Number(state.holdings[cmd.coinId] || 0));
      if (!Number.isFinite(rawQty) || rawQty <= 0) {
        return fail(state, 'invalid', { ru: 'Укажи количество монет', en: 'Enter coin amount' });
      }
      const stakeQty = Math.floor(Math.min(rawQty, heldQty) * 1e6) / 1e6;
      if (!(stakeQty > 0)) {
        return fail(state, 'noMoney', {
          ru: `Недостаточно ${coin.name} на балансе`,
          en: `Not enough ${coin.name} balance`,
        });
      }
      const stakeUsd = stakeQty * coin.price;
      if (stakeUsd < STAKING_LIMITS.minStakeUsd) {
        return fail(state, 'invalid', {
          ru: `Минимальный стейкинг — эквивалент $${STAKING_LIMITS.minStakeUsd}`,
          en: `Minimum stake is $${STAKING_LIMITS.minStakeUsd} equivalent`,
        });
      }

      const maxTotalUsd = getStakingMaxTotalUsd(state.housingId);
      const currentTotalUsd = getTotalStakedUsdForState(state, ctx.coins, nowMs);
      if (currentTotalUsd + stakeUsd > maxTotalUsd + 0.01) {
        return fail(state, 'limit', {
          ru: `Лимит стейкинга для жилья: $${maxTotalUsd.toLocaleString('en-US')}`,
          en: `Housing staking cap: $${maxTotalUsd.toLocaleString('en-US')}`,
        });
      }

      const focusCost = getActionFocusCost(state, STAKING_LIMITS.openFocusCost);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const aprInfo = getEffectiveStakingAprPct(coin.id, cmd.termId, {
        nowMs,
        stakingStreak: state.stakingStreak,
        hasClan: hasClan(state),
        clanUpgrades: state.clanUpgrades,
      });

      const newPos: StakingPosition = {
        id: `stk_${nowMs}_${positions.length}_${coin.id}`,
        coinId: coin.id,
        termId: cmd.termId,
        principalQty: stakeQty,
        entryPrice: Number(coin.price.toFixed(8)),
        aprPct: aprInfo.aprPct,
        startedAtMs: nowMs,
        unlockAtMs: nowMs + term.lockMs,
        lastClaimAtMs: nowMs,
        totalRewardClaimedQty: 0,
      };

      const nextHoldings = {
        ...state.holdings,
        [coin.id]: Math.max(0, Number((heldQty - stakeQty).toFixed(6))),
      };

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `В стейкинге: ${formatCoinQty(stakeQty, coin.id)} ${coin.name} · ${aprInfo.dailyPct}%/день`,
          en: `Staked ${formatCoinQty(stakeQty, coin.id)} ${coin.name} · ${aprInfo.dailyPct}%/day`,
        },
        state: {
          ...state,
          focus: clampFocus(state, state.focus - focusCost),
          holdings: nextHoldings,
          stakingPositions: [newPos, ...positions],
        },
      };
    }

    case 'claimStakeReward': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const positions = Array.isArray(state.stakingPositions) ? state.stakingPositions : [];
      const idx = positions.findIndex((p) => p.id === cmd.positionId);
      if (idx < 0) return fail(state, 'invalid', { ru: 'Позиция не найдена', en: 'Stake not found' });

      const pos = positions[idx];
      if (typeof pos.unbondingEndsAtMs === 'number' && pos.unbondingEndsAtMs > 0) {
        return fail(state, 'locked', {
          ru: 'Монета на разморозке — проценты уже не начисляются',
          en: 'Position is unbonding — rewards are paused',
        });
      }
      const coin = ctx.coins.find((c) => c.id === pos.coinId);
      const price = coin?.price ?? pos.entryPrice;
      const acc = getStakingAccrual(pos, price, nowMs);
      if (!(acc.accruedQty > 0) || acc.accruedUsd < 0.01) {
        return fail(state, 'invalid', {
          ru: 'Пока слишком мало начислений для сбора',
          en: 'Reward is still too small to claim',
        });
      }

      const prevHeld = Math.max(0, Number(state.holdings[pos.coinId] || 0));
      const rewardToCredit = Number(acc.accruedQty.toFixed(6));
      if (!(rewardToCredit > 0)) {
        return fail(state, 'invalid', {
          ru: 'Пока слишком мало начислений для сбора',
          en: 'Reward is still too small to claim',
        });
      }
      const nextAvg = getUpdatedAvgEntry(prevHeld, state.avgEntryPrices[pos.coinId], rewardToCredit, price);
      const nextPositions = positions.map((p, i) =>
        i === idx
          ? {
              ...p,
              lastClaimAtMs: nowMs,
              totalRewardClaimedQty: Number((p.totalRewardClaimedQty + rewardToCredit).toFixed(8)),
            }
          : p
      );
      const streakUpdate = updateStakingStreak(state, nowMs);
      const historyEntry: StakingHistoryEntry = {
        id: `sth_${nowMs}_${idx}`,
        kind: 'claim',
        coinId: pos.coinId,
        termId: pos.termId,
        principalQty: pos.principalQty,
        rewardQty: rewardToCredit,
        penaltyQty: 0,
        rewardUsd: acc.accruedUsd,
        penaltyUsd: 0,
        day: state.day,
        time: formatNowTime(nowMs),
      };

      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Собрано +${formatCoinQty(rewardToCredit, pos.coinId)} ${coin?.name ?? pos.coinId} (+$${acc.accruedUsd.toFixed(2)})`,
          en: `Claimed +${formatCoinQty(rewardToCredit, pos.coinId)} ${coin?.name ?? pos.coinId} (+$${acc.accruedUsd.toFixed(2)})`,
        },
        state: {
          ...state,
          holdings: {
            ...state.holdings,
            [pos.coinId]: Number((prevHeld + rewardToCredit).toFixed(6)),
          },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [pos.coinId]: nextAvg,
          },
          stakingPositions: nextPositions,
          stakingHistory: appendStakingHistory(state.stakingHistory, historyEntry),
          ...streakUpdate,
        },
      };
    }

    case 'compoundStake': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const positions = Array.isArray(state.stakingPositions) ? state.stakingPositions : [];
      const idx = positions.findIndex((p) => p.id === cmd.positionId);
      if (idx < 0) return fail(state, 'invalid', { ru: 'Позиция не найдена', en: 'Stake not found' });

      const pos = positions[idx];
      if (typeof pos.unbondingEndsAtMs === 'number' && pos.unbondingEndsAtMs > 0) {
        return fail(state, 'locked', {
          ru: 'Монета на разморозке — реинвест недоступен',
          en: 'Position is unbonding — compound unavailable',
        });
      }
      const coin = ctx.coins.find((c) => c.id === pos.coinId);
      const price = coin?.price ?? pos.entryPrice;
      const acc = getStakingAccrual(pos, price, nowMs);
      const rewardQty = Number(acc.accruedQty.toFixed(6));
      if (!(rewardQty > 0) || acc.accruedUsd < 0.01) {
        return fail(state, 'invalid', {
          ru: 'Пока слишком мало начислений для реинвеста',
          en: 'Reward is still too small to compound',
        });
      }

      const maxTotalUsd = getStakingMaxTotalUsd(state.housingId);
      const currentPrincipalUsd = positions.reduce((sum, p) => {
        const pCoin = ctx.coins.find((c) => c.id === p.coinId);
        const pPrice = pCoin?.price ?? p.entryPrice;
        return sum + Math.max(0, Number(p.principalQty) || 0) * Math.max(0, pPrice);
      }, 0);
      if (currentPrincipalUsd + acc.accruedUsd > maxTotalUsd + 0.01) {
        return fail(state, 'limit', {
          ru: `Лимит стейкинга для жилья ($${maxTotalUsd.toLocaleString('en-US')}) достигнут — забери награду или улучши жильё`,
          en: `Housing staking cap ($${maxTotalUsd.toLocaleString('en-US')}) reached — claim rewards or upgrade housing`,
        });
      }

      const streakUpdate = updateStakingStreak(state, nowMs);
      const refreshedApr = getEffectiveStakingAprPct(pos.coinId, pos.termId, {
        nowMs,
        stakingStreak: streakUpdate.stakingStreak,
        hasClan: hasClan(state),
        clanUpgrades: state.clanUpgrades,
      });

      const nextPrincipal = Number((pos.principalQty + rewardQty).toFixed(6));
      const nextPositions = positions.map((p, i) =>
        i === idx
          ? {
              ...p,
              principalQty: nextPrincipal,
              aprPct: refreshedApr.aprPct,
              lastClaimAtMs: nowMs,
              totalRewardClaimedQty: Number((p.totalRewardClaimedQty + rewardQty).toFixed(8)),
            }
          : p
      );

      const historyEntry: StakingHistoryEntry = {
        id: `sth_${nowMs}_${idx}_c`,
        kind: 'compound',
        coinId: pos.coinId,
        termId: pos.termId,
        principalQty: nextPrincipal,
        rewardQty,
        penaltyQty: 0,
        rewardUsd: acc.accruedUsd,
        penaltyUsd: 0,
        day: state.day,
        time: formatNowTime(nowMs),
      };

      return {
        ok: true,
        sfx: 'upgrade',
        msg: {
          ru: `Реинвест +${formatCoinQty(rewardQty, pos.coinId)} ${coin?.name ?? pos.coinId} · ${refreshedApr.dailyPct}%/день`,
          en: `Compounded +${formatCoinQty(rewardQty, pos.coinId)} ${coin?.name ?? pos.coinId} · ${refreshedApr.dailyPct}%/day`,
        },
        state: {
          ...state,
          stakingPositions: nextPositions,
          stakingHistory: appendStakingHistory(state.stakingHistory, historyEntry),
          ...streakUpdate,
        },
      };
    }

    case 'unstakePosition': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const positions = Array.isArray(state.stakingPositions) ? state.stakingPositions : [];
      const idx = positions.findIndex((p) => p.id === cmd.positionId);
      if (idx < 0) return fail(state, 'invalid', { ru: 'Позиция не найдена', en: 'Stake not found' });

      const pos = positions[idx];
      const term = STAKING_TERM_MAP.get(pos.termId);
      if (!term) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === pos.coinId);
      const price = coin?.price ?? pos.entryPrice;
      const acc = getStakingAccrual(pos, price, nowMs);
      const label = coin?.name ?? pos.coinId;

      // Case 1: Position is ALREADY in unbonding cooldown
      if (acc.isUnbonding) {
        if (!acc.isUnbondingReady && !cmd.confirmEarly) {
          return fail(state, 'locked', {
            ru: 'Монета ещё размораживается — дождись таймера или выведи со штрафом',
            en: 'Still unbonding — wait for timer or confirm instant exit with penalty',
          });
        }
        const penaltyQty = acc.isUnbondingReady ? 0 : Number(acc.earlyPenaltyQty.toFixed(6));
        const returnedPrincipal = Number(Math.max(0, pos.principalQty - penaltyQty).toFixed(6));
        const prevHeld = Math.max(0, Number(state.holdings[pos.coinId] || 0));
        const nextAvg = getUpdatedAvgEntry(
          prevHeld,
          state.avgEntryPrices[pos.coinId],
          returnedPrincipal,
          pos.entryPrice > 0 ? pos.entryPrice : price
        );
        const nextPositions = positions.filter((_, i) => i !== idx);
        const historyEntry: StakingHistoryEntry = {
          id: `sth_${nowMs}_${idx}_${acc.isUnbondingReady ? 'u' : 'eu'}`,
          kind: acc.isUnbondingReady ? 'unstake' : 'early_unstake',
          coinId: pos.coinId,
          termId: pos.termId,
          principalQty: pos.principalQty,
          rewardQty: 0,
          penaltyQty,
          rewardUsd: 0,
          penaltyUsd: acc.isUnbondingReady ? 0 : acc.earlyPenaltyUsd,
          day: state.day,
          time: formatNowTime(nowMs),
        };

        return {
          ok: true,
          sfx: acc.isUnbondingReady ? 'cash' : 'loss',
          msg: acc.isUnbondingReady
            ? {
                ru: `Разморожено и выведено ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label}`,
                en: `Unbonded and withdrawn ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label}`,
              }
            : {
                ru: `Мгновенный вывод ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label} (штраф -${formatCoinQty(penaltyQty, pos.coinId)})`,
                en: `Instant exit ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label} (penalty -${formatCoinQty(penaltyQty, pos.coinId)})`,
              },
          state: {
            ...state,
            holdings: {
              ...state.holdings,
              [pos.coinId]: Number((prevHeld + returnedPrincipal).toFixed(6)),
            },
            avgEntryPrices: {
              ...state.avgEntryPrices,
              [pos.coinId]: nextAvg,
            },
            stakingPositions: nextPositions,
            stakingHistory: appendStakingHistory(state.stakingHistory, historyEntry),
          },
        };
      }

      // Case 2: Locked position — require confirmEarly to bypass lock + unbonding with penalty
      if (acc.isLocked && !cmd.confirmEarly) {
        return fail(state, 'locked', {
          ru: 'Пул ещё заблокирован — подтверди досрочный вывод со штрафом',
          en: 'Pool is still locked — confirm early unstake with penalty',
        });
      }

      // Case 3: Unlocked fixed-term pool starts unbonding cooldown (0% yield, rewards auto-credited now)
      if (!acc.isLocked && term.unbondingMs > 0 && !cmd.confirmEarly) {
        const rewardCredit = Number(acc.accruedQty.toFixed(6));
        const unbondingEndsAtMs = nowMs + term.unbondingMs;
        const prevHeld = Math.max(0, Number(state.holdings[pos.coinId] || 0));
        const nextAvg =
          rewardCredit > 0
            ? getUpdatedAvgEntry(prevHeld, state.avgEntryPrices[pos.coinId], rewardCredit, price)
            : state.avgEntryPrices[pos.coinId];
        const nextPositions = positions.map((p, i) =>
          i === idx
            ? {
                ...p,
                lastClaimAtMs: nowMs,
                unbondingEndsAtMs,
                totalRewardClaimedQty: Number((p.totalRewardClaimedQty + rewardCredit).toFixed(8)),
              }
            : p
        );
        const streakUpdate =
          rewardCredit > 0
            ? updateStakingStreak(state, nowMs)
            : {
                stakingStreak: state.stakingStreak ?? 0,
                lastStakingClaimDate: state.lastStakingClaimDate ?? null,
              };
        const historyEntry: StakingHistoryEntry = {
          id: `sth_${nowMs}_${idx}_ub`,
          kind: 'unbond_start',
          coinId: pos.coinId,
          termId: pos.termId,
          principalQty: pos.principalQty,
          rewardQty: rewardCredit,
          penaltyQty: 0,
          rewardUsd: rewardCredit > 0 ? acc.accruedUsd : 0,
          penaltyUsd: 0,
          day: state.day,
          time: formatNowTime(nowMs),
        };
        return {
          ok: true,
          sfx: 'toggle',
          msg: {
            ru: `Начата разморозка ${label} (${term.unbondingHours}ч)${rewardCredit > 0 ? ` · проценты +$${acc.accruedUsd.toFixed(2)} на баланс` : ''}`,
            en: `Unbonding started for ${label} (${term.unbondingHours}h)${rewardCredit > 0 ? ` · yield +$${acc.accruedUsd.toFixed(2)} claimed` : ''}`,
          },
          state: {
            ...state,
            holdings:
              rewardCredit > 0
                ? {
                    ...state.holdings,
                    [pos.coinId]: Number((prevHeld + rewardCredit).toFixed(6)),
                  }
                : state.holdings,
            avgEntryPrices:
              rewardCredit > 0
                ? {
                    ...state.avgEntryPrices,
                    [pos.coinId]: nextAvg,
                  }
                : state.avgEntryPrices,
            stakingPositions: nextPositions,
            stakingHistory: appendStakingHistory(state.stakingHistory, historyEntry),
            ...streakUpdate,
          },
        };
      }

      // Case 4: Flex pool (0h unbonding) OR confirmed early penalty exit
      const penaltyApplies = acc.isLocked || term.unbondingMs > 0;
      const rewardCredit = penaltyApplies ? 0 : Number(acc.accruedQty.toFixed(6));
      const penaltyQty = penaltyApplies ? Number((pos.principalQty * term.earlyPenaltyRate).toFixed(6)) : 0;
      const returnedPrincipal = Number(Math.max(0, pos.principalQty - penaltyQty).toFixed(6));
      const totalReturned = Number((returnedPrincipal + rewardCredit).toFixed(6));

      const prevHeld = Math.max(0, Number(state.holdings[pos.coinId] || 0));
      const nextAvg = getUpdatedAvgEntry(
        prevHeld,
        state.avgEntryPrices[pos.coinId],
        totalReturned,
        pos.entryPrice > 0 ? pos.entryPrice : price
      );

      const nextPositions = positions.filter((_, i) => i !== idx);
      const streakUpdate =
        !penaltyApplies && rewardCredit > 0
          ? updateStakingStreak(state, nowMs)
          : {
              stakingStreak: state.stakingStreak ?? 0,
              lastStakingClaimDate: state.lastStakingClaimDate ?? null,
            };

      const historyEntry: StakingHistoryEntry = {
        id: `sth_${nowMs}_${idx}_u`,
        kind: penaltyApplies ? 'early_unstake' : 'unstake',
        coinId: pos.coinId,
        termId: pos.termId,
        principalQty: pos.principalQty,
        rewardQty: rewardCredit,
        penaltyQty,
        rewardUsd: penaltyApplies ? 0 : acc.accruedUsd,
        penaltyUsd: penaltyApplies ? Number((penaltyQty * price).toFixed(2)) : 0,
        day: state.day,
        time: formatNowTime(nowMs),
      };

      return {
        ok: true,
        sfx: penaltyApplies ? 'loss' : 'cash',
        msg: penaltyApplies
          ? {
              ru: `Досрочный вывод ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label} (штраф -${formatCoinQty(penaltyQty, pos.coinId)})`,
              en: `Early unstake ${formatCoinQty(returnedPrincipal, pos.coinId)} ${label} (penalty -${formatCoinQty(penaltyQty, pos.coinId)})`,
            }
          : {
              ru: `Выведено ${formatCoinQty(totalReturned, pos.coinId)} ${label}${rewardCredit > 0 ? ` (+$${acc.accruedUsd.toFixed(2)})` : ''}`,
              en: `Unstaked ${formatCoinQty(totalReturned, pos.coinId)} ${label}${rewardCredit > 0 ? ` (+$${acc.accruedUsd.toFixed(2)})` : ''}`,
            },
        state: {
          ...state,
          holdings: {
            ...state.holdings,
            [pos.coinId]: Number((prevHeld + totalReturned).toFixed(6)),
          },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [pos.coinId]: nextAvg,
          },
          stakingPositions: nextPositions,
          stakingHistory: appendStakingHistory(state.stakingHistory, historyEntry),
          ...streakUpdate,
        },
      };
    }

    default:
      return null;
  }
}

export type StakingCoinId = CoinId;
