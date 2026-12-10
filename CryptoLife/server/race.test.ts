import { describe, expect, test } from 'bun:test';
import {
  buildTrackForecast,
  catchUpRaceState,
  computeMultiplayerMmrDeltas,
  createInitialRaceState,
  getRaceRankTitle,
  getUnlockedRaceCarIds,
  interpolateTrackPoint,
  interpolateTrackPose,
  normalizeRaceUpgrades,
  pickAllowedCarForPlayer,
  populateBotsAndStartRace,
  RACE_CAR_SPECS,
  RACE_MAX_TICKS,
  RACE_TICK_MS,
  RACE_TRACKS,
  stepRaceOneTick,
} from '../src/core/race';

describe('Crypto Grand Prix racing engine', () => {
  test('unlocks garage cars progressively up to current carId', () => {
    expect(getUnlockedRaceCarIds('car_none')).toEqual(['car_none']);
    expect(getUnlockedRaceCarIds('car_sedan_old')).toEqual([
      'car_none',
      'car_moped',
      'car_beater',
      'car_sedan_old',
    ]);
    expect(getUnlockedRaceCarIds('car_hyper').length).toBe(8);
  });

  test('pickAllowedCarForPlayer enforces unlocked cars and class restrictions', () => {
    expect(pickAllowedCarForPlayer('car_hyper', 'car_beater', 'all')).toBe('car_beater');
    expect(pickAllowedCarForPlayer('car_beater', 'car_hyper', 'D')).toBe('car_beater');
    expect(pickAllowedCarForPlayer('car_beater', 'car_hyper', 'S')).toBe('car_hyper');
    // Spec rental fallback if player owns only D class in an S-class room
    expect(pickAllowedCarForPlayer('car_none', 'car_none', 'S')).toBe('car_coupe');
  });

  test('normalizeRaceUpgrades clamps levels safely between 0 and 5', () => {
    expect(
      normalizeRaceUpgrades({ aero: 99, cooling: -3, ers: 3, pitcrew: '2' })
    ).toEqual({ aero: 5, cooling: 0, ers: 3, pitcrew: 2 });
  });

  test('full race simulation completes cleanly with pit stops, tyre wear, and finish order', () => {
    const base = createInitialRaceState({
      trackId: 'industrial',
      carClass: 'all',
      mode: 'ranked',
      fillBots: true,
      hostUserId: 101,
      hostNick: 'Пилот',
      hostAvatar: '🏎️',
      hostHighestCarId: 'car_coupe',
      hostUpgrades: { aero: 2, cooling: 1, ers: 1, pitcrew: 2 },
    });
    const started = populateBotsAndStartRace(base, 1_000_000);
    expect(started.racers.length).toBe(4);

    // Queue a pit stop for player on softs and trigger ERS
    started.racers[0].tireCompound = 'soft';
    started.racers[0].pitQueuedCompound = 'medium';
    started.racers[0].ers = 80;
    started.racers[0].ersBoostTicks = 2;

    let cur = started;
    let ended = false;
    for (let i = 1; i <= RACE_MAX_TICKS; i++) {
      const step = stepRaceOneTick(cur, 1_000_000 + i * RACE_TICK_MS);
      cur = step.state;
      if (step.raceEnded) {
        ended = true;
        break;
      }
    }

    expect(ended).toBe(true);
    expect(cur.tick).toBeGreaterThan(75);
    expect(cur.tick).toBeLessThan(RACE_MAX_TICKS);
    expect(cur.racers.every((r) => r.finished)).toBe(true);
    expect(cur.racers[0].pitStopsCount).toBeGreaterThanOrEqual(1);
    const positions = cur.racers.map((r) => r.position).sort((a, b) => a - b);
    expect(positions).toEqual([1, 2, 3, 4]);
  });

  test('catchUpRaceState advances multiple ticks deterministically', () => {
    const base = createInitialRaceState({
      trackId: 'avenue',
      carClass: 'all',
      mode: 'practice',
      fillBots: true,
      hostUserId: 1,
      hostNick: 'Test',
      hostAvatar: '🏁',
      hostHighestCarId: 'car_sedan',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 10_000);
    const res = catchUpRaceState(started, 10_000 + 4 * RACE_TICK_MS);
    expect(res.changed).toBe(true);
    expect(res.state.tick).toBe(4);
    expect(res.state.racers[0].totalDistanceM).toBeGreaterThan(300);
  });

  test('multiplayer MMR deltas reward winners and protect floor', () => {
    const deltas = computeMultiplayerMmrDeltas([
      { userId: 1, position: 1, mmr: 1000 },
      { userId: 2, position: 2, mmr: 1000 },
      { userId: 3, position: 3, mmr: 1000 },
      { userId: 4, position: 4, mmr: 1000 },
    ]);
    expect(deltas[1]).toBeGreaterThan(10);
    expect(deltas[2]).toBeGreaterThan(0);
    expect(deltas[3]).toBeLessThan(0);
    expect(deltas[4]).toBeLessThan(-10);
    expect(getRaceRankTitle(1700).en).toBe('Grand Prix Legend');
  });

  test('SVG track point interpolation wraps cleanly across loop', () => {
    const tr = RACE_TRACKS.mountain;
    const p0 = interpolateTrackPoint(tr.svgPoints, 0);
    const pMid = interpolateTrackPoint(tr.svgPoints, 0.5);
    const pose0 = interpolateTrackPose(tr.svgPoints, 0);
    const poseMid = interpolateTrackPose(tr.svgPoints, 0.37);
    expect(p0.x).toBe(tr.svgPoints[0][0]);
    expect(p0.y).toBe(tr.svgPoints[0][1]);
    expect(Number.isFinite(pMid.x)).toBe(true);
    expect(Math.hypot(pose0.nx, pose0.ny)).toBeCloseTo(1, 5);
    expect(Math.hypot(poseMid.nx, poseMid.ny)).toBeCloseTo(1, 5);
    expect(Number.isFinite(poseMid.angleDeg)).toBe(true);
    expect(tr.totalLaps).toBeGreaterThanOrEqual(15);
    const forecast = buildTrackForecast('mountain', 42);
    expect(forecast.length).toBe(3);
    expect(forecast[2]?.toLap).toBe(tr.totalLaps);
    expect(Object.keys(RACE_CAR_SPECS).length).toBe(8);
  });
});
