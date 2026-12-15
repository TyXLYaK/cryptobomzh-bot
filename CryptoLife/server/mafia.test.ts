import { describe, expect, test } from 'bun:test';
import {
  areAllNightActionsSubmitted,
  buildMafiaRolePool,
  buildSanitizedMafiaRoomView,
  createEmptyMafiaGameState,
  evaluateMafiaWinner,
  hashRoomPassword,
  normalizeMafiaConfig,
  normalizeMafiaEntryFee,
  parseMafiaInviteChatText,
  resolveMafiaDayVote,
  resolveMafiaNight,
  verifyRoomPassword,
  type MafiaMessageRow,
  type MafiaPlayerRow,
} from '../src/core/mafia';

function makePlayer(
  userId: number,
  seat: number,
  role: MafiaPlayerRow['role'],
  overrides: Partial<MafiaPlayerRow> = {}
): MafiaPlayerRow {
  return {
    userId,
    seat,
    nick: `Player${userId}`,
    avatar: '🤖',
    isReady: true,
    alive: true,
    role,
    votedForUserId: null,
    lastSeenAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Crypto Mafia engine & strict role/channel isolation', () => {
  test('role pools scale cleanly for 5 to 10 players', () => {
    for (let n = 5; n <= 10; n++) {
      const pool = buildMafiaRolePool(n);
      expect(pool.length).toBe(n);
      expect(pool.includes('sheriff')).toBe(true);
      expect(pool.includes('doctor')).toBe(true);
      const mafiaCount = pool.filter((r) => r === 'scammer' || r === 'don').length;
      expect(mafiaCount).toBeGreaterThanOrEqual(1);
      expect(mafiaCount).toBeLessThan(n / 2);
      if (n >= 7) expect(pool.includes('don')).toBe(true);
      if (n >= 8) expect(pool.includes('blocker')).toBe(true);
    }
  });

  test('salted room password hashing verifies right password and rejects wrong/empty ones', async () => {
    const h1 = await hashRoomPassword('secret42');
    const h2 = await hashRoomPassword('secret42');
    expect(h1).not.toBe(h2); // random salt per room
    expect(await verifyRoomPassword('secret42', h1)).toBe(true);
    expect(await verifyRoomPassword('wrong', h1)).toBe(false);
    expect(await verifyRoomPassword('', h1)).toBe(false);
    expect(await verifyRoomPassword('', '')).toBe(true); // open room without password
  });

  test('night resolution: Mafia kill, Doctor save, Blocker DDoS, Don tiebreak & Clean appearance', () => {
    const cfg = normalizeMafiaConfig({ discussSec: 60, nightSec: 30, revealRoleOnDeath: true });
    const players: MafiaPlayerRow[] = [
      makePlayer(1, 1, 'don'),
      makePlayer(2, 2, 'scammer'),
      makePlayer(3, 3, 'sheriff'),
      makePlayer(4, 4, 'doctor'),
      makePlayer(5, 5, 'blocker'),
      makePlayer(6, 6, 'citizen'),
      makePlayer(7, 7, 'citizen'),
      makePlayer(8, 8, 'citizen'),
    ];

    // Case 1: Mafia tie between #6 (don) and #7 (scammer) -> Don breaks tie -> #6 targeted, Doctor saves #6!
    // Sheriff checks Don (#1) -> reads as Clean (isScammer: false)!
    const gs1 = createEmptyMafiaGameState();
    gs1.nightActions = {
      mafiaVotes: { '1': 6, '2': 7 },
      doctorTarget: 6,
      sheriffTarget: 1,
      blockerTarget: 8,
    };
    expect(areAllNightActionsSubmitted(players, gs1)).toBe(true);
    const res1 = resolveMafiaNight(1, players, gs1, cfg);
    expect(res1.killedUserId).toBeNull();
    expect(res1.savedByDoctor).toBe(true);
    expect(res1.nextState.lastDoctorTarget).toBe(6);
    expect(res1.nextState.lastBlockerTarget).toBe(8);
    expect(res1.nextState.sheriffChecks.length).toBe(1);
    expect(res1.nextState.sheriffChecks[0]?.targetUserId).toBe(1);
    expect(res1.nextState.sheriffChecks[0]?.isScammer).toBe(false);
    expect(res1.nextState.sheriffChecks[0]?.blocked).toBe(false);

    // Case 2: Blocker DDoSes Doctor (#4) -> Doctor shield fails -> Mafia kills #7!
    // Sheriff checks Scammer (#2) -> detected as Scammer!
    const gs2 = createEmptyMafiaGameState();
    gs2.nightActions = {
      mafiaVotes: { '1': 7, '2': 7 },
      doctorTarget: 7,
      sheriffTarget: 2,
      blockerTarget: 4,
    };
    const res2 = resolveMafiaNight(2, players, gs2, cfg);
    expect(res2.killedUserId).toBe(7);
    expect(res2.savedByDoctor).toBe(false);
    expect(res2.nextState.lastDoctorTarget).toBeNull(); // blocked doctor did not heal
    expect(res2.nextState.sheriffChecks[0]?.isScammer).toBe(true);

    // Case 3: Blocker DDoSes Sheriff (#3) -> Sheriff inspection is blocked
    const gs3 = createEmptyMafiaGameState();
    gs3.nightActions = {
      mafiaVotes: { '1': 8, '2': 8 },
      doctorTarget: 6,
      sheriffTarget: 2,
      blockerTarget: 3,
    };
    const res3 = resolveMafiaNight(3, players, gs3, cfg);
    expect(res3.killedUserId).toBe(8);
    expect(res3.nextState.sheriffChecks[0]?.blocked).toBe(true);
    expect(res3.nextState.sheriffChecks[0]?.isScammer).toBe(false);
  });

  test('day vote resolution handles majority ban, tie, and skip majority + win conditions', () => {
    const cfg = normalizeMafiaConfig({});
    const gs = createEmptyMafiaGameState();

    // Majority votes out #2
    const pBan = [
      makePlayer(1, 1, 'scammer', { votedForUserId: 3 }),
      makePlayer(2, 2, 'don', { votedForUserId: 3 }),
      makePlayer(3, 3, 'citizen', { votedForUserId: 2 }),
      makePlayer(4, 4, 'sheriff', { votedForUserId: 2 }),
      makePlayer(5, 5, 'doctor', { votedForUserId: 2 }),
    ];
    const banRes = resolveMafiaDayVote(1, pBan, gs, cfg);
    expect(banRes.eliminatedUserId).toBe(2);

    // Tie -> nobody eliminated
    const pTie = [
      makePlayer(1, 1, 'scammer', { votedForUserId: 3 }),
      makePlayer(2, 2, 'citizen', { votedForUserId: 3 }),
      makePlayer(3, 3, 'sheriff', { votedForUserId: 1 }),
      makePlayer(4, 4, 'doctor', { votedForUserId: 1 }),
    ];
    expect(resolveMafiaDayVote(2, pTie, gs, cfg).eliminatedUserId).toBeNull();

    // Skip majority -> nobody eliminated
    const pSkip = [
      makePlayer(1, 1, 'scammer', { votedForUserId: 0 }),
      makePlayer(2, 2, 'citizen', { votedForUserId: 0 }),
      makePlayer(3, 3, 'sheriff', { votedForUserId: 0 }),
      makePlayer(4, 4, 'doctor', { votedForUserId: 1 }),
    ];
    expect(resolveMafiaDayVote(3, pSkip, gs, cfg).eliminatedUserId).toBeNull();

    // Win conditions
    expect(
      evaluateMafiaWinner([
        makePlayer(1, 1, 'scammer', { alive: false }),
        makePlayer(2, 2, 'citizen', { alive: true }),
        makePlayer(3, 3, 'sheriff', { alive: true }),
      ])
    ).toBe('town');
    expect(
      evaluateMafiaWinner([
        makePlayer(1, 1, 'scammer', { alive: true }),
        makePlayer(2, 2, 'don', { alive: true }),
        makePlayer(3, 3, 'citizen', { alive: true }),
        makePlayer(4, 4, 'doctor', { alive: true }),
      ])
    ).toBe('mafia');
    expect(
      evaluateMafiaWinner([
        makePlayer(1, 1, 'scammer', { alive: true }),
        makePlayer(2, 2, 'citizen', { alive: true }),
        makePlayer(3, 3, 'doctor', { alive: true }),
      ])
    ).toBe('');
  });

  test('buildSanitizedMafiaRoomView strictly isolates Mafia roles, Mafia chat, Ghost chat, and Sheriff checks', () => {
    const players: MafiaPlayerRow[] = [
      makePlayer(1, 1, 'don'),
      makePlayer(2, 2, 'scammer'),
      makePlayer(3, 3, 'sheriff'),
      makePlayer(4, 4, 'citizen'),
      makePlayer(5, 5, 'doctor', { alive: false }),
    ];
    const messages: MafiaMessageRow[] = [
      { id: 1, channel: 'system', userId: null, senderName: 'Host', avatar: '🎭', text: 'Night 1', createdAt: new Date().toISOString() },
      { id: 2, channel: 'public', userId: 4, senderName: 'Player4', avatar: '🤖', text: 'Hello town', createdAt: new Date().toISOString() },
      { id: 3, channel: 'mafia', userId: 1, senderName: 'Player1', avatar: '🤖', text: 'Secret hit #3', createdAt: new Date().toISOString() },
      { id: 4, channel: 'ghost', userId: 5, senderName: 'Player5', avatar: '🤖', text: 'RIP me', createdAt: new Date().toISOString() },
    ];
    const gs = createEmptyMafiaGameState();
    gs.nightActions = { mafiaVotes: { '1': 3 }, sheriffTarget: 2 };
    gs.sheriffChecks = [{ round: 1, targetUserId: 2, targetNick: 'Player2', isScammer: true, blocked: false }];

    const baseRoom = {
      id: 10,
      code: 'ABC123',
      title: 'Test Room',
      hostUserId: 1,
      isPublic: true,
      hasPassword: false,
      maxPlayers: 8,
      status: 'night' as const,
      roundNum: 2,
      phaseEndsAt: new Date(Date.now() + 20_000).toISOString(),
      winner: '' as const,
      config: normalizeMafiaConfig({ revealRoleOnDeath: true }),
      gameState: gs,
    };

    // 1. Living Citizen (#4): cannot see Mafia roles, Mafia chat, Ghost chat, or Sheriff checks
    const townView = buildSanitizedMafiaRoomView({ room: baseRoom, players, messages, viewerUserId: 4 });
    expect(townView.players.find((p) => p.userId === 1)?.role).toBeNull();
    expect(townView.players.find((p) => p.userId === 2)?.role).toBeNull();
    expect(townView.players.find((p) => p.userId === 3)?.role).toBeNull();
    expect(townView.players.find((p) => p.userId === 4)?.role).toBe('citizen');
    expect(townView.players.find((p) => p.userId === 5)?.role).toBe('doctor'); // dead & revealRoleOnDeath=true
    expect(townView.messages.some((m) => m.channel === 'mafia')).toBe(false);
    expect(townView.messages.some((m) => m.channel === 'ghost')).toBe(false);
    expect(townView.me.sheriffChecks.length).toBe(0);
    expect(townView.me.mafiaTeammateIds.length).toBe(0);
    expect(Object.keys(townView.me.mafiaTeamVotes).length).toBe(0);

    // 2. Living Scammer (#2): sees fellow Mafia (#1) and Mafia chat, NOT Ghost chat or Sheriff checks
    const mafiaView = buildSanitizedMafiaRoomView({ room: baseRoom, players, messages, viewerUserId: 2 });
    expect(mafiaView.players.find((p) => p.userId === 1)?.role).toBe('don');
    expect(mafiaView.players.find((p) => p.userId === 3)?.role).toBeNull();
    expect(mafiaView.messages.some((m) => m.channel === 'mafia')).toBe(true);
    expect(mafiaView.messages.some((m) => m.channel === 'ghost')).toBe(false);
    expect(mafiaView.me.mafiaTeammateIds).toEqual([1, 2]);
    expect(mafiaView.me.mafiaTeamVotes['1']).toBe(3);
    expect(mafiaView.me.sheriffChecks.length).toBe(0);

    // 3. Living Sheriff (#3): sees own sheriffChecks, NOT Mafia chat or Mafia roles
    const sheriffView = buildSanitizedMafiaRoomView({ room: baseRoom, players, messages, viewerUserId: 3 });
    expect(sheriffView.me.sheriffChecks.length).toBe(1);
    expect(sheriffView.messages.some((m) => m.channel === 'mafia')).toBe(false);

    // 4. Eliminated Doctor (#5): sees Ghost chat, still cannot see living Mafia roles or Mafia chat
    const ghostView = buildSanitizedMafiaRoomView({ room: baseRoom, players, messages, viewerUserId: 5 });
    expect(ghostView.messages.some((m) => m.channel === 'ghost')).toBe(true);
    expect(ghostView.messages.some((m) => m.channel === 'mafia')).toBe(false);
    expect(ghostView.players.find((p) => p.userId === 1)?.role).toBeNull();

    // 5. Finished match reveals all roles & channels
    const finishedView = buildSanitizedMafiaRoomView({
      room: { ...baseRoom, status: 'finished', winner: 'town' },
      players,
      messages,
      viewerUserId: 4,
    });
    expect(finishedView.players.every((p) => p.role !== null)).toBe(true);
    expect(finishedView.messages.some((m) => m.channel === 'mafia')).toBe(true);
    expect(finishedView.messages.some((m) => m.channel === 'ghost')).toBe(true);
  });

  test('parseMafiaInviteChatText parses valid invite messages and ignores normal messages', () => {
    const parsed = parseMafiaInviteChatText('[MAFIA_INVITE:K7X9P2] 🎭 Собираю Крипто-Мафию!');
    expect(parsed).toEqual({ code: 'K7X9P2', body: '🎭 Собираю Крипто-Мафию!' });
    expect(parseMafiaInviteChatText('Обычное сообщение в чат')).toBeNull();
    expect(parseMafiaInviteChatText('[MAFIA_INVITE:bad!] nope')).toBeNull();
  });

  test('normalizes Mafia stakes strictly to $0/$5/$25 and preserves potUsd across night resolution', () => {
    expect(normalizeMafiaEntryFee(0)).toBe(0);
    expect(normalizeMafiaEntryFee(5)).toBe(5);
    expect(normalizeMafiaEntryFee(25)).toBe(25);
    expect(normalizeMafiaEntryFee(100)).toBe(0);
    expect(normalizeMafiaEntryFee(-5)).toBe(0);
    expect(normalizeMafiaConfig({ entryFeeUsd: 25 }).entryFeeUsd).toBe(25);
    expect(normalizeMafiaConfig({ entryFeeUsd: 999 }).entryFeeUsd).toBe(0);

    const cfg = normalizeMafiaConfig({ entryFeeUsd: 5 });
    const players: MafiaPlayerRow[] = [
      makePlayer(1, 1, 'scammer'),
      makePlayer(2, 2, 'sheriff'),
      makePlayer(3, 3, 'doctor'),
      makePlayer(4, 4, 'citizen'),
      makePlayer(5, 5, 'citizen'),
    ];
    const gs = createEmptyMafiaGameState();
    gs.potUsd = 25;
    gs.payoutSettled = false;
    gs.nightActions = { mafiaVotes: { '1': 4 }, doctorTarget: 2, sheriffTarget: 1 };
    const nightRes = resolveMafiaNight(1, players, gs, cfg);
    expect(nightRes.nextState.potUsd).toBe(25);
    expect(nightRes.nextState.payoutSettled).toBe(false);
  });
});
