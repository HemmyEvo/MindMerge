import { redactRoundForViewer } from './privacy';

// Two real players plus one simulated player.
const players = [
  { id: 'p1', accountId: 'acc-1', role: 'PM', done: true },
  { id: 'p2', accountId: 'acc-2', role: 'DEV', done: true },
  { id: 'p3', accountId: 'sim:QA', role: 'QA', done: false, simulated: true },
];
const answers = [
  { id: 'r:q1:p1', roundId: 'r', questionId: 'q1', playerId: 'p1', text: 'MINE', submittedAt: 't', extra: 'x' },
  { id: 'r:q1:p2', roundId: 'r', questionId: 'q1', playerId: 'p2', text: 'SECRET-DEV', submittedAt: 't' },
];

describe('redactRoundForViewer', () => {
  test.each(['DRAFT', 'OPEN', 'CLOSED'])('%s: only the viewer own answers, no foreign text', (status) => {
    const out = redactRoundForViewer({ id: 'r', status }, answers, 'acc-1', players);
    expect(out.answers.map((a) => a.playerId)).toEqual(['p1']);
    expect(out.answersRevealed).toBe(false);
    const json = JSON.stringify(out);
    expect(json).not.toContain('SECRET-DEV');
    expect(json).not.toContain('acc-2');
    expect(json).not.toContain('sim:QA');
    expect(json).not.toContain('"extra"');
    expect(out.players).toEqual([
      { playerId: 'p1', role: 'PM', done: true },
      { playerId: 'p2', role: 'DEV', done: true },
      { playerId: 'p3', role: 'QA', done: false, simulated: true },
    ]);
  });

  test.each(['REVEALED', 'RESOLVING', 'DONE'])('%s: all answers returned', (status) => {
    const out = redactRoundForViewer({ id: 'r', status }, answers, 'acc-1', players);
    expect(out.answers).toHaveLength(2);
    expect(out.answersRevealed).toBe(true);
  });

  test('fails closed without a viewer or players, and does not mutate inputs', () => {
    const frozen = Object.freeze(answers.map((a) => Object.freeze({ ...a })));
    expect(redactRoundForViewer({ id: 'r', status: 'OPEN' }, frozen, undefined, players).answers).toEqual([]);
    expect(redactRoundForViewer({ id: 'r', status: 'OPEN' }, frozen, 'acc-1').answers).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Task 4.2: property-style exhaustive blindness test (R-RE-4.6).
// No new dependency: a tiny seeded PRNG makes the generated rounds
// deterministic, so any failure is reproducible from the seed.
// ---------------------------------------------------------------------------

// mulberry32: small, well-known seeded PRNG returning floats in [0, 1).
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROLES = ['PM', 'DEV', 'QA', 'AI', 'DEV'];

/**
 * Builds a random round fixture. Every id, account id and answer text is
 * unique and delimited, so one value is never a substring of another
 * (for example "acct_1" inside "acct_10").
 */
function buildFixture(seed) {
  const rng = makeRng(seed);
  const int = (min, max) => min + Math.floor(rng() * (max - min + 1));

  const playerCount = int(2, 5);
  const questionCount = int(1, 5);
  const realCount = int(1, playerCount);

  const players = [];
  for (let i = 0; i < playerCount; i += 1) {
    const simulated = i >= realCount;
    players.push({
      id: `pl_${seed}_${i}_end`,
      accountId: simulated ? `sim:${ROLES[i]}` : `acct_${seed}_${i}_end`,
      role: ROLES[i],
      done: rng() > 0.5,
      ...(simulated ? { simulated: true } : {}),
      // Unknown stored field that must never be copied to the output.
      secretPlayerField: `PLAYERX_${seed}_${i}_end`,
    });
  }

  // A real player may own a second row (e.g. human DEV plus AI role).
  // It reuses the first real player's account id.
  if (rng() > 0.5) {
    players.push({
      id: `pl_${seed}_dup_end`,
      accountId: players[0].accountId,
      role: 'AI',
      done: true,
      secretPlayerField: `PLAYERX_${seed}_dup_end`,
    });
  }

  const answers = [];
  players.forEach((p) => {
    for (let q = 0; q < questionCount; q += 1) {
      if (rng() < 0.2) continue; // some questions stay unanswered
      answers.push({
        id: `ans_${p.id}_${q}`,
        roundId: `round_${seed}`,
        questionId: `q_${q}`,
        playerId: p.id,
        text: `SENTINEL_${p.id}_${q}_END`,
        submittedAt: '2024-01-01T00:00:00.000Z',
        // Unknown stored fields that must never be copied to the output.
        sandbox: true,
        secretAnswerField: `ANSX_${p.id}_${q}_END`,
      });
    }
  });

  return { players, answers, roundId: `round_${seed}` };
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const HIDDEN_STATUSES = ['DRAFT', 'OPEN', 'CLOSED'];
const REVEALED_ONES = ['REVEALED', 'RESOLVING', 'DONE'];

describe('redactRoundForViewer blindness (exhaustive, seeded)', () => {
  test.each(HIDDEN_STATUSES)('%s: no foreign sentinel or accountId for any viewer', (status) => {
    SEEDS.forEach((seed) => {
      const { players: ps, answers: as, roundId } = buildFixture(seed);
      const realAccounts = [...new Set(ps.filter((p) => !p.simulated).map((p) => p.accountId))];
      const viewers = [...realAccounts, 'outsider_acct_zz', undefined, '', null];

      viewers.forEach((viewer) => {
        const out = redactRoundForViewer({ id: roundId, status }, as, viewer, ps);
        const json = JSON.stringify(out);

        // Rows the viewer legitimately owns (never simulated ones).
        const ownIds = new Set(
          viewer ? ps.filter((p) => !p.simulated && p.accountId === viewer).map((p) => p.id) : []
        );

        // 1. Returned answers are exactly the viewer's own answers.
        const expectedOwn = as.filter((a) => ownIds.has(a.playerId)).map((a) => a.id);
        expect(out.answers.map((a) => a.id).sort()).toEqual(expectedOwn.sort());
        expect(out.answersRevealed).toBe(false);

        // 2. No foreign sentinel, no foreign accountId in the serialised output.
        as.filter((a) => !ownIds.has(a.playerId)).forEach((a) => {
          expect(json).not.toContain(a.text);
        });
        ps.filter((p) => p.accountId !== viewer).forEach((p) => {
          expect(json).not.toContain(p.accountId);
        });

        // 3. Unknown stored fields never appear (whitelist behaviour).
        expect(json).not.toContain('ANSX_');
        expect(json).not.toContain('PLAYERX_');
        expect(json).not.toContain('secretAnswerField');
        expect(json).not.toContain('"sandbox"');

        // 4. All own sentinels are present.
        as.filter((a) => ownIds.has(a.playerId)).forEach((a) => {
          expect(json).toContain(a.text);
        });
      });
    });
  });

  test('outsider and missing viewers get zero answers', () => {
    SEEDS.forEach((seed) => {
      const { players: ps, answers: as, roundId } = buildFixture(seed);
      [undefined, null, '', 'outsider_acct_zz'].forEach((viewer) => {
        const out = redactRoundForViewer({ id: roundId, status: 'OPEN' }, as, viewer, ps);
        expect(out.answers).toEqual([]);
      });
    });
  });

  test('a viewer owning two player rows sees both own sets', () => {
    let checked = 0;
    SEEDS.forEach((seed) => {
      const { players: ps, answers: as, roundId } = buildFixture(seed);
      const dup = ps.find((p) => p.id.endsWith('_dup_end'));
      if (!dup) return;
      checked += 1;
      const out = redactRoundForViewer({ id: roundId, status: 'OPEN' }, as, dup.accountId, ps);
      const seenPlayers = new Set(out.answers.map((a) => a.playerId));
      expect(seenPlayers.has(dup.id)).toBe(as.some((a) => a.playerId === dup.id));
      expect(seenPlayers.has(ps[0].id)).toBe(as.some((a) => a.playerId === ps[0].id));
    });
    expect(checked).toBeGreaterThan(0);
  });

  test('simulated players never match a real account', () => {
    SEEDS.forEach((seed) => {
      const { players: ps, answers: as, roundId } = buildFixture(seed);
      ps.filter((p) => p.simulated).forEach((sim) => {
        // Even a viewer that claims the simulated account id sees nothing.
        const out = redactRoundForViewer({ id: roundId, status: 'OPEN' }, as, sim.accountId, ps);
        expect(out.answers).toEqual([]);
        expect(JSON.stringify(out)).not.toContain(sim.accountId);
      });
    });
  });

  test.each(REVEALED_ONES)('%s: all answers returned for every viewer, unknown fields stripped', (status) => {
    SEEDS.forEach((seed) => {
      const { players: ps, answers: as, roundId } = buildFixture(seed);
      [ps[0].accountId, 'outsider_acct_zz', undefined].forEach((viewer) => {
        const out = redactRoundForViewer({ id: roundId, status }, as, viewer, ps);
        expect(out.answersRevealed).toBe(true);
        expect(out.answers.map((a) => a.id).sort()).toEqual(as.map((a) => a.id).sort());
        const json = JSON.stringify(out);
        as.forEach((a) => expect(json).toContain(a.text));
        expect(json).not.toContain('ANSX_');
        expect(json).not.toContain('PLAYERX_');
        // Account ids are never exposed, even after reveal.
        ps.forEach((p) => expect(json).not.toContain(p.accountId));
      });
    });
  });

  test('inputs are not mutated', () => {
    const { players: ps, answers: as, roundId } = buildFixture(7);
    const before = JSON.stringify({ ps, as });
    redactRoundForViewer({ id: roundId, status: 'OPEN' }, as, ps[0].accountId, ps);
    expect(JSON.stringify({ ps, as })).toBe(before);
  });
});
