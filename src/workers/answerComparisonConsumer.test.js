/**
 * Tests for the answer comparison worker (task 3.2). Fakes only.
 */
import { createAnswerComparisonWorker } from './answerComparisonConsumer';

const QUESTIONS = [
  { id: 'r1:g1:q1', text: 'What happens if the wallet is empty?' },
  { id: 'r1:g1:q2', text: 'What happens if the card expires?' },
];
const PLAYERS = [
  { id: 'p1', displayName: 'Alice PM', role: 'PM', accountId: 'acc-1' },
  { id: 'p2', displayName: 'Bob Dev', role: 'DEV', accountId: 'acc-2' },
];

function answersFor(questionId, count = 2) {
  return PLAYERS.slice(0, count).map((p) => ({
    questionId,
    playerId: p.id,
    text: `answer from ${p.id} to ${questionId}`,
  }));
}

function build({ status = 'CLOSED', mode = 'LIVE', answers, saveFailsOn, aiResult, auditFails } = {}) {
  const store = { comparisons: new Map(), round: status === null ? null : { id: 'r1', status, mode } };
  const allAnswers = answers || QUESTIONS.flatMap((q) => answersFor(q.id));
  const repo = {
    // Stateful copy so saveRound (the REVEALED transition) is visible to later reads.
    getRound: async () => (store.round ? { ...store.round } : null),
    saveRound: jest.fn(async (r) => {
      store.round = { ...r };
      return r;
    }),
    getQuestions: async () => QUESTIONS,
    getPlayers: async () => PLAYERS,
    getAnswers: async () => allAnswers,
    getComparison: async (_r, qId) => store.comparisons.get(qId) || null,
    saveComparison: jest.fn(async (c) => {
      if (saveFailsOn === c.questionId) throw new Error('storage down');
      const saved = { ...c, id: `${c.roundId}:${c.questionId}` };
      store.comparisons.set(c.questionId, saved);
      return saved;
    }),
  };
  const runTask = jest.fn(async (_name, input) => {
    if (aiResult) return aiResult;
    const labels = input.answers.map((a) => a.label);
    return {
      data: { verdict: 'AGREED', groups: [{ outcome: 'same', labels }], reason: 'Same outcome' },
      meta: { fallback: false, templateVersion: 1 },
    };
  });
  const audit = jest.fn(async () => {
    if (auditFails) throw new Error('audit down');
  });
  const log = jest.fn();
  const worker = createAnswerComparisonWorker({
    getRepo: () => repo,
    runTask,
    audit,
    now: () => 't',
    log,
    random: () => 0,
  });
  return { worker, repo, runTask, store, audit, log };
}

describe('answerComparisonConsumer', () => {
  test('exits without changes when round is missing or not CLOSED', async () => {
    const missing = build({ status: null });
    expect((await missing.worker.process({ roundId: 'r1' })).reason).toBe('round-not-found');

    for (const status of ['OPEN', 'REVEALED']) {
      const t = build({ status });
      expect((await t.worker.process({ roundId: 'r1' })).reason).toBe('not-closed');
      expect(t.runTask).not.toHaveBeenCalled();
      expect(t.repo.saveComparison).not.toHaveBeenCalled();
    }
  });

  test('saves one record per question with labelMap, id and template version', async () => {
    const { worker, store } = build();
    const result = await worker.process({ roundId: 'r1' });

    expect(result).toMatchObject({ status: 'compared', compared: 2, skippedQuestions: 0 });
    const saved = store.comparisons.get(QUESTIONS[0].id);
    expect(saved.id).toBe('r1:r1:g1:q1');
    expect(saved).toMatchObject({ aiVerdict: 'AGREED', verdict: 'AGREED', templateVersion: 1, fallback: false, sandbox: false });
    expect(Object.keys(saved.labelMap).sort()).toEqual(['A', 'B']);
    expect(Object.values(saved.labelMap).sort()).toEqual(['p1', 'p2']);
  });

  test('retry only does the missing question (per-question skip)', async () => {
    const first = build({ saveFailsOn: QUESTIONS[1].id });
    await expect(first.worker.process({ roundId: 'r1' })).rejects.toThrow('storage down');
    expect(first.store.comparisons.has(QUESTIONS[0].id)).toBe(true);
    expect(first.runTask).toHaveBeenCalledTimes(2);

    // Same store, storage healthy again: Q1 exists so only Q2 is processed.
    first.repo.saveComparison.mockImplementation(async (c) => {
      const saved = { ...c, id: `${c.roundId}:${c.questionId}` };
      first.store.comparisons.set(c.questionId, saved);
      return saved;
    });
    first.runTask.mockClear();
    const retry = await first.worker.process({ roundId: 'r1' });
    expect(retry).toMatchObject({ compared: 1, skippedQuestions: 1 });
    expect(first.runTask).toHaveBeenCalledTimes(1);
  });

  test('payload sent to the model has labels and text only (no identity)', async () => {
    const { worker, runTask } = build();
    await worker.process({ roundId: 'r1' });

    const sent = JSON.stringify(runTask.mock.calls);
    for (const secret of ['p1', 'p2', 'Alice', 'Bob', 'acc-1', 'acc-2', 'PM', 'DEV']) {
      // Answer text contains "p1"/"p2" by construction of the fake, so check structure for those.
      if (secret === 'p1' || secret === 'p2') continue;
      expect(sent).not.toContain(secret);
    }
    runTask.mock.calls.forEach(([, input]) => {
      input.answers.forEach((a) => expect(Object.keys(a).sort()).toEqual(['label', 'text']));
    });
  });

  test('safe UNCLEAR for invalid labels and for fewer than two answers', async () => {
    const bad = build({
      aiResult: {
        data: { verdict: 'AGREED', groups: [{ outcome: 'x', labels: ['A', 'E'] }], reason: 'r' },
        meta: { fallback: false, templateVersion: 1 },
      },
    });
    await bad.worker.process({ roundId: 'r1' });
    expect(bad.store.comparisons.get(QUESTIONS[0].id)).toMatchObject({ verdict: 'UNCLEAR', fallback: true });

    const few = build({ answers: answersFor(QUESTIONS[0].id, 1) });
    await few.worker.process({ roundId: 'r1' });
    expect(few.runTask).not.toHaveBeenCalled();
    expect(few.store.comparisons.get(QUESTIONS[1].id)).toMatchObject({ verdict: 'UNCLEAR', reason: 'Not enough answers to compare' });
  });

  // Task 3.3: exact final shapes (R-CE-1.8, R-CE-1.10).
  test('invalid output after retry stores UNCLEAR "Automatic comparison unavailable" with fallback true', async () => {
    const gatewayFallback = {
      data: { verdict: 'UNCLEAR', groups: [], reason: 'Automatic comparison unavailable' },
      meta: { fallback: true, templateVersion: 1 },
    };
    const { worker, store } = build({ aiResult: gatewayFallback });
    await worker.process({ roundId: 'r1' });
    expect(store.comparisons.get(QUESTIONS[0].id)).toMatchObject({
      aiVerdict: 'UNCLEAR',
      verdict: 'UNCLEAR',
      reason: 'Automatic comparison unavailable',
      groups: [],
      fallback: true,
      templateVersion: 1,
    });
  });

  test('fewer than two answers: exact record, no model call, no labelMap, fallback false', async () => {
    const { worker, runTask, store } = build({ answers: [] });
    await worker.process({ roundId: 'r1' });
    expect(runTask).not.toHaveBeenCalled();
    expect(store.comparisons.get(QUESTIONS[0].id)).toMatchObject({
      aiVerdict: 'UNCLEAR',
      verdict: 'UNCLEAR',
      reason: 'Not enough answers to compare',
      groups: [],
      labelMap: {},
      templateVersion: null,
      fallback: false,
    });
  });

  test('a duplicated label from a bypassed gateway is still caught (defense in depth)', async () => {
    const { worker, store } = build({
      aiResult: {
        data: { verdict: 'AGREED', groups: [{ outcome: 'x', labels: ['A', 'A', 'B'] }], reason: 'r' },
        meta: { fallback: false, templateVersion: 1 },
      },
    });
    await worker.process({ roundId: 'r1' });
    expect(store.comparisons.get(QUESTIONS[0].id)).toMatchObject({ verdict: 'UNCLEAR', fallback: true, reason: 'Automatic comparison unavailable' });
  });

  // Task 3.4: CLOSED -> REVEALED with an APP audit record (R-CE-1.11).
  test('moves CLOSED -> REVEALED and writes one APP audit record with counts only', async () => {
    const { worker, store, audit, repo } = build();
    const result = await worker.process({ roundId: 'r1' });

    expect(result.revealed).toBe(true);
    expect(store.round.status).toBe('REVEALED');
    expect(repo.saveRound).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
    const entry = audit.mock.calls[0][0];
    expect(entry).toMatchObject({
      action: 'ROUND_STATUS_CHANGED',
      actorType: 'APP',
      actorAccountId: null,
      roundId: 'r1',
      idempotencyKey: 'revealed',
      detail: {
        from: 'CLOSED',
        to: 'REVEALED',
        questions: 2,
        fallbackCount: 0,
        verdictCounts: { AGREED: 2, DIFFERENT: 0, UNCLEAR: 0 },
      },
    });
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain('labelMap');
    expect(serialized).not.toContain('answer from');
  });

  test('stays CLOSED with no audit when a question has no result', async () => {
    const t = build();
    const original = t.repo.getComparison;
    // Simulate a result that is not readable (for example a lost write).
    t.repo.getComparison = async (r, q) => (q === QUESTIONS[1].id ? null : original(r, q));
    const result = await t.worker.process({ roundId: 'r1' });

    expect(result.revealed).toBe(false);
    expect(t.store.round.status).toBe('CLOSED');
    expect(t.repo.saveRound).not.toHaveBeenCalled();
    expect(t.audit).not.toHaveBeenCalled();
  });

  test('a duplicate job after REVEALED exits as not-closed without a second audit', async () => {
    const t = build();
    await t.worker.process({ roundId: 'r1' });
    const again = await t.worker.process({ roundId: 'r1' });

    expect(again).toMatchObject({ status: 'skipped', reason: 'not-closed' });
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect(t.repo.saveRound).toHaveBeenCalledTimes(1);
  });

  test('a retry where every question was already compared still transitions', async () => {
    const t = build();
    for (const q of QUESTIONS) {
      t.store.comparisons.set(q.id, { id: `r1:${q.id}`, questionId: q.id, verdict: 'DIFFERENT', fallback: true });
    }
    const result = await t.worker.process({ roundId: 'r1' });

    expect(result).toMatchObject({ compared: 0, skippedQuestions: 2, revealed: true });
    expect(t.runTask).not.toHaveBeenCalled();
    expect(t.store.round.status).toBe('REVEALED');
    expect(t.audit.mock.calls[0][0].detail).toMatchObject({
      fallbackCount: 2,
      verdictCounts: { AGREED: 0, DIFFERENT: 2, UNCLEAR: 0 },
    });
  });

  test('an audit failure is logged and does not fail the job', async () => {
    const t = build({ auditFails: true });
    const result = await t.worker.process({ roundId: 'r1' });

    expect(result.revealed).toBe(true);
    expect(t.store.round.status).toBe('REVEALED');
    expect(t.log).toHaveBeenCalledWith(expect.stringContaining('could not write audit record'));
  });

  test('JUDGE rounds are compared and tagged sandbox', async () => {
    const { worker, store } = build({ mode: 'JUDGE' });
    await worker.process({ roundId: 'r1' });
    expect(store.comparisons.get(QUESTIONS[0].id).sandbox).toBe(true);
  });
});
