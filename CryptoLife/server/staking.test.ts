import { describe, expect, test } from 'bun:test';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { applyCommand } from '../src/core/commands';
import { hydrateState } from '../src/core/save';
import {
  getEffectiveStakingAprPct,
  getStakingAccrual,
  getStakingMaxSlots,
  getStakingMaxTotalUsd,
  STAKING_LIMITS,
} from '../src/core/staking';
import {
  createInitialCoins,
  createInitialState,
  getGrossAssets,
} from '../src/utils/gameEngine';

describe('Crypto Staking (Earn) — mechanics, risk, limits & anti-cheat', () => {
  const baseMs = Date.UTC(2026, 11, 15, 10, 0, 0);

  test('openStake deducts coins and focus, enforces min USD, slots & housing cap', () => {
    const coins = createInitialCoins();
    const eth = coins.find((c) => c.id === 'ETH')!;
    const btc = coins.find((c) => c.id === 'BTC')!;
    const doge = coins.find((c) => c.id === 'DOGE')!;

    let state = createInitialState();
    state.focus = 100;
    state.housingId = 'home_box'; // 2 slots, $1,800 cap
    state.holdings.ETH = 1;
    state.holdings.BTC = 0.05;
    state.holdings.DOGE = 100_000;

    // Locked on a brand-new account before Stage 5 (staking unlock)
    const lockedRes = applyCommand(
      state,
      { type: 'openStake', coinId: 'ETH', termId: 'flex', qty: Number((200 / eth.price).toFixed(6)), nowMs: baseMs },
      { coins }
    );
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.error).toBe('locked');

    // Unlock progression
    state.stats = { ...state.stats, tradesCount: 12 };

    // Below $5 minimum rejected
    const tinyQty = Number((1 / eth.price).toFixed(6));
    const tooSmall = applyCommand(
      state,
      { type: 'openStake', coinId: 'ETH', termId: 'flex', qty: tinyQty, nowMs: baseMs },
      { coins }
    );
    expect(tooSmall.ok).toBe(false);

    // Above housing USD cap rejected
    const overCapQty = Number(((getStakingMaxTotalUsd('home_cardboard') + 500) / eth.price).toFixed(6));
    const overCapState = { ...state, holdings: { ...state.holdings, ETH: overCapQty } };
    const overCapRes = applyCommand(
      overCapState,
      { type: 'openStake', coinId: 'ETH', termId: 'flex', qty: overCapQty, nowMs: baseMs },
      { coins }
    );
    expect(overCapRes.ok).toBe(false);

    // Open slot 1 (ETH, ~$200)
    const q1 = Number((200 / eth.price).toFixed(6));
    const r1 = applyCommand(
      state,
      { type: 'openStake', coinId: 'ETH', termId: 'flex', qty: q1, nowMs: baseMs },
      { coins }
    );
    expect(r1.ok).toBe(true);
    expect(r1.state.stakingPositions?.length).toBe(1);
    expect(r1.state.focus).toBe(100 - STAKING_LIMITS.openFocusCost);
    expect(r1.state.holdings.ETH).toBeCloseTo(1 - q1, 5);

    // Open slot 2 (BTC, ~$200)
    const q2 = Number((200 / btc.price).toFixed(6));
    const r2 = applyCommand(
      r1.state,
      { type: 'openStake', coinId: 'BTC', termId: 'lock_24h', qty: q2, nowMs: baseMs + 1000 },
      { coins }
    );
    expect(r2.ok).toBe(true);
    expect(r2.state.stakingPositions?.length).toBe(2);
    expect(getStakingMaxSlots('home_cardboard')).toBe(2);

    // Slot 3 rejected on starter housing
    const q3 = Number((100 / doge.price).toFixed(6));
    const r3 = applyCommand(
      r2.state,
      { type: 'openStake', coinId: 'DOGE', termId: 'lock_72h', qty: q3, nowMs: baseMs + 2000 },
      { coins }
    );
    expect(r3.ok).toBe(false);
  });

  test('accrual caps at harvest buffer (24h flex / 24h lock_24h / 36h lock_72h)', () => {
    const coins = createInitialCoins();
    const doge = coins.find((c) => c.id === 'DOGE')!;

    const flexPos = {
      id: 'stk_flex',
      coinId: 'DOGE' as const,
      termId: 'flex' as const,
      principalQty: 10_000,
      entryPrice: doge.price,
      aprPct: 24,
      startedAtMs: baseMs,
      unlockAtMs: baseMs,
      lastClaimAtMs: baseMs,
      totalRewardClaimedQty: 0,
    };
    const at24h = getStakingAccrual(flexPos, doge.price, baseMs + 24 * 3_600_000);
    const at100h = getStakingAccrual(flexPos, doge.price, baseMs + 100 * 3_600_000);
    expect(at24h.isCapReached).toBe(true);
    expect(at100h.accruedQty).toBeCloseTo(at24h.accruedQty, 8);

    const proPos = {
      ...flexPos,
      id: 'stk_pro',
      termId: 'lock_72h' as const,
      unlockAtMs: baseMs + 72 * 3_600_000,
    };
    const proAt24h = getStakingAccrual(proPos, doge.price, baseMs + 24 * 3_600_000);
    const proAt36h = getStakingAccrual(proPos, doge.price, baseMs + 36 * 3_600_000);
    const proAt96h = getStakingAccrual(proPos, doge.price, baseMs + 96 * 3_600_000);
    expect(proAt36h.accruedQty).toBeGreaterThan(proAt24h.accruedQty);
    expect(proAt96h.accruedQty).toBeCloseTo(proAt36h.accruedQty, 8);
  });

  test('claimStakeReward credits coins, increments daily streak & resets timer', () => {
    const coins = createInitialCoins();
    const pepe = coins.find((c) => c.id === 'PEPE')!;
    let state = createInitialState();
    state.housingId = 'home_studio';
    state.stats = { ...state.stats, tradesCount: 12 };
    state.holdings.PEPE = 0;
    const qty = Math.round(1000 / pepe.price);
    state.holdings.PEPE = qty;

    const opened = applyCommand(
      state,
      { type: 'openStake', coinId: 'PEPE', termId: 'flex', qty, nowMs: baseMs },
      { coins }
    );
    expect(opened.ok).toBe(true);
    const posId = opened.state.stakingPositions![0].id;

    // Claim after 24h (day 1 streak)
    const claim1Ms = baseMs + 24 * 3_600_000;
    const c1 = applyCommand(
      opened.state,
      { type: 'claimStakeReward', positionId: posId, nowMs: claim1Ms },
      { coins }
    );
    expect(c1.ok).toBe(true);
    expect(c1.state.holdings.PEPE).toBeGreaterThan(0);
    expect(c1.state.stakingStreak).toBe(1);
    expect(c1.state.stakingPositions![0].lastClaimAtMs).toBe(claim1Ms);
    expect(c1.state.stakingHistory?.[0].kind).toBe('claim');

    // Claim next day (24h later -> streak 2)
    const claim2Ms = claim1Ms + 24 * 3_600_000;
    const c2 = applyCommand(
      c1.state,
      { type: 'claimStakeReward', positionId: posId, nowMs: claim2Ms },
      { coins }
    );
    expect(c2.ok).toBe(true);
    expect(c2.state.stakingStreak).toBe(2);
    expect(c2.state.holdings.PEPE).toBeGreaterThan(c1.state.holdings.PEPE);
  });

  test('compoundStake adds reward to principal and preserves lock timer', () => {
    const coins = createInitialCoins();
    const doge = coins.find((c) => c.id === 'DOGE')!;
    let state = createInitialState();
    state.housingId = 'home_studio';
    state.stats = { ...state.stats, tradesCount: 12 };
    const qty = Math.round(1000 / doge.price);
    state.holdings.DOGE = qty;

    const opened = applyCommand(
      state,
      { type: 'openStake', coinId: 'DOGE', termId: 'lock_24h', qty, nowMs: baseMs },
      { coins }
    );
    expect(opened.ok).toBe(true);
    const pos = opened.state.stakingPositions![0];
    const laterMs = baseMs + 12 * 3_600_000;

    const compounded = applyCommand(
      opened.state,
      { type: 'compoundStake', positionId: pos.id, nowMs: laterMs },
      { coins }
    );
    expect(compounded.ok).toBe(true);
    const updated = compounded.state.stakingPositions![0];
    expect(updated.principalQty).toBeGreaterThan(pos.principalQty);
    expect(updated.unlockAtMs).toBe(pos.unlockAtMs);
    expect(updated.lastClaimAtMs).toBe(laterMs);
    expect(compounded.state.stakingHistory?.[0].kind).toBe('compound');

    // Housing cap enforced on compoundStake (starter housing cap is $1,800)
    const cappedState = {
      ...compounded.state,
      housingId: 'home_cardboard' as const,
      stakingPositions: [
        {
          ...updated,
          principalQty: Number((1798 / doge.price).toFixed(6)),
          lastClaimAtMs: baseMs,
        },
      ],
    };
    const blockedCompound = applyCommand(
      cappedState,
      { type: 'compoundStake', positionId: pos.id, nowMs: baseMs + 12 * 3_600_000 },
      { coins }
    );
    expect(blockedCompound.ok).toBe(false);
    expect(blockedCompound.error).toBe('limit');

    // Claiming rewards to wallet still succeeds when housing cap is reached
    const allowedClaim = applyCommand(
      cappedState,
      { type: 'claimStakeReward', positionId: pos.id, nowMs: baseMs + 12 * 3_600_000 },
      { coins }
    );
    expect(allowedClaim.ok).toBe(true);
  });

  test('unstakePosition enforces confirmEarly penalty when locked and rewards cleanly after unlock', () => {
    const coins = createInitialCoins();
    const eth = coins.find((c) => c.id === 'ETH')!;
    let state = createInitialState();
    state.housingId = 'home_studio';
    state.stats = { ...state.stats, tradesCount: 12 };
    const qty = Number((1000 / eth.price).toFixed(6));
    state.holdings.ETH = qty;

    const opened = applyCommand(
      state,
      { type: 'openStake', coinId: 'ETH', termId: 'lock_24h', qty, nowMs: baseMs },
      { coins }
    );
    const posId = opened.state.stakingPositions![0].id;

    // Early unstake without confirmEarly blocked
    const blocked = applyCommand(
      opened.state,
      { type: 'unstakePosition', positionId: posId, nowMs: baseMs + 4 * 3_600_000 },
      { coins }
    );
    expect(blocked.ok).toBe(false);

    // Early unstake WITH confirmEarly burns reward & takes 2% penalty
    const early = applyCommand(
      opened.state,
      { type: 'unstakePosition', positionId: posId, confirmEarly: true, nowMs: baseMs + 4 * 3_600_000 },
      { coins }
    );
    expect(early.ok).toBe(true);
    expect(early.state.stakingPositions?.length).toBe(0);
    expect(early.state.holdings.ETH).toBeCloseTo(qty * 0.98, 4);
    expect(early.state.stakingHistory?.[0].kind).toBe('early_unstake');
    expect(early.state.stakingHistory?.[0].penaltyQty).toBeGreaterThan(0);

    // Unlocked fixed-term pool starts 1h unbonding cooldown (0% yield, accrued rewards auto-credited)
    const unbondStartMs = baseMs + 25 * 3_600_000;
    const unbondStarted = applyCommand(
      opened.state,
      { type: 'unstakePosition', positionId: posId, nowMs: unbondStartMs },
      { coins }
    );
    expect(unbondStarted.ok).toBe(true);
    expect(unbondStarted.state.stakingPositions?.length).toBe(1);
    const unbondingPos = unbondStarted.state.stakingPositions![0];
    expect(unbondingPos.unbondingEndsAtMs).toBe(unbondStartMs + 3_600_000);
    expect(unbondStarted.state.holdings.ETH).toBeGreaterThan(0); // accrued reward credited on unbond start
    expect(unbondStarted.state.stakingHistory?.[0].kind).toBe('unbond_start');

    // Accrual is 0 during unbonding and claim/compound/premature-unstake are blocked
    const midUnbondMs = unbondStartMs + 30 * 60_000;
    expect(getStakingAccrual(unbondingPos, eth.price, midUnbondMs).accruedQty).toBe(0);
    expect(getStakingAccrual(unbondingPos, eth.price, midUnbondMs).estDailyQty).toBe(0);
    expect(
      applyCommand(unbondStarted.state, { type: 'claimStakeReward', positionId: posId, nowMs: midUnbondMs }, { coins }).ok
    ).toBe(false);
    expect(
      applyCommand(unbondStarted.state, { type: 'compoundStake', positionId: posId, nowMs: midUnbondMs }, { coins }).ok
    ).toBe(false);
    expect(
      applyCommand(unbondStarted.state, { type: 'unstakePosition', positionId: posId, nowMs: midUnbondMs }, { coins }).ok
    ).toBe(false);

    // Anti-cheat blocks clearing or shortening an active unbonding cooldown
    const tamperedUnbond = sanitizeAndVerifySync({
      existingState: { ...unbondStarted.state, lastSyncMs: unbondStartMs } as unknown as Record<string, unknown>,
      incomingState: {
        ...unbondStarted.state,
        stakingPositions: [{ ...unbondingPos, unbondingEndsAtMs: undefined }],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: unbondStartMs,
      isInClan: false,
      nowMs: midUnbondMs,
    });
    expect(tamperedUnbond.ok).toBe(false);
    const restoredUnbond = (tamperedUnbond.verifiedState.stakingPositions as Array<typeof unbondingPos>)?.[0];
    expect(restoredUnbond?.unbondingEndsAtMs).toBe(unbondingPos.unbondingEndsAtMs);

    // Confirming instant exit during unbonding applies the 2% penalty immediately
    const instantExit = applyCommand(
      unbondStarted.state,
      { type: 'unstakePosition', positionId: posId, confirmEarly: true, nowMs: midUnbondMs },
      { coins }
    );
    expect(instantExit.ok).toBe(true);
    expect(instantExit.state.stakingPositions?.length).toBe(0);
    expect(instantExit.state.stakingHistory?.[0].kind).toBe('early_unstake');
    expect(instantExit.state.stakingHistory?.[0].penaltyQty).toBeGreaterThan(0);

    // Passing confirmEarly on an unlocked fixed-term pool before unbonding also applies the penalty (no free bypass)
    const directBypass = applyCommand(
      opened.state,
      { type: 'unstakePosition', positionId: posId, confirmEarly: true, nowMs: unbondStartMs },
      { coins }
    );
    expect(directBypass.ok).toBe(true);
    expect(directBypass.state.stakingHistory?.[0].kind).toBe('early_unstake');
    expect(directBypass.state.holdings.ETH).toBeCloseTo(qty * 0.98, 4);

    // After unbonding timer completes (1h later), withdraw full principal with 0 penalty
    const finished = applyCommand(
      unbondStarted.state,
      { type: 'unstakePosition', positionId: posId, nowMs: unbondStartMs + 3_600_000 },
      { coins }
    );
    expect(finished.ok).toBe(true);
    expect(finished.state.stakingPositions?.length).toBe(0);
    expect(finished.state.holdings.ETH).toBeGreaterThan(qty);
    expect(finished.state.stakingHistory?.[0].kind).toBe('unstake');
    expect(finished.state.stakingHistory?.[0].penaltyQty).toBe(0);
  });

  test('getGrossAssets reflects live market price drops on staked coins', () => {
    const coins = createInitialCoins();
    const doge = coins.find((c) => c.id === 'DOGE')!;
    let state = createInitialState();
    state.balance = 0;
    state.housingId = 'home_studio';
    state.stats = { ...state.stats, tradesCount: 12 };
    const qty = Math.round(1000 / doge.price);
    state.holdings.DOGE = qty;

    const opened = applyCommand(
      state,
      { type: 'openStake', coinId: 'DOGE', termId: 'lock_72h', qty, nowMs: baseMs },
      { coins }
    );
    expect(getGrossAssets(opened.state, coins, baseMs)).toBeCloseTo(qty * doge.price, 0);

    // Simulate -40% crash on DOGE
    const crashedCoins = coins.map((c) => (c.id === 'DOGE' ? { ...c, price: c.price * 0.6 } : c));
    const afterCrash = getGrossAssets(opened.state, crashedCoins, baseMs + 1000);
    expect(afterCrash).toBeCloseTo(qty * doge.price * 0.6, 0);
  });

  test('hydrateState and sanitizeAndVerifySync clamp forged APR, lock shortcuts & principal inflation', () => {
    const coins = createInitialCoins();
    const doge = coins.find((c) => c.id === 'DOGE')!;
    const apr = getEffectiveStakingAprPct('DOGE', 'lock_72h', { nowMs: baseMs }).aprPct;

    const validPos = {
      id: 'stk_legit',
      coinId: 'DOGE' as const,
      termId: 'lock_72h' as const,
      principalQty: 10_000,
      entryPrice: doge.price,
      aprPct: apr,
      startedAtMs: baseMs,
      unlockAtMs: baseMs + 72 * 3_600_000,
      lastClaimAtMs: baseMs,
      totalRewardClaimedQty: 0,
    };

    const existingState = createInitialState();
    existingState.housingId = 'home_studio';
    existingState.balance = 100;
    existingState.stakingPositions = [validPos];
    existingState.lastSyncMs = baseMs;

    // 1) hydrateState clamps impossible APR and shortened unlockAtMs
    const hydrated = hydrateState(
      {
        version: 4,
        savedAtMs: baseMs,
        state: {
          ...existingState,
          stakingPositions: [
            {
              ...validPos,
              aprPct: 9999,
              unlockAtMs: baseMs, // shortened from 72h to 0h
            },
          ],
        },
        coins,
      },
      baseMs + 1000
    );
    expect(hydrated.state.stakingPositions?.length).toBe(0); // APR 9999 dropped completely

    // 2) Anti-cheat rejects forged principal inflation, boosted APR (+700 annualized), backward lastClaimAtMs & shortened lock
    const tamperedIncoming = {
      ...existingState,
      stakingPositions: [
        {
          ...validPos,
          principalQty: 99_999, // inflated 10x
          aprPct: Math.min(STAKING_LIMITS.maxSafeAprPct, apr + 700), // boosted beyond maxAprRefreshDeltaPct
          unlockAtMs: baseMs + 1000, // shortened lock
          lastClaimAtMs: baseMs - 24 * 3_600_000, // rewound claim clock
        },
      ],
    };

    const verified = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: tamperedIncoming as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 3_600_000, // 1 hour later
    });

    const fixedPos = (verified.verifiedState.stakingPositions as Array<typeof validPos> | undefined)?.[0];
    expect(verified.ok).toBe(false);
    expect(fixedPos).toBeDefined();
    expect(fixedPos!.aprPct).toBe(validPos.aprPct);
    expect(fixedPos!.unlockAtMs).toBe(validPos.unlockAtMs);
    expect(fixedPos!.lastClaimAtMs).toBeGreaterThanOrEqual(validPos.lastClaimAtMs);
    // Principal can only grow by at most honest accrued reward for elapsed window (far below 99,999)
    expect(fixedPos!.principalQty).toBeLessThan(10_050);

    // 3) Honest 1-hour claim/compound passes smoothly without false rejection
    const honestAcc = getStakingAccrual(validPos, doge.price, baseMs + 3_600_000);
    const honestIncoming = {
      ...existingState,
      stakingPositions: [
        {
          ...validPos,
          principalQty: Number((validPos.principalQty + honestAcc.accruedQty).toFixed(6)),
          lastClaimAtMs: baseMs + 3_600_000,
        },
      ],
    };
    const honestVerified = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: honestIncoming as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 3_600_000,
    });
    const honestPos = (honestVerified.verifiedState.stakingPositions as Array<typeof validPos> | undefined)?.[0];
    expect(honestVerified.ok).toBe(true);
    expect(honestPos?.principalQty).toBeCloseTo(
      validPos.principalQty + honestAcc.accruedQty,
      5
    );

    // 4) Backdated brand-new stake (started 48h before last server sync) is rejected
    const backdatedNew = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: {
        ...existingState,
        stakingPositions: [
          validPos,
          {
            ...validPos,
            id: 'stk_backdated',
            startedAtMs: baseMs - 48 * 3_600_000,
            lastClaimAtMs: baseMs - 48 * 3_600_000,
            unlockAtMs: baseMs + 24 * 3_600_000,
          },
        ],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 60_000,
    });
    expect(backdatedNew.ok).toBe(false);
    expect(
      (backdatedNew.verifiedState.stakingPositions as Array<typeof validPos> | undefined)?.some(
        (p) => p.id === 'stk_backdated'
      )
    ).toBe(false);

    // 5) Housing slot limit overflow is enforced (home_box allows max 2 slots)
    const boxExisting = { ...existingState, housingId: 'home_box', stakingPositions: [] };
    const slotOverflow = sanitizeAndVerifySync({
      existingState: boxExisting as unknown as Record<string, unknown>,
      incomingState: {
        ...boxExisting,
        stakingPositions: [
          { ...validPos, id: 'stk_1', principalQty: 1000, startedAtMs: baseMs + 1000, lastClaimAtMs: baseMs + 1000 },
          { ...validPos, id: 'stk_2', principalQty: 1000, startedAtMs: baseMs + 2000, lastClaimAtMs: baseMs + 2000 },
          { ...validPos, id: 'stk_3', principalQty: 1000, startedAtMs: baseMs + 3000, lastClaimAtMs: baseMs + 3000 },
        ],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 60_000,
    });
    expect(slotOverflow.ok).toBe(false);
    expect((slotOverflow.verifiedState.stakingPositions as Array<typeof validPos> | undefined)?.length).toBeLessThanOrEqual(2);
  });

  test('daily rate payouts feel meaningful on $1,800 while legacy APR saves stay safe', () => {
    const coins = createInitialCoins();
    const btc = coins.find((c) => c.id === 'BTC')!;
    const doge = coins.find((c) => c.id === 'DOGE')!;

    const btcInfo = getEffectiveStakingAprPct('BTC', 'lock_24h', { nowMs: baseMs });
    const dogeInfo = getEffectiveStakingAprPct('DOGE', 'lock_24h', { nowMs: baseMs });

    const btcPos = {
      id: 'stk_btc_1800',
      coinId: 'BTC' as const,
      termId: 'lock_24h' as const,
      principalQty: 1800 / btc.price,
      entryPrice: btc.price,
      aprPct: btcInfo.aprPct,
      startedAtMs: baseMs,
      unlockAtMs: baseMs + 24 * 3_600_000,
      lastClaimAtMs: baseMs,
      totalRewardClaimedQty: 0,
    };
    const dogePos = {
      id: 'stk_doge_1800',
      coinId: 'DOGE' as const,
      termId: 'lock_24h' as const,
      principalQty: 1800 / doge.price,
      entryPrice: doge.price,
      aprPct: dogeInfo.aprPct,
      startedAtMs: baseMs,
      unlockAtMs: baseMs + 24 * 3_600_000,
      lastClaimAtMs: baseMs,
      totalRewardClaimedQty: 0,
    };

    const btcDay = getStakingAccrual(btcPos, btc.price, baseMs + 24 * 3_600_000);
    const dogeDay = getStakingAccrual(dogePos, doge.price, baseMs + 24 * 3_600_000);

    // Blue chips: ~$14-$35/day on $1,800; Memes: ~$50-$85/day on $1,800
    expect(btcDay.accruedUsd).toBeGreaterThanOrEqual(12);
    expect(btcDay.accruedUsd).toBeLessThanOrEqual(36);
    expect(dogeDay.accruedUsd).toBeGreaterThanOrEqual(45);
    expect(dogeDay.accruedUsd).toBeLessThanOrEqual(90);

    // Legacy save with annual aprPct=24 stays harmless (~$1.18/day, never 24%/day = $432)
    const legacyAcc = getStakingAccrual({ ...dogePos, aprPct: 24 }, doge.price, baseMs + 24 * 3_600_000);
    expect(legacyAcc.accruedUsd).toBeLessThan(2);
  });
});
