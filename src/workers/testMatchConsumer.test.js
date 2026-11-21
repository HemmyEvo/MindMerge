/**
 * Tests for the test match worker (task 3.4). Fakes only, no Forge runtime.
 * Covers R-TB-2.2, R-TB-2.6.
 */
import { createTestMatchWorker } from './testMatchConsumer';

const EXAMPLES = [
  { id: 'ex1', given: 'SECRET-GIVEN-1', when: 'SECRET-WHEN-1', then: 'SECRET-THEN-1' },
  { id: 'ex2', given: 'SECRET-GIVEN-2', when: 'SECRET-WHEN-2', then: 'SECRET-THEN-2' },
];
const TESTS = [
  { id: 'c1:t1', name: 'SECRET-NAME-1', description: 'd', steps: 's', expected: 'e' },
  { id: 'c1:t2', name: 'SECRET-NAME-2', description: 'd', steps: 's', expected: 'e' },
];

const goodAi = {
  examples: [
    { exampleId: 'ex1', label: 'COVERED', testIds: ['c1:t1'], reason: 'ok' },
    { exampleId: 'ex2', label: 'CONTRADICTS', testIds: [], reason: 'bad' },
  ],
  unmatchedTests: ['c1:t2'],
};

function build({ check = {}, checkMissing = false, ai, auditFails } = {}) {
  const store = {
    check: checkMissing
      ? null
      : { id: 'c1', roundId: 'r1', status: 'PENDING', examples: EXAMPLES, ...check },
    result: null,
  };
  const repo = {
    getTestCheck: async () => (store.check ? { ...store.check } : null),
    getReportedTests: async () => TESTS,
    saveTestCheckResult: jest.fn(async (_id, result) => {
      store.result = result;
    }),
    saveTestCheck: jest.fn(async (c) => {
      store.check = { ...c };
    }),
  };
  const runTask = jest.fn(async () => ai || { data: goodAi, meta: { fallback: false } });
  const audit = jest.fn(async () => {
    if (auditFails) throw new Error('audit down');
  });
  const log = jest.fn();
  const worker = createTestMatchWorker({ getRepo: () => repo, runTask, audit, now: () => 't1', log });
  return { worker, repo, runTask, audit, log, store };
}

describe('testMatchConsumer', () => {
  test('success: stores AI labels, completes the check, audits counts only', async () => {
    const t = build();
    expect(await t.worker.process({ testCheckId: 'c1' })).toEqual({ status: 'completed', fallback: false });

    expect(t.store.result.examples).toEqual([
      { exampleId: 'ex1', aiLabel: 'COVERED', label: 'COVERED', testIds: ['c1:t1'], reason: 'ok', overriddenBy: null },
      { exampleId: 'ex2', aiLabel: 'CONTRADICTS', label: 'CONTRADICTS', testIds: [], reason: 'bad', overriddenBy: null },
    ]);
    expect(t.store.result.unmatched).toEqual([
      { testId: 'c1:t2', aiLabel: 'UNMATCHED', label: 'UNMATCHED', overriddenBy: null },
    ]);
    expect(t.store.check).toMatchObject({ status: 'COMPLETE', fallback: false, completedAt: 't1' });

    expect(t.audit).toHaveBeenCalledTimes(1);
    const entry = t.audit.mock.calls[0][0];
    expect(entry.idempotencyKey).toBe('completed:c1');
    expect(entry.detail).toEqual({ testCheckId: 'c1', examples: 2, tests: 2, unmatched: 1, fallback: false });
    const logged = JSON.stringify([entry, t.log.mock.calls]);
    expect(logged).not.toMatch(/SECRET/);
  });

  test('stored snapshot and stored tests are the model input', async () => {
    const t = build();
    await t.worker.process({ testCheckId: 'c1' });
    expect(t.runTask).toHaveBeenCalledTimes(1);
    const [name, input] = t.runTask.mock.calls[0];
    expect(name).toBe('testMatcher');
    expect(input.examples.map((e) => e.id)).toEqual(['ex1', 'ex2']);
    expect(input.examples[0].given).toBe('SECRET-GIVEN-1');
    expect(input.tests.map((x) => x.id)).toEqual(['c1:t1', 'c1:t2']);
  });

  test('meta.fallback stores all MISSING / UNMATCHED and flags the check', async () => {
    const t = build({ ai: { data: goodAi, meta: { fallback: true } } });
    expect(await t.worker.process({ testCheckId: 'c1' })).toEqual({ status: 'completed', fallback: true });
    expect(t.store.result.examples.map((e) => e.label)).toEqual(['MISSING', 'MISSING']);
    expect(t.store.result.unmatched.map((u) => u.testId)).toEqual(['c1:t1', 'c1:t2']);
    expect(t.store.check.fallback).toBe(true);
    expect(t.audit.mock.calls[0][0].detail.fallback).toBe(true);
  });

  test('ids that do not validate also fall back', async () => {
    const t = build({ ai: { data: { examples: [], unmatchedTests: [] }, meta: { fallback: false } } });
    expect((await t.worker.process({ testCheckId: 'c1' })).fallback).toBe(true);
  });

  test('a second job after COMPLETE makes no runTask call and writes nothing', async () => {
    const t = build();
    await t.worker.process({ testCheckId: 'c1' });
    const again = await t.worker.process({ testCheckId: 'c1' });
    expect(again).toEqual({ status: 'skipped', reason: 'not-pending' });
    expect(t.runTask).toHaveBeenCalledTimes(1);
    expect(t.repo.saveTestCheckResult).toHaveBeenCalledTimes(1);
    expect(t.audit).toHaveBeenCalledTimes(1);
  });

  test('exits on bad payload or missing check without calling the model', async () => {
    const t = build({ checkMissing: true });
    expect((await t.worker.process({})).reason).toBe('no-test-check-id');
    expect((await t.worker.process({ testCheckId: 'c1' })).reason).toBe('check-not-found');
    expect(t.runTask).not.toHaveBeenCalled();
  });

  test('a check finished while the model ran is not overwritten', async () => {
    const t = build();
    t.runTask.mockImplementationOnce(async () => {
      t.store.check = { ...t.store.check, status: 'COMPLETE' };
      return { data: goodAi, meta: { fallback: false } };
    });
    expect((await t.worker.process({ testCheckId: 'c1' })).reason).toBe('already-complete');
    expect(t.repo.saveTestCheckResult).not.toHaveBeenCalled();
  });

  test('an audit failure does not fail the job', async () => {
    const t = build({ auditFails: true });
    expect((await t.worker.process({ testCheckId: 'c1' })).status).toBe('completed');
    expect(t.store.check.status).toBe('COMPLETE');
  });
});
