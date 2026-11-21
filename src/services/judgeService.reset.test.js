// Task 2.8 / 3.7: resetJudgeRound deletes the old sandbox round and starts a fresh one.
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn(async () => 'job') })) }));

import { createJudgeService } from './judgeService';
import { createRoundService } from './roundService';
import { createKvsRepository } from '../storage/kvsRepository';
import { SCRIPTED_QUESTIONS } from '../judge/scriptedQuestions';
import { createAnswerComparisonWorker } from '../workers/answerComparisonConsumer';
import { writeAudit } from './audit';

/** In-memory kvs with delete and prefix query with cursor paging. */
function createFakeKvs() {
  const store = new Map();
  return {
    store,
    kvs: {
      get: async (key) => store.get(key),
      set: async (key, value) => void store.set(key, value),
      delete: async (key) => void store.delete(key),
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
  const fake = createFakeKvs();
  const repo = createKvsRepository(fake);
  const clock = { ms: Date.parse('2025-01-01T00:00:00.000Z') };
  // Each call moves the clock so audit keys (which include the time) stay distinct.
  const now = () => new Date((clock.ms += 1000)).toISOString();
  const runTask = jest.fn(() => {
    throw new Error('AI must not be called');
  });
  const audit = (entry) => writeAudit(entry, { repo });
  const worker = createAnswerComparisonWorker({ getRepo: () => repo, runTask, audit, now, log: () => {} });
  const roundService = createRoundService({
    repo,
    enqueue: jest.fn(async () => 'job'),
    audit,
    now,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  });
  const service = createJudgeService({ repo, audit, now, roundService, processComparison: worker.process });
  return { service, repo, store: fake.store };
}

const picks = () => SCRIPTED_QUESTIONS.map((q) => ({ questionId: q.id, pickKey: q.picks[0].pickKey }));

describe('resetJudgeRound', () => {
  test('after answers and reveal, reset gives a fresh OPEN round with only fresh keys', async () => {
    const { service, repo, store } = setup();
    await service.startJudgeRound({ accountId: 'u1' });
    await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: picks() });
    expect((await repo.getRound('judge:u1')).status).toBe('REVEALED');

    // Keys that only exist because the viewer played: their answers and the comparisons.
    const played = [...store.keys()].filter(
      (k) => k.startsWith('comparison#') || (k.startsWith('answer#') && k.includes('#judge:u1:u1:'))
    );
    expect(played.length).toBeGreaterThan(0);
    const oldAuditKeys = [...store.keys()].filter((k) => k.startsWith('audit#judge:u1#'));
    expect(oldAuditKeys.length).toBeGreaterThan(0);

    const result = await service.resetJudgeRound({ accountId: 'u1' });
    expect(result).toMatchObject({ roundId: 'judge:u1', status: 'OPEN', reused: false });

    for (const key of [...played, ...oldAuditKeys]) expect(store.has(key)).toBe(false);
    expect(await repo.listComparisons('judge:u1')).toEqual([]);
    expect([...store.keys()].filter((k) => k.startsWith('answer#'))).toHaveLength(12);
    expect([...store.keys()].some((k) => k.startsWith('decision#'))).toBe(false);

    // Only the new start and reset audit rows remain.
    const rows = await repo.listAudit('judge:u1');
    expect(rows.map((e) => e.action).sort()).toEqual(['JUDGE_ROUND_RESET', 'JUDGE_ROUND_STARTED']);
    // Task 3.7: every audit row of a Judge round is tagged sandbox.
    for (const row of rows) expect(row.sandbox).toBe(true);
  });

  test('audit rows written while playing (submit, close, reveal) are sandbox-tagged', async () => {
    const { service, repo } = setup();
    await service.startJudgeRound({ accountId: 'u1' });
    await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: picks() });

    const rows = await repo.listAudit('judge:u1');
    const actions = rows.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['ANSWER_SUBMITTED', 'ROUND_STATUS_CHANGED']));
    for (const row of rows) expect(row.sandbox).toBe(true);
  });

  test('a LIVE round and another viewer Judge round are untouched', async () => {
    const { service, repo, store } = setup();
    await repo.saveRound({ id: 'live-1', issueKey: 'SYM-1', mode: 'LIVE', status: 'OPEN', pmAccountId: 'u1' });
    await repo.savePlayers('live-1', [{ id: 'live-1:u1:PM', accountId: 'u1', role: 'PM' }]);
    await service.startJudgeRound({ accountId: 'other' });
    const snapshot = () =>
      JSON.stringify([...store.entries()].filter(([k]) => k.includes('live-1') || k.includes('judge:other')));
    const before = snapshot();

    await service.startJudgeRound({ accountId: 'u1' });
    await service.resetJudgeRound({ accountId: 'u1' });

    expect(snapshot()).toBe(before);
    expect(await repo.getJudgeRoundId('other')).toBe('judge:other');
  });

  test('reset with no existing round just starts one', async () => {
    const { service } = setup();
    await expect(service.resetJudgeRound({ accountId: 'fresh' })).resolves.toMatchObject({
      status: 'OPEN',
      reused: false,
    });
  });
});

describe('deleteJudgeRound', () => {
  test('rejects a LIVE round and leaves it in place', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'live-1', issueKey: 'SYM-1', mode: 'LIVE', status: 'OPEN', pmAccountId: 'u1' });
    await expect(repo.deleteJudgeRound('live-1')).rejects.toThrow(/only JUDGE/);
    expect(await repo.getRound('live-1')).toBeTruthy();
  });

  test('rejects a missing round', async () => {
    const { repo } = setup();
    await expect(repo.deleteJudgeRound('judge:nope')).rejects.toThrow(/not found/);
  });
});
