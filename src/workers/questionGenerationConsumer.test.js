/**
 * Minimal tests for the question generation worker (task 2.3).
 * Fakes only: no Forge runtime, no network. Fuller coverage is task 2.7.
 */
import { createQuestionGenerationWorker, questionId } from './questionGenerationConsumer';

const context = {
  story: { key: 'KAN-1', summary: 'Pay', text: 'Pay with wallet', acceptanceCriteria: '', source_ref: 'KAN-1' },
  pages: [],
  pastBugs: [],
  source_ref: 'KAN-1',
};

function build({ round, aiResult }) {
  const store = {
    round: round === undefined ? { id: 'r1', status: 'DRAFT', context, risk: { level: 'LOW', flags: [] } } : round,
    questions: [],
  };
  const repo = {
    getRound: async () => store.round,
    saveRound: async (r) => { store.round = r; return r; },
    getQuestions: async () => store.questions,
    saveQuestions: async (_id, q) => { store.questions = q; return q; },
  };
  const runTask = jest.fn(async () => aiResult);
  // Fake audit: records entries so tests can assert on them (task 2.4).
  const audit = jest.fn(async () => {});
  const worker = createQuestionGenerationWorker({ getRepo: () => repo, runTask, audit, now: () => 't', log: () => {} });
  return { worker, runTask, store, audit };
}

const aiQuestion = (n, refs = ['KAN-1']) => ({ text: `What happens if case number ${n} occurs?`, why_asked: 'why', source_refs: refs });
const okMeta = { fallback: false };

describe('questionGenerationConsumer', () => {
  test('exits when the round is missing or not DRAFT', async () => {
    expect((await build({ round: null, aiResult: {} }).worker.process({ roundId: 'r1' })).reason).toBe('round-not-found');
    const open = build({ round: { id: 'r1', status: 'OPEN' }, aiResult: {} });
    expect((await open.worker.process({ roundId: 'r1' })).reason).toBe('not-draft');
    expect(open.runTask).not.toHaveBeenCalled();
  });

  test('skips JUDGE rounds: no AI call, no save, no audit (R-QW-2.10)', async () => {
    // A DRAFT sandbox round that would otherwise be processed normally.
    const judgeRound = { id: 'r1', status: 'DRAFT', mode: 'JUDGE', context, risk: { level: 'LOW', flags: [] } };
    const { worker, runTask, store, audit } = build({ round: judgeRound, aiResult: {} });

    const result = await worker.process({ roundId: 'r1' });

    expect(result).toEqual({ status: 'skipped', reason: 'judge-mode' });
    expect(runTask).not.toHaveBeenCalled(); // no AI call
    expect(store.questions).toEqual([]); // nothing saved
    expect(store.round.current_generation).toBeUndefined(); // round untouched
    expect(audit).not.toHaveBeenCalled(); // no audit record
  });

  test('saves grounded AI questions with deterministic ids and is idempotent', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, runTask, store } = build({ aiResult });

    const first = await worker.process({ roundId: 'r1' });
    expect(first).toMatchObject({ status: 'generated', origin: 'AI', count: 3, generation: 1 });
    expect(store.questions.map((q) => q.id)).toEqual([questionId('r1', 1, 1), questionId('r1', 1, 2), questionId('r1', 1, 3)]);
    expect(store.round.current_generation).toBe(1);

    const second = await worker.process({ roundId: 'r1' });
    expect(second.reason).toBe('already-generated');
    expect(runTask).toHaveBeenCalledTimes(1);
    expect(store.questions).toHaveLength(3);
  });

  test('a PM-added question of the same generation does not count as "already generated"', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, store, runTask } = build({ aiResult });
    // PM regenerated (generation 2), then added a question before the worker ran.
    store.round.current_generation = 2;
    store.questions = [
      { id: 'r1:g2:pm-n1', position: 1, text: 'PM wrote this one?', origin: 'PM', generation: 2 },
    ];

    const result = await worker.process({ roundId: 'r1', generation: 2 });

    expect(result).toMatchObject({ status: 'generated', generation: 2, origin: 'AI', count: 3 });
    expect(runTask).toHaveBeenCalledTimes(1);
  });

  test('uses checklist questions when fewer than 3 survive grounding', async () => {
    const aiResult = {
      data: { questions: [aiQuestion(1), aiQuestion(2, ['FAKE-9']), aiQuestion(3, ['FAKE-8'])] },
      meta: okMeta,
    };
    const { worker, store } = build({ aiResult });
    const result = await worker.process({ roundId: 'r1' });
    expect(result.origin).toBe('CHECKLIST');
    expect(store.questions.every((q) => q.origin === 'CHECKLIST')).toBe(true);
  });

  test('uses checklist questions when the gateway fell back', async () => {
    const { worker } = build({ aiResult: { data: { questions: [] }, meta: { fallback: true } } });
    expect((await worker.process({ roundId: 'r1' })).origin).toBe('CHECKLIST');
  });

  test('writes one APP audit record with counts and names only (R-QW-2.9)', async () => {
    const aiResult = {
      data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3), aiQuestion(4, ['FAKE-9'])] },
      meta: { fallback: false, provider: 'forge-llm' },
    };
    const { worker, audit } = build({ aiResult });
    await worker.process({ roundId: 'r1' });

    expect(audit).toHaveBeenCalledTimes(1);
    const entry = audit.mock.calls[0][0];
    expect(entry).toMatchObject({
      actorType: 'APP',
      actorAccountId: null,
      roundId: 'r1',
      idempotencyKey: 'questions-g1',
      detail: { generation: 1, origin: 'AI', count: 3, dropped: 1, provider: 'forge-llm', fallback: false },
    });
    // No question text may leak into the audit row.
    expect(JSON.stringify(entry)).not.toMatch(/What happens if/);
  });

  test('does not audit skipped jobs, and an audit failure does not fail the job', async () => {
    const skipped = build({ round: { id: 'r1', status: 'OPEN' }, aiResult: {} });
    await skipped.worker.process({ roundId: 'r1' });
    expect(skipped.audit).not.toHaveBeenCalled();

    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, audit } = build({ aiResult });
    audit.mockRejectedValueOnce(new Error('storage down'));
    expect((await worker.process({ roundId: 'r1' })).status).toBe('generated');
  });

  test('a retry after a failed round save writes the same ids and no duplicates (R-QW-2.2)', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, store, runTask } = build({ aiResult });
    // Simulate a crash after the questions were saved but before the round was.
    const failing = createQuestionGenerationWorker({
      getRepo: () => ({
        getRound: async () => store.round,
        saveRound: async () => { throw new Error('storage down'); },
        getQuestions: async () => store.questions,
        saveQuestions: async (_id, rows) => { store.questions = rows; return rows; },
      }),
      runTask,
      audit: async () => {},
      now: () => 't',
      log: () => {},
    });
    await expect(failing.process({ roundId: 'r1' })).rejects.toThrow('storage down');
    const idsAfterCrash = store.questions.map((x) => x.id);
    expect(idsAfterCrash).toEqual([questionId('r1', 1, 1), questionId('r1', 1, 2), questionId('r1', 1, 3)]);

    // Redelivery with the same payload: no new AI call, same ids, no duplicates.
    const retry = await worker.process({ roundId: 'r1' });
    expect(retry.reason).toBe('already-generated');
    expect(runTask).toHaveBeenCalledTimes(1);
    expect(store.questions.map((x) => x.id)).toEqual(idsAfterCrash);
  });

  test('same job on a fresh store always yields the same ids (deterministic)', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const a = build({ aiResult });
    const b = build({ aiResult });
    await a.worker.process({ roundId: 'r1' });
    await b.worker.process({ roundId: 'r1' });
    expect(a.store.questions.map((x) => x.id)).toEqual(b.store.questions.map((x) => x.id));
  });

  test('audit idempotency key is per generation, so retries overwrite one row', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, audit } = build({ aiResult });
    await worker.process({ roundId: 'r1' });
    await worker.process({ roundId: 'r1', generation: 2 });
    const keys = audit.mock.calls.map((call) => call[0].idempotencyKey);
    expect(keys).toEqual(['questions-g1', 'questions-g2']);
  });

  test('regeneration replaces the list; stale generations are ignored', async () => {
    const aiResult = { data: { questions: [aiQuestion(1), aiQuestion(2), aiQuestion(3)] }, meta: okMeta };
    const { worker, store } = build({ aiResult });
    await worker.process({ roundId: 'r1' });

    const regen = await worker.process({ roundId: 'r1', generation: 2 });
    expect(regen).toMatchObject({ status: 'generated', generation: 2 });
    expect(store.questions[0].id).toBe('r1:g2:q1');

    expect((await worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('stale-generation');
  });
});
