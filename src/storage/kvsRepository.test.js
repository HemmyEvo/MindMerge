/**
 * Unit tests for the KVS repository: idempotent upserts and defaults
 * (R-RE-1.3, R-RE-1.4, R-RE-7.3), run against an in-memory fake kvs.
 */
import { createKvsRepository } from './kvsRepository';
import { toClientComparison } from './comparisonRecords';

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

  test('listActiveRounds returns only the project and mode asked for', async () => {
    const { repo } = setup();
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');
    await repo.setActiveRoundId('LIVE', 'SYM-12', 'r2');
    await repo.setActiveRoundId('LIVE', 'SYM2-1', 'r3'); // different project, similar prefix
    await repo.setActiveRoundId('JUDGE', 'SYM-3', 'j1'); // other mode
    const list = await repo.listActiveRounds('LIVE', 'SYM');
    expect(list).toEqual([
      { issueKey: 'SYM-1', roundId: 'r1' },
      { issueKey: 'SYM-12', roundId: 'r2' },
    ]);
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

describe('kvsRepository comparison engine records (R-CE-1.3)', () => {
  const base = {
    roundId: 'r1',
    questionId: 'q1',
    aiVerdict: 'DIFFERENT',
    reason: 'Outcomes differ',
    groups: [{ outcome: 'Refund', labels: ['A'] }, { outcome: 'Reject', labels: ['B'] }],
    labelMap: { A: 'p1', B: 'p2' },
    templateVersion: 'v1',
  };

  test('saveComparison uses the deterministic id and round-trips', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    const saved = await repo.saveComparison(base);
    expect(saved).toMatchObject({ id: 'r1:q1', verdict: 'DIFFERENT', fallback: false, overriddenBy: null });
    expect(await repo.getComparison('r1', 'q1')).toEqual(saved);
    expect(await repo.getComparison('r1', 'missing')).toBeNull();
  });

  test('saving the same comparison twice yields one record (retry-safe)', async () => {
    const { repo, kvs } = setup();
    await repo.saveRound({ id: 'r1' });
    await repo.saveComparison(base);
    await repo.saveComparison({ ...base, reason: 'Retried' });
    expect([...kvs.store.keys()].filter((k) => k.startsWith('comparison#'))).toHaveLength(1);
    expect((await repo.getComparison('r1', 'q1')).reason).toBe('Retried');
  });

  test('listComparisons returns one record per question of the round', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    await repo.saveQuestions('r1', [{ id: 'q1' }, { id: 'q2' }]);
    await repo.saveComparison(base);
    expect(await repo.listComparisons('r1')).toHaveLength(1);
    await repo.saveComparison({ ...base, questionId: 'q2' });
    expect((await repo.listComparisons('r1')).map((c) => c.id)).toEqual(['r1:q1', 'r1:q2']);
  });

  test('toClientComparison never exposes labelMap', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    const saved = await repo.saveComparison(base);
    expect(saved.labelMap).toEqual({ A: 'p1', B: 'p2' });
    const client = toClientComparison(saved);
    expect(client).not.toHaveProperty('labelMap');
    expect(JSON.stringify(client)).not.toContain('p1');
    expect(toClientComparison(null)).toBeNull();
  });

  test('saveDecision is an idempotent upsert and lists per round', async () => {
    const { repo, kvs } = setup();
    await repo.saveRound({ id: 'r1' });
    await repo.saveQuestions('r1', [{ id: 'q1' }]);
    await repo.saveDecision({ roundId: 'r1', questionId: 'q1', chosenAnswerId: 'r1:q1:p1' });
    const second = await repo.saveDecision({ roundId: 'r1', questionId: 'q1', customText: 'Own text' });
    expect(second).toMatchObject({ id: 'r1:q1', chosenAnswerId: null, customText: 'Own text' });
    expect([...kvs.store.keys()].filter((k) => k.startsWith('decision#'))).toHaveLength(1);
    expect(await repo.getDecision('r1', 'q1')).toEqual(second);
    expect(await repo.listDecisions('r1')).toEqual([second]);
  });

  test('saveExamples assigns deterministic ids and replaces the list', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'r1' });
    const examples = [
      { questionId: 'q1', position: 1, given: 'g', when: 'w', then: 't', origin: 'AI' },
      { questionId: 'q1', position: 2, given: 'g2', when: 'w2', then: 't2', origin: 'PM' },
    ];
    const first = await repo.saveExamples('r1', examples);
    expect(first.map((e) => e.id)).toEqual(['r1:q1:1', 'r1:q1:2']);
    const again = await repo.saveExamples('r1', examples.slice(0, 1));
    expect(again.map((e) => e.id)).toEqual(['r1:q1:1']);
    expect(await repo.listExamples('r1')).toEqual(again);
    expect(await repo.listExamples('empty')).toEqual([]);
  });

  test('records of JUDGE rounds carry the sandbox marker', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'j1', mode: 'JUDGE' });
    const c = await repo.saveComparison({ ...base, roundId: 'j1' });
    const d = await repo.saveDecision({ roundId: 'j1', questionId: 'q1' });
    const [e] = await repo.saveExamples('j1', [{ questionId: 'q1', position: 1, origin: 'AI' }]);
    expect([c.sandbox, d.sandbox, e.sandbox]).toEqual([true, true, true]);
  });
});

describe('kvsRepository.findActiveLiveRound (R-MCP-2.7)', () => {
  test('returns the LIVE round for an issue while it is not DONE', async () => {
    const { repo } = setup();
    for (const status of ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING']) {
      await repo.saveRound({ id: `live-${status}`, issueKey: 'SYM-1', mode: 'LIVE', status });
      await repo.setActiveRoundId('LIVE', 'SYM-1', `live-${status}`);
      expect((await repo.findActiveLiveRound('SYM-1')).id).toBe(`live-${status}`);
    }
  });

  test('returns null when there is no round, or the round is DONE', async () => {
    const { repo } = setup();
    expect(await repo.findActiveLiveRound('SYM-1')).toBeNull();
    await repo.saveRound({ id: 'r1', issueKey: 'SYM-1', mode: 'LIVE', status: 'DONE' });
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');
    expect(await repo.findActiveLiveRound('SYM-1')).toBeNull();
  });

  test('never returns a JUDGE round, even if the LIVE index wrongly points at one', async () => {
    const { repo } = setup();
    await repo.saveRound({ id: 'j1', issueKey: 'SYM-1', mode: 'JUDGE', status: 'OPEN' });
    await repo.setActiveRoundId('JUDGE', 'SYM-1', 'j1');
    expect(await repo.findActiveLiveRound('SYM-1')).toBeNull();
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'j1');
    expect(await repo.findActiveLiveRound('SYM-1')).toBeNull();
  });
});

describe('kvsRepository MCP connection (global-page-improvements R8)', () => {
  test('getMcpConnection returns null when absent', async () => {
    const { repo } = setup();
    expect(await repo.getMcpConnection('acc-1')).toBeNull();
  });

  test('saveMcpConnection upserts under mcp-connection#<accountId>', async () => {
    const { kvs, repo } = setup();
    const record = { accountId: 'acc-1', firstCallAt: '2025-01-01T00:00:00.000Z', lastCallAt: '2025-01-01T00:00:00.000Z' };
    await repo.saveMcpConnection(record);
    expect(await kvs.get('mcp-connection#acc-1')).toEqual(record);
    await repo.saveMcpConnection({ ...record, lastCallAt: '2025-01-02T00:00:00.000Z' });
    expect((await repo.getMcpConnection('acc-1')).lastCallAt).toBe('2025-01-02T00:00:00.000Z');
    expect(await repo.getMcpConnection('acc-2')).toBeNull();
  });
});
