import { describe, expect, test } from 'bun:test';
import {
  applyBattleshipSalvo,
  applyBattleshipShot,
  applyBattleshipSonar,
  BS_FLEET_LENGTHS,
  buildSanitizedBattleshipView,
  canPlaceShipOnDraft,
  countRemainingShips,
  createDefaultBattleshipSkills,
  generateRandomFleet,
  getBattleshipSkillCells,
  getShipCells,
  hashBattleshipPassword,
  normalizeBattleshipEntryFee,
  parseBattleshipInviteChatText,
  pickBotBattleshipAction,
  pickBotBattleshipShot,
  pickRandomUnshotCell,
  validateFleet,
  verifyBattleshipPassword,
  type BattleshipServerState,
  type BattleshipShip,
  type BattleshipShot,
} from '../src/core/battleship';

describe('Battleship 1v1 engine (fleet rules, combat, fog of war, security)', () => {
  test('generateRandomFleet always produces valid 10-ship classic fleets with zero touching ships', () => {
    for (let i = 0; i < 20; i++) {
      const fleet = generateRandomFleet();
      expect(fleet.length).toBe(BS_FLEET_LENGTHS.length);
      const checked = validateFleet(fleet);
      expect(checked.ok).toBe(true);
      const totalCells = fleet.reduce((sum, s) => sum + getShipCells(s).length, 0);
      expect(totalCells).toBe(20);
    }
  });

  test('validateFleet rejects overlapping, diagonally touching, out-of-bounds, and wrong-composition fleets', () => {
    // Diagonal touch between two ships
    expect(
      canPlaceShipOnDraft([{ x: 1, y: 1, len: 2, dir: 'H' }], { x: 3, y: 2, len: 1, dir: 'H' })
    ).toBe(false);

    // Out of bounds
    expect(canPlaceShipOnDraft([], { x: 8, y: 0, len: 4, dir: 'H' })).toBe(false);
    expect(canPlaceShipOnDraft([], { x: 0, y: 8, len: 3, dir: 'V' })).toBe(false);

    // Wrong fleet count
    const partial = generateRandomFleet().slice(0, 9);
    expect(validateFleet(partial).ok).toBe(false);

    // Wrong composition (two 4-deck ships instead of 1x4 + 2x3)
    const badComp: BattleshipShip[] = [
      { x: 0, y: 0, len: 4, dir: 'H' },
      { x: 0, y: 2, len: 4, dir: 'H' },
      { x: 0, y: 4, len: 3, dir: 'H' },
      { x: 5, y: 0, len: 2, dir: 'H' },
      { x: 5, y: 2, len: 2, dir: 'H' },
      { x: 5, y: 4, len: 2, dir: 'H' },
      { x: 0, y: 6, len: 1, dir: 'H' },
      { x: 2, y: 6, len: 1, dir: 'H' },
      { x: 4, y: 6, len: 1, dir: 'H' },
      { x: 6, y: 6, len: 1, dir: 'H' },
    ];
    expect(validateFleet(badComp).ok).toBe(false);
  });

  test('salted SHA-256 room password hash verifies correct password and rejects wrong ones', async () => {
    const hash1 = await hashBattleshipPassword('fleet777');
    const hash2 = await hashBattleshipPassword('fleet777');
    expect(hash1).not.toBe(hash2); // random salt per room
    expect(await verifyBattleshipPassword('fleet777', hash1)).toBe(true);
    expect(await verifyBattleshipPassword('wrong', hash1)).toBe(false);
    expect(await verifyBattleshipPassword('', hash1)).toBe(false);
    expect(await verifyBattleshipPassword('', '')).toBe(true);
  });

  test('applyBattleshipShot resolves misses, hits, sinking with 8-neighbor auto_miss perimeter, duplicate rejection, and victory', () => {
    const targetFleet: BattleshipShip[] = [
      { x: 2, y: 2, len: 2, dir: 'H' }, // (2,2) and (3,2)
      { x: 7, y: 7, len: 1, dir: 'H' }, // (7,7)
    ];

    // 1. Miss
    const rMiss = applyBattleshipShot(targetFleet, [], 0, 0);
    expect(rMiss.ok).toBe(true);
    if (!rMiss.ok) return;
    expect(rMiss.outcome).toBe('miss');
    expect(rMiss.allSunk).toBe(false);

    // 2. Duplicate shot rejected
    const rDup = applyBattleshipShot(targetFleet, rMiss.nextShots, 0, 0);
    expect(rDup.ok).toBe(false);

    // 3. First hit on 2-deck ship
    const rHit = applyBattleshipShot(targetFleet, rMiss.nextShots, 2, 2);
    expect(rHit.ok).toBe(true);
    if (!rHit.ok) return;
    expect(rHit.outcome).toBe('hit');
    expect(rHit.sunkShip).toBeNull();
    expect(countRemainingShips(targetFleet, rHit.nextShots)).toBe(2);

    // 4. Second hit sinks the 2-deck ship and marks perimeter cells as auto_miss
    const rSunk = applyBattleshipShot(targetFleet, rHit.nextShots, 3, 2);
    expect(rSunk.ok).toBe(true);
    if (!rSunk.ok) return;
    expect(rSunk.outcome).toBe('sunk');
    expect(rSunk.sunkShip).toEqual({ x: 2, y: 2, len: 2, dir: 'H' });
    expect(rSunk.allSunk).toBe(false);
    expect(countRemainingShips(targetFleet, rSunk.nextShots)).toBe(1);

    // Verify ship cells upgraded to 'sunk' and adjacent (1,1), (4,3) auto-marked as 'auto_miss'
    expect(rSunk.nextShots.find((s) => s.x === 2 && s.y === 2)?.kind).toBe('sunk');
    expect(rSunk.nextShots.find((s) => s.x === 3 && s.y === 2)?.kind).toBe('sunk');
    expect(rSunk.nextShots.find((s) => s.x === 1 && s.y === 1)?.kind).toBe('auto_miss');
    expect(rSunk.nextShots.find((s) => s.x === 4 && s.y === 3)?.kind).toBe('auto_miss');

    // Shooting an auto_miss cell must be rejected
    const rAutoDup = applyBattleshipShot(targetFleet, rSunk.nextShots, 1, 1);
    expect(rAutoDup.ok).toBe(false);

    // 5. Sink the final ship -> allSunk === true
    const rWin = applyBattleshipShot(targetFleet, rSunk.nextShots, 7, 7);
    expect(rWin.ok).toBe(true);
    if (!rWin.ok) return;
    expect(rWin.outcome).toBe('sunk');
    expect(rWin.allSunk).toBe(true);
    expect(countRemainingShips(targetFleet, rWin.nextShots)).toBe(0);

    // pickRandomUnshotCell returns a valid cell not already shot
    const nextCell = pickRandomUnshotCell(rWin.nextShots);
    expect(nextCell).not.toBeNull();
    if (nextCell) {
      expect(rWin.nextShots.some((s) => s.x === nextCell.x && s.y === nextCell.y)).toBe(false);
    }
  });

  test('buildSanitizedBattleshipView enforces strict Fog of War during play and reveals all ships only when finished', () => {
    const hostFleet = generateRandomFleet();
    const guestFleet: BattleshipShip[] = [
      { x: 0, y: 0, len: 1, dir: 'H' }, // will be sunk
      { x: 5, y: 5, len: 4, dir: 'H' }, // secret un-sunk battleship
      { x: 0, y: 3, len: 3, dir: 'H' },
      { x: 0, y: 5, len: 3, dir: 'H' },
      { x: 0, y: 7, len: 2, dir: 'H' },
      { x: 3, y: 7, len: 2, dir: 'H' },
      { x: 6, y: 7, len: 2, dir: 'H' },
      { x: 0, y: 9, len: 1, dir: 'H' },
      { x: 2, y: 9, len: 1, dir: 'H' },
      { x: 4, y: 9, len: 1, dir: 'H' },
    ];
    const shot = applyBattleshipShot(guestFleet, [], 0, 0);
    expect(shot.ok).toBe(true);
    if (!shot.ok) return;

    const gs: BattleshipServerState = {
      hostShips: hostFleet,
      guestShips: guestFleet,
      hostShots: shot.nextShots,
      guestShots: [],
      hostSkills: createDefaultBattleshipSkills(),
      guestSkills: createDefaultBattleshipSkills(),
      hostSonarScans: [],
      guestSonarScans: [],
      rematchVotes: [],
      lastEventRu: 'Потоплен корабль',
      lastEventEn: 'Ship sunk',
    };

    const baseRoom = {
      id: 42,
      code: 'SEA999',
      title: 'Test Duel',
      isPublic: true,
      hasPassword: false,
      status: 'playing' as const,
      turnSec: 40,
      turnUserId: 101,
      winnerUserId: null,
      phaseEndsAt: new Date(Date.now() + 30_000).toISOString(),
      hostUserId: 101,
      hostNick: 'CaptainA',
      hostAvatar: '🐳',
      hostReady: true,
      hostLastSeen: new Date().toISOString(),
      guestUserId: 202,
      guestNick: 'CaptainB',
      guestAvatar: '🦊',
      guestReady: true,
      guestLastSeen: new Date().toISOString(),
      gameState: gs,
    };

    // During playing: Host sees all 10 of their own ships, and ONLY the 1 sunk guest ship
    const hostView = buildSanitizedBattleshipView({
      room: baseRoom,
      messages: [],
      viewerUserId: 101,
    });
    expect(hostView.me.myShips.length).toBe(10);
    expect(hostView.me.revealedEnemyShips.length).toBe(1);
    expect(hostView.me.revealedEnemyShips[0]).toEqual({ x: 0, y: 0, len: 1, dir: 'H' });
    expect(hostView.me.enemyShipsRemaining).toBe(9);
    // Secret 4-deck ship MUST NOT appear in serialized JSON payload
    expect(JSON.stringify(hostView.me.revealedEnemyShips)).not.toContain('"len":4');

    // Guest sees all 10 of their own ships, and 0 of host's un-sunk ships
    const guestView = buildSanitizedBattleshipView({
      room: baseRoom,
      messages: [],
      viewerUserId: 202,
    });
    expect(guestView.me.myShips.length).toBe(10);
    expect(guestView.me.revealedEnemyShips.length).toBe(0);
    expect(guestView.me.enemyShipsRemaining).toBe(10);

    // When finished: full enemy fleet (all 10 ships) is revealed
    const finishedHostView = buildSanitizedBattleshipView({
      room: { ...baseRoom, status: 'finished', winnerUserId: 101 },
      messages: [],
      viewerUserId: 101,
    });
    expect(finishedHostView.me.revealedEnemyShips.length).toBe(10);
  });

  test('parseBattleshipInviteChatText parses valid invite tags and ignores regular messages', () => {
    expect(parseBattleshipInviteChatText('[BS_INVITE:SEA42A] Го в Морской бой!')).toEqual({
      code: 'SEA42A',
      body: 'Го в Морской бой!',
    });
    expect(parseBattleshipInviteChatText('Обычное сообщение в чате')).toBeNull();
    expect(parseBattleshipInviteChatText('[MAFIA_INVITE:ABC123] Мафия')).toBeNull();
  });

  test('pickBotBattleshipShot follows aligned hit lines, targets orthogonal neighbors, and sinks a full 10-ship fleet cleanly', () => {
    // 1. Two aligned horizontal hits at (4,4) and (5,4) -> bot MUST shoot (3,4) or (6,4)
    const alignedShots: BattleshipShot[] = [
      { x: 4, y: 4, kind: 'hit' },
      { x: 5, y: 4, kind: 'hit' },
    ];
    for (let i = 0; i < 15; i++) {
      const next = pickBotBattleshipShot(alignedShots);
      expect(next).not.toBeNull();
      expect((next!.x === 3 && next!.y === 4) || (next!.x === 6 && next!.y === 4)).toBe(true);
    }

    // 2. Single hit at (5,5) -> bot MUST pick one of its 4 orthogonal neighbors
    const singleHit: BattleshipShot[] = [{ x: 5, y: 5, kind: 'hit' }];
    for (let i = 0; i < 15; i++) {
      const next = pickBotBattleshipShot(singleHit);
      expect(next).not.toBeNull();
      const dist = Math.abs(next!.x - 5) + Math.abs(next!.y - 5);
      expect(dist).toBe(1);
    }

    // 3. Full automated simulation against a random valid 10-ship fleet finishes in <= 100 shots without duplicates
    const fleet = generateRandomFleet();
    let shots: BattleshipShot[] = [];
    let allSunk = false;
    let steps = 0;
    while (!allSunk && steps < 100) {
      const pick = pickBotBattleshipShot(shots);
      expect(pick).not.toBeNull();
      const res = applyBattleshipShot(fleet, shots, pick!.x, pick!.y);
      expect(res.ok).toBe(true);
      if (!res.ok) break;
      shots = res.nextShots;
      allSunk = res.allSunk;
      steps += 1;
    }
    expect(allSunk).toBe(true);
    expect(countRemainingShips(fleet, shots)).toBe(0);
  });

  test('tactical skills (Sonar 3x3, Torpedo 1x3, Cross Salvo) enforce balance rules and Fog of War', () => {
    const targetFleet: BattleshipShip[] = [
      { x: 1, y: 1, len: 3, dir: 'H' }, // (1,1), (2,1), (3,1)
      { x: 6, y: 5, len: 2, dir: 'V' }, // (6,5), (6,6)
      { x: 9, y: 9, len: 1, dir: 'H' }, // (9,9)
    ];

    // 1. Sonar 3x3 at (2,1) counts all 3 intact cells, rejects duplicate center scan
    const sonar1 = applyBattleshipSonar(targetFleet, [], [], 2, 1);
    expect(sonar1.ok).toBe(true);
    if (!sonar1.ok) return;
    expect(sonar1.count).toBe(3);

    const sonarDup = applyBattleshipSonar(targetFleet, [], sonar1.nextScans, 2, 1);
    expect(sonarDup.ok).toBe(false);

    // Corner sonar at (9,9) clamps cleanly to 4 cells and counts (9,9)=1
    const sonarCorner = applyBattleshipSonar(targetFleet, [], sonar1.nextScans, 9, 9);
    expect(sonarCorner.ok).toBe(true);
    if (!sonarCorner.ok) return;
    expect(sonarCorner.count).toBe(1);
    expect(getBattleshipSkillCells('sonar', 9, 9).length).toBe(4);

    // 2. Torpedo 1x3 horizontal at (2,1) hits & sinks the 3-deck ship and keeps turn
    const torpHit = applyBattleshipSalvo(targetFleet, [], 'torpedo_h', 2, 1);
    expect(torpHit.ok).toBe(true);
    if (!torpHit.ok) return;
    expect(torpHit.outcome).toBe('sunk');
    expect(torpHit.hitCount).toBe(3);
    expect(torpHit.sunkShips.length).toBe(1);
    expect(torpHit.keepTurn).toBe(true);
    expect(torpHit.allSunk).toBe(false);

    // Torpedo miss passes turn
    const torpMiss = applyBattleshipSalvo(targetFleet, torpHit.nextShots, 'torpedo_v', 0, 7);
    expect(torpMiss.ok).toBe(true);
    if (!torpMiss.ok) return;
    expect(torpMiss.outcome).toBe('miss');
    expect(torpMiss.keepTurn).toBe(false);

    // 3. Cross salvo at (6,5) hits both (6,5) and (6,6) -> sinks 2-deck ship,
    //    yet keepTurn MUST stay false (always passes turn when match continues!)
    const crossSalvo = applyBattleshipSalvo(targetFleet, torpMiss.nextShots, 'cross', 6, 5);
    expect(crossSalvo.ok).toBe(true);
    if (!crossSalvo.ok) return;
    expect(crossSalvo.outcome).toBe('sunk');
    expect(crossSalvo.sunkShips.length).toBe(1);
    expect(crossSalvo.allSunk).toBe(false);
    expect(crossSalvo.keepTurn).toBe(false);

    // Pattern already fully shot is rejected so skill charge cannot be wasted
    const crossDup = applyBattleshipSalvo(targetFleet, crossSalvo.nextShots, 'cross', 2, 1);
    expect(crossDup.ok).toBe(false);

    // Bot skill picker always returns valid in-bounds action and avoids cleared 0-count sonar cells
    const emptyScan = [{ x: 1, y: 1, count: 0 }];
    const botAct = pickBotBattleshipAction([], createDefaultBattleshipSkills(), emptyScan);
    expect(botAct).not.toBeNull();
    if (botAct) {
      expect(botAct.x).toBeGreaterThanOrEqual(0);
      expect(botAct.x).toBeLessThan(10);
      expect(botAct.y).toBeGreaterThanOrEqual(0);
      expect(botAct.y).toBeLessThan(10);
    }
  });

  test('normalizes Battleship stakes strictly to $0/$5/$25 and exposes potUsd in sanitized view', () => {
    expect(normalizeBattleshipEntryFee(0)).toBe(0);
    expect(normalizeBattleshipEntryFee(5)).toBe(5);
    expect(normalizeBattleshipEntryFee(25)).toBe(25);
    expect(normalizeBattleshipEntryFee(500)).toBe(0);
    expect(normalizeBattleshipEntryFee(-10)).toBe(0);

    const view = buildSanitizedBattleshipView({
      room: {
        id: 77,
        code: 'BET555',
        title: 'Staked Duel',
        isPublic: true,
        hasPassword: false,
        status: 'playing',
        turnSec: 40,
        turnUserId: 101,
        winnerUserId: null,
        phaseEndsAt: new Date(Date.now() + 20_000).toISOString(),
        hostUserId: 101,
        hostNick: 'Host',
        hostAvatar: '⚓',
        hostReady: true,
        hostLastSeen: new Date().toISOString(),
        guestUserId: 202,
        guestNick: 'Guest',
        guestAvatar: '🚢',
        guestReady: true,
        guestLastSeen: new Date().toISOString(),
        gameState: {
          hostShips: generateRandomFleet(),
          guestShips: generateRandomFleet(),
          hostShots: [],
          guestShots: [],
          hostSkills: createDefaultBattleshipSkills(),
          guestSkills: createDefaultBattleshipSkills(),
          hostSonarScans: [],
          guestSonarScans: [],
          rematchVotes: [],
          lastEventRu: '',
          lastEventEn: '',
          entryFeeUsd: 25,
          potUsd: 50,
          payoutSettled: false,
        },
      },
      messages: [],
      viewerUserId: 101,
    });
    expect(view.entryFeeUsd).toBe(25);
    expect(view.potUsd).toBe(50);
  });
});
