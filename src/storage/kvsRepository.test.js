/**
 * Unit tests for the KVS repository: idempotent upserts and defaults
 * (R-RE-1.3, R-RE-1.4, R-RE-7.3), run against an in-memory fake kvs.
 */
import { createKvsRepository } from './kvsRepository';

/** Minimal in-memory stand-in for the @forge/kvs client. */
function createFakeKvs() {
  const store = new Map();
  const kvs = {
    store,
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
    query: () => {
      let prefix = '';
      let max = Infinity;
      const builder = {
        where: (_field, condition) => {
          prefix = condition.prefix;
          return builder;
        },
        limit: (n) => {
          max = n;
          return builder;
        },
        getMany: async () => ({
          results: [...store.entries()]
            .filter(([key]) => key.startsWith(prefix))
            .slice(0, max)
            .map(([key, value]) => ({ key, value })),
        }),
      };
      return builder;
    },
  };
  return kvs;
}

const WhereConditions = { beginsWith: (prefix) => ({ prefix }) };

function setup() {
  const kvs = createFakeKvs();
  const repo = createKvsRepository({ kvs, WhereConditions });
  return { kvs, repo };
}

describe('kvsRepository', () => {
  test('saveRound applies defaults (LIVE, DRAFT, timestamps, sandbox=false)', async () => {
    const { repo } = setup();
    const saved = await repo.saveRound({ id: 'r1', issueKey: 'SYM-1' });
    expect(saved).toMatchObject({ id: 'r1', mode: 'LIVE', status: 'DRAFT', sandbox: false });
    expect(typeof saved.createdAt).toBe('string');
    expect(saved.updatedAt).toBe(saved.createdAt);
    expect(await repo.getRound('r1')).toEqual(saved);
  });

  test('saveRound keeps explicit status and createdAt, and is an upsert by id', async () => {
    const { repo, kvs } = setup();
    await repo.saveRound({ id: 'r1', status: 'OPEN', createdAt: '2024-01-01T00:00:00.000Z' });
    await repo.saveRound({ id: 'r1', status: 'CLOSED', createdAt: '2024-01-01T00:00:00.000Z' });
    expect(kvs.store.size).toBe(1);
    expect((await repo.getRound('r1')).status).toBe('CLOSED');
    expect((await repo.getRound('r1')).createdAt).toBe('2024-01-01T00:00:00.000Z');
  });

  test('getRound returns null for a missing round', async () => {
    const { repo } = setup();
    expect(await repo.getRound('missing')).toBeNull();
  });

  test('JUDGE rounds carry the sandbox marker and children copy it', async () => {
    const { repo } = setup();
    const round = await repo.saveRound({ id: 'j1', mode: 'JUDGE' });
    expect(round.sandbox).toBe(true);
    const [player] = await repo.savePlayers('j1', [{ id: 'p1' }]);
    const [question] = await repo.saveQuestions('j1', [{ id: 'q1' }]);
    const answer = await repo.saveAnswer({ roundId: 'j1', questionId: 'q1', playerId: 'p1', text: 'x' });
    const audit = await repo.appendAudit({ id: 'a1', roundId: 'j1', createdAt: 't', sandbox: true });
    expect([player.sandbox, question.sandbox, answer.sandbox, audit.sandbox]).toEqual([true, true, true, true]);
  });

  test('LIVE round children are not sandboxed', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'l1', mode: 'LIVE' });
    const [player] = await repo.savePlayers('l1', [{ id: 'p1' }]);
    const answer = await repo.saveAnswer({ roundId: 'l1', questionId: 'q1', playerId: 'p1', text: 'x' });
    expect(player.sandbox).toBe(false);
    expect(answer.sandbox).toBe(false);
  });

  test('savePlayers coerces simulated and done to booleans', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    const stored = await repo.savePlayers('r1', [
      { id: 'p1' },
      { id: 'p2', simulated: true, done: 1 },
    ]);
    expect(stored[0]).toMatchObject({ roundId: 'r1', simulated: false, done: false });
    expect(stored[1]).toMatchObject({ simulated: true, done: true });
    expect(await repo.getPlayers('r1')).toEqual(stored);
  });

  test('saveQuestions numbers positions from 1 unless given', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    const stored = await repo.saveQuestions('r1', [{ id: 'q1' }, { id: 'q2', position: 9 }, { id: 'q3' }]);
    expect(stored.map((q) => q.position)).toEqual([1, 9, 3]);
  });

  test('saveAnswer twice for the same player+question yields one record', async () => {
    const { repo, kvs } = setup();
    await repo.saveRound({ id: 'r1' });
    const key = { roundId: 'r1', questionId: 'q1', playerId: 'p1' };
    const first = await repo.saveAnswer({ ...key, text: 'first' });
    const second = await repo.saveAnswer({ ...key, text: 'second', submittedAt: first.submittedAt });

    expect(second.id).toBe(first.id);
    expect(second.id).toBe('r1:q1:p1');
    const answerKeys = [...kvs.store.keys()].filter((k) => k.startsWith('answer#'));
    expect(answerKeys).toHaveLength(1);
    expect((await repo.getAnswer('r1', 'q1', 'p1')).text).toBe('second');
  });

  test('different players or questions produce distinct records', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    await repo.saveAnswer({ roundId: 'r1', questionId: 'q1', playerId: 'p1', text: 'a' });
    await repo.saveAnswer({ roundId: 'r1', questionId: 'q1', playerId: 'p2', text: 'b' });
    await repo.saveAnswer({ roundId: 'r1', questionId: 'q2', playerId: 'p1', text: 'c' });
    const all = await repo.getAnswers('r1', [{ id: 'q1' }, { id: 'q2' }], [{ id: 'p1' }, { id: 'p2' }]);
    expect(all).toHaveLength(3);
  });

  test('appendAudit retry with the same id and createdAt does not duplicate', async () => {
    const { repo, kvs } = setup();
    const entry = { id: 'a1', roundId: 'r1', action: 'X', createdAt: '2024-01-01T00:00:00.000Z' };
    await repo.appendAudit(entry);
    await repo.appendAudit(entry);
    expect([...kvs.store.keys()].filter((k) => k.startsWith('audit#'))).toHaveLength(1);
    expect(await repo.listAudit('r1')).toHaveLength(1);
  });

  test('appendAudit with a different createdAt creates a second record (why callers must reuse it)', async () => {
    const { repo } = setup();
    await repo.appendAudit({ id: 'a1', roundId: 'r1', createdAt: '2024-01-01T00:00:00.000Z' });
    await repo.appendAudit({ id: 'a1', roundId: 'r1', createdAt: '2024-01-01T00:00:01.000Z' });
    expect(await repo.listAudit('r1')).toHaveLength(2);
  });

  test('listAudit returns oldest first and only that round', async () => {
    const { repo } = setup();
    await repo.appendAudit({ id: 'b', roundId: 'r1', createdAt: '2024-01-02T00:00:00.000Z' });
    await repo.appendAudit({ id: 'a', roundId: 'r1', createdAt: '2024-01-01T00:00:00.000Z' });
    await repo.appendAudit({ id: 'c', roundId: 'r2', createdAt: '2024-01-01T00:00:00.000Z' });
    const list = await repo.listAudit('r1');
    expect(list.map((e) => e.id)).toEqual(['a', 'b']);
  });

  test('active round index round-trips and is keyed by mode', async () => {
    const { repo } = setup();
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');
    await repo.setActiveRoundId('JUDGE', 'SYM-1', 'j1');
    expect(await repo.getActiveRoundId('LIVE', 'SYM-1')).toBe('r1');
    expect(await repo.getActiveRoundId('JUDGE', 'SYM-1')).toBe('j1');
    expect(await repo.getActiveRoundId('LIVE', 'SYM-2')).toBeNull();
  });
});
