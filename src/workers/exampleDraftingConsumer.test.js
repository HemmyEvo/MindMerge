/**
 * Tests for the example drafting worker (task 5.4). Fakes only.
 */
import { createExampleDraftingWorker } from './exampleDraftingConsumer';
import { EXAMPLE_DRAFTING_QUEUE } from '../services/resolutionService';
import { templateExamples } from '../ai/tasks/exampleDrafter';

const QUESTIONS = [
  { id: 'q1', text: 'What happens if the wallet is empty?' },
  { id: 'q2', text: 'What happens if the card expires?' },
];
const DECISIONS = [
  { questionId: 'q1', customText: 'SECRET-AGREED-1 show a top-up prompt' },
  { questionId: 'q2', customText: 'SECRET-AGREED-2 block the payment' },
];

function build({ round = {}, roundMissing = false, ai, saveRoundDuringAi, auditFails } = {}) {
  const store = {
    round: roundMissing
      ? null
      : { id: 'r1', status: 'RESOLVING', mode: 'LIVE', draft_generation: 1, drafting: { state: 'QUEUED' }, ...round },
    examples: [],
  };
  const repo = {
    getRound: async () => (store.round ? { ...store.round } : null),
    saveRound: jest.fn(async (r) => {
      store.round = { ...r };
      return r;
    }),
    getQuestions: async () => QUESTIONS,
    listDecisions: async () => DECISIONS,
    saveExamples: jest.fn(async (roundId, examples) => {
      store.examples = examples.map((e) => ({ ...e, id: `${roundId}:${e.questionId}:${e.position}` }));
      return store.examples;
    }),
  };
  const runTask = jest.fn(async (_name, input) => {
    if (saveRoundDuringAi) store.round = { ...store.round, ...saveRoundDuringAi };
    if (ai) return ai(input);
    return {
      data: {
        examples: input.questions.flatMap((q) => [
          { question_id: q.id, given: 'first given', when: 'first when', then: 'first then' },
          { question_id: q.id, given: 'second given', when: 'second when', then: 'second then' },
        ]),
      },
      meta: { fallback: false },
    };
  });
  const audit = jest.fn(async () => {
    if (auditFails) throw new Error('audit down');
  });
  const log = jest.fn();
  const worker = createExampleDraftingWorker({ getRepo: () => repo, runTask, audit, now: () => 't1', log });
  return { worker, repo, runTask, audit, log, store };
}

describe('exampleDraftingConsumer', () => {
  test('queue key matches the producer constant used in the manifest', () => {
    expect(EXAMPLE_DRAFTING_QUEUE).toBe('example-drafting');
  });

  test('exits when the payload is bad, the round is missing, or not RESOLVING', async () => {
    const t = build();
    expect((await t.worker.process({})).reason).toBe('no-round-id');
    expect((await t.worker.process({ roundId: 'r1' })).reason).toBe('no-generation');
    expect((await build({ roundMissing: true }).worker.process({ roundId: 'r1', generation: 1 })).reason).toBe(
      'round-not-found',
    );
    for (const status of ['REVEALED', 'DONE']) {
      const x = build({ round: { status } });
      expect((await x.worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('not-resolving');
      expect(x.runTask).not.toHaveBeenCalled();
      expect(x.repo.saveExamples).not.toHaveBeenCalled();
    }
  });

  test('ignores stale jobs and jobs already drafted for this generation', async () => {
    const stale = build({ round: { draft_generation: 2 } });
    expect((await stale.worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('stale-generation');
    expect(stale.runTask).not.toHaveBeenCalled();

    const done = build({ round: { drafting: { state: 'READY', origin: 'AI', generation: 1 } } });
    expect((await done.worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('already-drafted');
    expect(done.runTask).not.toHaveBeenCalled();
    expect(done.repo.saveExamples).not.toHaveBeenCalled();
  });

  test('a duplicate delivery after success does not call the model again', async () => {
    const t = build();
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).status).toBe('drafted');
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('already-drafted');
    expect(t.runTask).toHaveBeenCalledTimes(1);
  });

  test('a newer generation is drafted again after READY for the old one', async () => {
    const t = build({ round: { draft_generation: 2, drafting: { state: 'READY', origin: 'AI', generation: 1 } } });
    expect((await t.worker.process({ roundId: 'r1', generation: 2 })).status).toBe('drafted');
    expect(t.store.round.drafting).toEqual({ state: 'READY', origin: 'AI', generation: 2 });
  });

  test('AI result: origin AI, positions 1..n per question, round marked READY', async () => {
    const t = build();
    const result = await t.worker.process({ roundId: 'r1', generation: 1 });
    expect(result).toEqual({ status: 'drafted', origin: 'AI', examples: 4 });
    const [, saved] = t.repo.saveExamples.mock.calls[0];
    expect(saved.map((e) => [e.questionId, e.position, e.origin])).toEqual([
      ['q1', 1, 'AI'],
      ['q1', 2, 'AI'],
      ['q2', 1, 'AI'],
      ['q2', 2, 'AI'],
    ]);
    expect(t.store.examples.map((e) => e.id)).toEqual(['r1:q1:1', 'r1:q1:2', 'r1:q2:1', 'r1:q2:2']);
    expect(t.store.round.drafting).toEqual({ state: 'READY', origin: 'AI', generation: 1 });
    // The model got the agreed text from the stored decisions (with short Q1 alias).
    expect(t.runTask.mock.calls[0][1].questions[0]).toMatchObject({ id: 'Q1', agreedText: DECISIONS[0].customText });
  });

  test('gateway fallback uses template examples with origin TEMPLATE', async () => {
    const t = build({ ai: () => ({ data: { examples: [] }, meta: { fallback: true } }) });
    const result = await t.worker.process({ roundId: 'r1', generation: 1 });
    expect(result).toEqual({ status: 'drafted', origin: 'TEMPLATE', examples: 2 });
    const [, saved] = t.repo.saveExamples.mock.calls[0];
    const expected = templateExamples({
      questions: QUESTIONS.map((q, i) => ({ ...q, agreedText: DECISIONS[i].customText })),
    }).examples;
    expect(saved.map((e) => [e.questionId, e.position, e.origin, e.given, e.when, e.then])).toEqual(
      expected.map((e) => [e.question_id, 1, 'TEMPLATE', e.given, e.when, e.then]),
    );
    expect(t.store.round.drafting.origin).toBe('TEMPLATE');
  });

  test('an AI result that misses a question is replaced by the template set', async () => {
    const t = build({
      ai: () => ({
        data: { examples: [{ question_id: 'q1', given: 'g', when: 'w', then: 't' }] },
        meta: { fallback: false },
      }),
    });
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).origin).toBe('TEMPLATE');
  });

  test('drops the result when the PM saved newer decisions while the model ran', async () => {
    const t = build({ saveRoundDuringAi: { draft_generation: 2 } });
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).reason).toBe('superseded');
    expect(t.repo.saveExamples).not.toHaveBeenCalled();
    expect(t.audit).not.toHaveBeenCalled();
  });

  test('JUDGE rounds are drafted too', async () => {
    const t = build({ round: { mode: 'JUDGE' } });
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).status).toBe('drafted');
    expect(t.audit.mock.calls[0][0].mode).toBe('JUDGE');
  });

  test('audit has counts only, APP actor and a per-generation key; no text in audit or logs', async () => {
    const t = build();
    await t.worker.process({ roundId: 'r1', generation: 1 });
    const entry = t.audit.mock.calls[0][0];
    expect(entry).toMatchObject({
      action: 'EXAMPLES_DRAFTED',
      actorType: 'APP',
      actorAccountId: null,
      roundId: 'r1',
      idempotencyKey: 'examples-drafted-1',
      detail: { generation: 1, origin: 'AI', questions: 2, examples: 4 },
    });
    const dump = JSON.stringify([entry, t.log.mock.calls]);
    expect(dump).not.toContain('SECRET-AGREED');
    expect(dump).not.toContain('wallet');
    expect(dump).not.toContain('first given');
  });

  test('an audit failure does not fail the job', async () => {
    const t = build({ auditFails: true });
    expect((await t.worker.process({ roundId: 'r1', generation: 1 })).status).toBe('drafted');
    expect(t.store.round.drafting.state).toBe('READY');
  });
});
