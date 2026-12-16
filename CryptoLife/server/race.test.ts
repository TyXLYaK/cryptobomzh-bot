import { describe, expect, test } from 'bun:test';
import {
  buildTrackForecast,
  catchUpRaceState,
  computeMultiplayerMmrDeltas,
  createInitialRaceState,
  formatLapTimeMs,
  getRaceRankTitle,
  getUnlockedRaceCarIds,
  interpolateTrackPoint,
  interpolateTrackPose,
  normalizeRaceUpgrades,
  parseRaceInviteChatText,
  pickAllowedCarForPlayer,
  populateBotsAndStartRace,
  RACE_CAR_SPECS,
  RACE_MAX_TICKS,
  RACE_TICK_MS,
  RACE_TRACK_ORDER,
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

  test('full race simulation completes cleanly with pit stops, tyre wear, and fastest lap', () => {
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
    expect(typeof cur.fastestLapMs).toBe('number');
    expect(cur.fastestLapMs!).toBeGreaterThan(4000);
    expect(typeof cur.fastestLapSlot).toBe('number');
    expect(cur.racers.every((r) => typeof r.bestLapMs === 'number' && r.bestLapMs > 4000)).toBe(true);
    const positions = cur.racers.map((r) => r.position).sort((a, b) => a - b);
    expect(positions).toEqual([1, 2, 3, 4]);
  });

  test('20-lap canyon endurance race completes well within max ticks', () => {
    const base = createInitialRaceState({
      trackId: 'canyon',
      carClass: 'S',
      mode: 'practice',
      fillBots: true,
      hostUserId: 7,
      hostNick: 'Эндурансер',
      hostAvatar: '🏁',
      hostHighestCarId: 'car_hyper',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 2_000_000);
    let cur = started;
    let ended = false;
    for (let i = 1; i <= RACE_MAX_TICKS; i++) {
      const step = stepRaceOneTick(cur, 2_000_000 + i * RACE_TICK_MS);
      cur = step.state;
      if (step.raceEnded) {
        ended = true;
        break;
      }
    }
    expect(ended).toBe(true);
    expect(cur.tick).toBeLessThan(RACE_MAX_TICKS);
    expect(formatLapTimeMs(cur.fastestLapMs)).not.toBe('—');
  });

  test('defense mode blocks trailing slipstream and mitigates close ERS lunge', () => {
    const base = createInitialRaceState({
      trackId: 'highway',
      carClass: 'B',
      mode: 'ranked',
      fillBots: true,
      hostUserId: 11,
      hostNick: 'Танк',
      hostAvatar: '🛡️',
      hostHighestCarId: 'car_crossover',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 50_000);
    started.weather = 'dry';
    started.rainLevel = 0;
    started.forecast = [{ fromLap: 1, toLap: 18, weather: 'dry', rainChancePct: 5 }];
    // Place slot 0 ahead by 18m with slot 1 drafting right behind on ERS boost
    started.racers[0].carId = 'car_crossover'; // defense: 96
    started.racers[0].totalDistanceM = 300;
    started.racers[0].lapDistanceM = 300;
    started.racers[1].isBot = false;
    started.racers[1].totalDistanceM = 282;
    started.racers[1].lapDistanceM = 282;
    started.racers[1].ersBoostTicks = 2;

    const openStep = stepRaceOneTick(started, 51_000);
    const chaserOpenSpeed = openStep.state.racers[1].lastSpeedMs;
    const defenderOpenSpeed = openStep.state.racers[0].lastSpeedMs;

    const defended = JSON.parse(JSON.stringify(started));
    defended.racers[0].ers = 40;
    defended.racers[0].ersDefendTicks = 3;
    const defStep = stepRaceOneTick(defended, 51_000);
    const chaserDefSpeed = defStep.state.racers[1].lastSpeedMs;
    const defenderDefSpeed = defStep.state.racers[0].lastSpeedMs;

    // Defense shuts down slipstream + ~85% of ERS attack without slowing defender, and refunds ERS on block
    expect(chaserDefSpeed).toBeLessThan(chaserOpenSpeed * 0.92);
    expect(defStep.state.racers[1].inSlipstream).toBe(false);
    expect(defenderDefSpeed).toBeGreaterThanOrEqual(defenderOpenSpeed);
    expect(defStep.state.racers[0].ers).toBeGreaterThan(40);
    expect(defStep.state.feed.some((f) => f.ru.includes('🛡️'))).toBe(true);
  });

  test('tyre puncture triggers below 15% wear and clears after pit stop', () => {
    const base = createInitialRaceState({
      trackId: 'canyon',
      carClass: 'all',
      mode: 'practice',
      fillBots: true,
      hostUserId: 22,
      hostNick: 'Гонщик',
      hostAvatar: '🏎️',
      hostHighestCarId: 'car_sedan',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 100_000);
    started.racers[0].tireWear = 4;
    started.racers[0].pace = 'push';
    started.racers[0].tireTemp = 96;

    let cur = started;
    let puncturedAtTick = -1;
    for (let i = 1; i <= 20; i++) {
      cur = stepRaceOneTick(cur, 100_000 + i * RACE_TICK_MS).state;
      if (cur.racers[0].punctured) {
        puncturedAtTick = i;
        break;
      }
    }
    expect(puncturedAtTick).toBeGreaterThan(0);
    expect(cur.racers[0].punctured).toBe(true);

    // Move racer to lap end with queued fresh tyres and complete pit stop
    cur.racers[0].pitQueuedCompound = 'hard';
    cur.racers[0].lapDistanceM = RACE_TRACKS.canyon.lapLengthM - 5;
    for (let j = 1; j <= 10; j++) {
      cur = stepRaceOneTick(cur, 100_000 + (puncturedAtTick + j) * RACE_TICK_MS).state;
    }
    expect(cur.racers[0].punctured).toBe(false);
    expect(cur.racers[0].tireCompound).toBe('hard');
    expect(cur.racers[0].tireWear).toBeGreaterThan(85);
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

  test('all 10 tracks and 8 cars with defense stats are valid', () => {
    expect(RACE_TRACK_ORDER.length).toBe(10);
    for (const tid of ['monaco', 'desert', 'tokyo', 'nordic'] as const) {
      expect(RACE_TRACK_ORDER).toContain(tid);
    }
    for (const tid of RACE_TRACK_ORDER) {
      const tr = RACE_TRACKS[tid];
      expect(tr.totalLaps).toBeGreaterThanOrEqual(14);
      expect(tr.straightWeight + tr.cornerWeight).toBeCloseTo(1, 5);
      const p0 = interpolateTrackPoint(tr.svgPoints, 0);
      const poseMid = interpolateTrackPose(tr.svgPoints, 0.37);
      expect(p0.x).toBe(tr.svgPoints[0][0]);
      expect(Math.hypot(poseMid.nx, poseMid.ny)).toBeCloseTo(1, 5);
      expect(Number.isFinite(poseMid.angleDeg)).toBe(true);
      const forecast = buildTrackForecast(tid, 42);
      expect(forecast.length).toBe(3);
      expect(forecast[2]?.toLap).toBe(tr.totalLaps);
    }

    expect(Object.keys(RACE_CAR_SPECS).length).toBe(8);
    for (const spec of Object.values(RACE_CAR_SPECS)) {
      expect(spec.defense).toBeGreaterThanOrEqual(78);
      expect(spec.defense).toBeLessThanOrEqual(96);
    }
  });

  test('weather presets (dry, mixed, wet) control rain forecast and starting conditions', () => {
    const dryState = createInitialRaceState({
      trackId: 'port', // normally 80% rain
      carClass: 'all',
      mode: 'practice',
      weatherPreset: 'dry',
      fillBots: true,
      hostUserId: 501,
      hostNick: 'Солнце',
      hostAvatar: '☀️',
      hostHighestCarId: 'car_sedan',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    expect(dryState.weatherPreset).toBe('dry');
    expect(dryState.weather).toBe('dry');
    expect(dryState.rainLevel).toBe(0);
    expect(dryState.forecast.every((w) => w.weather === 'dry')).toBe(true);

    const wetState = createInitialRaceState({
      trackId: 'desert', // normally 5% rain
      carClass: 'all',
      mode: 'practice',
      weatherPreset: 'wet',
      fillBots: true,
      hostUserId: 502,
      hostNick: 'Ливень',
      hostAvatar: '🌧️',
      hostHighestCarId: 'car_sedan',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    expect(wetState.weatherPreset).toBe('wet');
    expect(wetState.weather).toBe('rain');
    expect(wetState.rainLevel).toBeGreaterThanOrEqual(0.6);
    expect(wetState.racers[0]?.startTire).toBe('wet');
    expect(wetState.forecast.every((w) => w.weather === 'rain')).toBe(true);

    for (let s = 1; s <= 10; s++) {
      const mixed = buildTrackForecast('desert', s * 997, 'mixed');
      expect(mixed[0]?.weather).not.toBe('rain');
      expect(mixed.some((w) => w.weather === 'rain')).toBe(true);
    }
  });

  test('rebalanced Soft vs Hard tyres keep Hard competitive with far lower wear', () => {
    const base = createInitialRaceState({
      trackId: 'desert',
      carClass: 'B',
      mode: 'practice',
      weatherPreset: 'dry',
      fillBots: true,
      hostUserId: 601,
      hostNick: 'Тестер',
      hostAvatar: '🏎️',
      hostHighestCarId: 'car_sedan',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 1_500_000);
    for (let i = 0; i < 3; i++) {
      started.racers[i].isBot = false;
      started.racers[i].carId = 'car_sedan';
      started.racers[i].perk = 'fast_pit';
      started.racers[i].pace = 'balanced';
      started.racers[i].ers = 0;
    }
    started.racers[0].tireCompound = 'soft';
    started.racers[1].tireCompound = 'medium';
    started.racers[2].tireCompound = 'hard';
    // Separate cars slightly so slipstream does not skew pure compound comparison
    started.racers[0].totalDistanceM = 300;
    started.racers[0].lapDistanceM = 300;
    started.racers[1].totalDistanceM = 180;
    started.racers[1].lapDistanceM = 180;
    started.racers[2].totalDistanceM = 60;
    started.racers[2].lapDistanceM = 60;

    let cur = started;
    for (let t = 1; t <= 12; t++) {
      cur = stepRaceOneTick(cur, 1_500_000 + t * RACE_TICK_MS).state;
    }
    const soft = cur.racers.find((r) => r.slot === 0)!;
    const med = cur.racers.find((r) => r.slot === 1)!;
    const hard = cur.racers.find((r) => r.slot === 2)!;

    // Soft (1.044 / 2.13) is faster than Medium & Hard, while Hard stays tight (~5.5% gap) with < 50% of Soft wear
    expect(soft.lastSpeedMs).toBeGreaterThan(med.lastSpeedMs);
    expect(med.lastSpeedMs).toBeGreaterThan(hard.lastSpeedMs);
    expect(hard.lastSpeedMs / soft.lastSpeedMs).toBeGreaterThan(0.93);
    expect(soft.lastSpeedMs / med.lastSpeedMs).toBeGreaterThan(1.02);

    // Hard loses less than half as much rubber as Soft (0.96 vs 2.13 base wear/tick)
    const softLoss = 100 - soft.tireWear;
    const hardLoss = 100 - hard.tireWear;
    expect(hardLoss).toBeLessThan(softLoss * 0.48);
  });

  test('safety car bunches pack without overtaking, pauses ERS/slipstream, and restarts cleanly', () => {
    const base = createInitialRaceState({
      trackId: 'avenue',
      carClass: 'all',
      mode: 'practice',
      fillBots: true,
      hostUserId: 77,
      hostNick: 'Лидер',
      hostAvatar: '🏎️',
      hostHighestCarId: 'car_coupe',
      hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
    });
    const started = populateBotsAndStartRace(base, 500_000);
    // Mid-race state under Safety Car with a spread-out pack
    started.safetyCarTicks = 4;
    started.safetyCarReason = 'debris';
    started.safetyCarCount = 1;
    started.racers[0].lap = 5;
    started.racers[0].totalDistanceM = 5500;
    started.racers[0].lapDistanceM = 500;
    started.racers[0].tireWear = 75;
    started.racers[1].isBot = false;
    started.racers[1].lap = 5;
    started.racers[1].totalDistanceM = 5320;
    started.racers[1].lapDistanceM = 320;
    started.racers[1].tireWear = 75;
    started.racers[1].ersBoostTicks = 2; // should be cleared under SC
    started.racers[2].lap = 5;
    started.racers[2].totalDistanceM = 5200;
    started.racers[2].lapDistanceM = 200;
    started.racers[2].tireWear = 48; // bot with worn tyres should queue SC pit

    const initialGap = started.racers[0].totalDistanceM - started.racers[1].totalDistanceM;
    let cur = started;
    for (let i = 1; i <= 4; i++) {
      cur = stepRaceOneTick(cur, 500_000 + i * RACE_TICK_MS).state;
      // Leader stays ahead of slot 1 (no overtaking under SC)
      expect(cur.racers[0].totalDistanceM).toBeGreaterThan(cur.racers[1].totalDistanceM);
      expect(cur.racers[1].ersBoostTicks).toBe(0);
      expect(cur.racers[1].inSlipstream).toBe(false);
    }

    const bunchedGap = cur.racers[0].totalDistanceM - cur.racers[1].totalDistanceM;
    expect(bunchedGap).toBeLessThan(initialGap);
    expect(cur.safetyCarTicks).toBe(0);
    expect(cur.safetyCarReason).toBeNull();
    // Bot with 48% wear queued an opportunistic pit stop under SC
    expect(cur.racers[2].pitQueuedCompound !== null || cur.racers[2].pitStopsCount > 0).toBe(true);
  });

  test('safety car can logically trigger during heavy downpour on slicks and at most once per race', () => {
    let triggeredStorm = false;
    for (let seedOffset = 0; seedOffset < 60 && !triggeredStorm; seedOffset++) {
      const base = createInitialRaceState({
        trackId: 'monsoon',
        carClass: 'all',
        mode: 'practice',
        fillBots: true,
        hostUserId: 900 + seedOffset,
        hostNick: 'Шторм',
        hostAvatar: '🌧️',
        hostHighestCarId: 'car_sedan',
        hostUpgrades: { aero: 0, cooling: 0, ers: 0, pitcrew: 0 },
      });
      const started = populateBotsAndStartRace(base, 700_000 + seedOffset * 1000);
      started.weather = 'rain';
      started.rainLevel = 0.85;
      started.forecast = [{ fromLap: 1, toLap: 18, weather: 'rain', rainChancePct: 95 }];
      for (let i = 0; i < started.racers.length; i++) {
        started.racers[i].lap = 5;
        started.racers[i].totalDistanceM = 4750 - i * 25;
        started.racers[i].lapDistanceM = 450 - i * 25;
        started.racers[i].tireCompound = 'soft'; // caught on dry slicks in heavy rain
        started.racers[i].tireWear = 80;
        started.racers[i].isBot = false;
      }
      const res = stepRaceOneTick(started, 701_000 + seedOffset * 1000);
      if ((res.state.safetyCarTicks || 0) > 0 && res.state.safetyCarReason === 'storm') {
        triggeredStorm = true;
        expect(res.state.safetyCarCount).toBe(1);
      }
    }
    expect(triggeredStorm).toBe(true);
  });

  test('parseRaceInviteChatText parses race room invite tags cleanly', () => {
    expect(parseRaceInviteChatText('[RACE_INVITE:A7K9P2] 🏎️ Залетай в заезд!')).toEqual({
      code: 'A7K9P2',
      body: '🏎️ Залетай в заезд!',
    });
    expect(parseRaceInviteChatText('[RACE_INVITE:ABCD]')).toEqual({
      code: 'ABCD',
      body: '',
    });
    expect(parseRaceInviteChatText('Обычное сообщение #A7K9P2')).toBeNull();
    expect(parseRaceInviteChatText('[MAFIA_INVITE:A7K9P2] Мафия')).toBeNull();
  });
});
