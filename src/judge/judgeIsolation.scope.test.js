// Task 3.4: LIVE queries exclude JUDGE rounds, and a Judge round is visible
// only to its owner. (R-JM-6.3)
jest.mock(
  '@forge/api',
  () => ({
    __esModule: true,
    default: { asUser: jest.fn(), asApp: jest.fn(), fetch: jest.fn() },
    asUser: jest.fn(),
    asApp: jest.fn(),
    fetch: jest.fn(),
    route: (s, ...v) => s.reduce((acc, part, i) => acc + part + (v[i] ?? ''), ''),
    storage: {},
  }),
  { virtual: true }
);
jest.mock('@forge/events', () => ({ Queue: class { push() {} } }), { virtual: true });

import { createJudgeService } from '../services/judgeService';
import { createRoundService } from '../services/roundService';
import { createKvsRepository } from '../storage/kvsRepository';

/** In-memory kvs with prefix query, limit and cursor paging (same shape as kvsRepository.listAll.test.js). */
function createFakeKvs() {
  const store = new Map();
  return {
    kvs: {
      get: async (key) => store.get(key),
      set: async (key, value) => void store.set(key, value),
      query: () => {
        let prefix = '';
        let max = 10;
        let after;
        const builder = {
          where: (_field, condition) => {
            prefix = condition.prefix;
            return builder;
          },
          limit: (n) => {
            max = n;
            return builder;
          },
          cursor: (c) => {
            after = c;
            return builder;
          },
          getMany: async () => {
            let matching = [...store.entries()].filter(([k]) => k.startsWith(prefix));
            if (after !== undefined) matching = matching.slice(matching.findIndex(([k]) => k === after) + 1);
            const page = matching.slice(0, max);
            const result = { results: page.map(([key, value]) => ({ key, value })) };
            if (matching.length > max) result.nextCursor = page[page.length - 1][0];
            return result;
          },
        };
        return builder;
      },
    },
    WhereConditions: { beginsWith: (prefix) => ({ prefix }) },
  };
}

function setup() {
  const repo = createKvsRepository(createFakeKvs());
  const now = () => '2025-01-01T00:00:00.000Z';
  const audit = async () => {};
  const judge = createJudgeService({ repo, audit, now });
  const rounds = createRoundService({
    repo,
    getContext: async () => ({}),
    computeRisk: () => ({}),
    enqueue: async () => {},
    audit,
    now,
    newId: () => 'id',
  });
  return { repo, judge, rounds };
}

/** A real LIVE round the viewer belongs to, so the lists are not trivially empty. */
async function seedLiveRound(repo, accountId) {
  await repo.saveRound({
    id: 'live-1',
    issueKey: 'SYM-1',
    mode: 'LIVE',
    status: 'OPEN',
    pmAccountId: accountId,
    updatedAt: '2025-01-01T00:00:00.000Z',
  });
  await repo.savePlayers('live-1', []);
  await repo.setActiveRoundId('LIVE', 'SYM-1', 'live-1');
}

describe('Judge rounds never appear in LIVE queries', () => {
  test('repository and service lists return only the LIVE round', async () => {
    const { repo, judge, rounds } = setup();
    await seedLiveRound(repo, 'u1');
    const { roundId } = await judge.startJudgeRound({ accountId: 'u1' });

    const listed = await repo.listActiveRounds('LIVE', 'SYM');
    expect(listed.map((e) => e.roundId)).toEqual(['live-1']);
    const all = await repo.listAllActiveRounds('LIVE');
    expect(all.entries.map((e) => e.roundId)).toEqual(['live-1']);

    const mine = await rounds.listMyRounds({ projectKey: 'SYM', accountId: 'u1' });
    expect(mine.rounds.map((r) => r.issueKey)).toEqual(['SYM-1']);
    const allMine = await rounds.listAllMyRounds({ accountId: 'u1' });
    expect(allMine.rounds.map((r) => r.issueKey)).toEqual(['SYM-1']);

    expect(JSON.stringify([listed, all, mine, allMine])).not.toContain(roundId);
    expect(JSON.stringify([mine, allMine])).not.toContain('JUDGE');
    expect(await repo.listActiveRounds('LIVE', 'JUDGE')).toEqual([]);
  });

  test('service lists skip a Judge round even if it were wrongly indexed as LIVE', async () => {
    const { repo, judge, rounds } = setup();
    const { roundId } = await judge.startJudgeRound({ accountId: 'u1' });
    await repo.setActiveRoundId('LIVE', 'JUDGE-SAMPLE', roundId);

    const mine = await rounds.listMyRounds({ projectKey: 'JUDGE', accountId: 'u1' });
    expect(mine.rounds).toEqual([]);
    const allMine = await rounds.listAllMyRounds({ accountId: 'u1' });
    expect(allMine.rounds).toEqual([]);
    expect(await repo.findActiveLiveRound('JUDGE-SAMPLE')).toBeNull();
  });
});

describe('Judge rounds are viewer-scoped', () => {
  test('another account gets FORBIDDEN, the owner can read it', async () => {
    const { judge, rounds } = setup();
    const { roundId } = await judge.startJudgeRound({ accountId: 'owner' });
    expect(roundId).toBe('judge:owner');

    await judge.startJudgeRound({ accountId: 'other' }); // other has their own round
    await expect(
      rounds.getRoundState({ roundId, mode: 'JUDGE', accountId: 'other' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const state = await rounds.getRoundState({ roundId, mode: 'JUDGE', accountId: 'owner' });
    expect(state.round).toBeTruthy();
  });
});
