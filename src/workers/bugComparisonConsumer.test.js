/**
 * Tests for the bug comparison worker (task 6.4). Fakes only, no Forge runtime.
 * Covers R-TB-6.4.
 */
import { createBugComparisonWorker } from './bugComparisonConsumer';

const EXAMPLES = [{ id: 'ex1', given: 'SECRET-G', when: 'SECRET-W', then: 'SECRET-T' }];

function build({ check = {}, missing = false, ai, auditFails } = {}) {
  const store = {
    check: missing
      ? null
      : {
          bugIssueId: 'b1',
          status: 'READING_SUBMITTED',
          reading: 'SECRET-READING',
          qaReport: { summary: 'SECRET-S', description: 'SECRET-D', steps: 'SECRET-ST' },
          examples: EXAMPLES,
          ...check,
        },
  };
  const repo = {
    getBugCheck: async () => (store.check ? { ...store.check } : null),
    saveBugCheck: jest.fn(async (c) => {
      store.check = { ...c };
    }),
  };
  const runTask = jest.fn(
    async () => ai || { data: { verdict: 'DIFFERENT', reason: 'r', exampleIds: ['ex1'] }, meta: { fallback: false } }
  );
  const audit = jest.fn(async () => {
    if (auditFails) throw new Error('audit down');
  });
  const log = jest.fn();
  const worker = createBugComparisonWorker({ getRepo: () => repo, runTask, audit, now: () => 't1', log });
  return { worker, repo, runTask, audit, log, store };
}

describe('bugComparisonConsumer', () => {
  test('success: stores the verdict, completes, audits the verdict only', async () => {
    const t = build();
    expect(await t.worker.process({ bugIssueId: 'b1' })).toEqual({ status: 'completed', fallback: false });
    expect(t.store.check).toMatchObject({
      status: 'COMPLETE',
      aiVerdict: 'DIFFERENT',
      verdict: 'DIFFERENT',
      reason: 'r',
      exampleIds: ['ex1'],
    });
    // Input came from the stored snapshots.
    expect(t.runTask.mock.calls[0][1].reading).toBe('SECRET-READING');
    const entry = t.audit.mock.calls[0][0];
    expect(entry.idempotencyKey).toBe('completed');
    expect(entry.detail).toEqual({ bugIssueId: 'b1', verdict: 'DIFFERENT' });
    expect(JSON.stringify([entry, t.log.mock.calls])).not.toMatch(/SECRET/);
  });

  test('gateway fallback stores UNCLEAR', async () => {
    const t = build({ ai: { data: { verdict: 'SAME', reason: 'x', exampleIds: [] }, meta: { fallback: true } } });
    expect(await t.worker.process({ bugIssueId: 'b1' })).toEqual({ status: 'completed', fallback: true });
    expect(t.store.check).toMatchObject({
      verdict: 'UNCLEAR',
      reason: 'Automatic comparison unavailable',
      exampleIds: [],
    });
  });

  test('unknown cited example id stores UNCLEAR', async () => {
    const t = build({ ai: { data: { verdict: 'SAME', reason: 'x', exampleIds: ['nope'] }, meta: { fallback: false } } });
    await t.worker.process({ bugIssueId: 'b1' });
    expect(t.store.check.verdict).toBe('UNCLEAR');
  });

  test('a second job after COMPLETE makes no AI call and no write', async () => {
    const t = build({ check: { status: 'COMPLETE' } });
    expect(await t.worker.process({ bugIssueId: 'b1' })).toEqual({ status: 'skipped', reason: 'not-reading-submitted' });
    expect(t.runTask).not.toHaveBeenCalled();
    expect(t.repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('skips missing check and missing id', async () => {
    expect((await build({ missing: true }).worker.process({ bugIssueId: 'b1' })).reason).toBe('check-not-found');
    expect((await build().worker.process({})).reason).toBe('no-bug-issue-id');
  });

  test('result is dropped when another job finished during the AI call', async () => {
    const t = build();
    t.runTask.mockImplementationOnce(async () => {
      t.store.check = { ...t.store.check, status: 'COMPLETE' };
      return { data: { verdict: 'SAME', reason: 'x', exampleIds: [] }, meta: { fallback: false } };
    });
    expect((await t.worker.process({ bugIssueId: 'b1' })).reason).toBe('already-complete');
    expect(t.repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('audit failure does not fail the job', async () => {
    const t = build({ auditFails: true });
    expect((await t.worker.process({ bugIssueId: 'b1' })).status).toBe('completed');
  });
});
