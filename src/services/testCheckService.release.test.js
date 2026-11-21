/**
 * testCheckService.releaseWaitingChecks: release, idempotency, never throws.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createTestCheckService, TEST_MATCH_QUEUE } from './testCheckService';

const EXAMPLES = [{ id: 'r1:q1:1', questionId: 'q1', given: 'g', when: 'w', then: 't', origin: 'AI' }];

function setup({ checks, waiting = ['c1'], enqueue } = {}) {
  const store = {
    checks: checks || { c1: { id: 'c1', issueKey: 'SYM-1', status: 'WAITING_FOR_EXAMPLES', examples: null, createdAt: 'T0' } },
    waiting: { 'SYM-1': waiting },
    history: [],
  };
  const repo = {
    getWaitingTestChecks: jest.fn(async (k) => store.waiting[k] || []),
    setWaitingTestChecks: jest.fn(async (k, ids) => { store.waiting[k] = ids; }),
    getTestCheck: jest.fn(async (id) => store.checks[id] || null),
    saveTestCheck: jest.fn(async (c) => { store.checks[c.id] = { ...c }; }),
    addTestCheckHistory: jest.fn(async (k, e) => { store.history.push(e); }),
  };
  const enq = enqueue || jest.fn(async () => {});
  const audit = jest.fn(async () => {});
  const service = createTestCheckService({
    repo,
    readExamples: jest.fn(),
    enqueue: enq,
    audit,
    now: () => 'NOW',
    newId: () => 'unused',
  });
  return { service, store, repo, enq, audit };
}

const release = (service) => service.releaseWaitingChecks({ issueKey: 'SYM-1', examples: EXAMPLES, roundId: 'r1' });

describe('releaseWaitingChecks', () => {
  test('moves a waiting check to PENDING, snapshots examples, enqueues, audits, clears the list', async () => {
    const { service, store, enq, audit } = setup();
    await expect(release(service)).resolves.toEqual({ released: 1 });

    expect(store.checks.c1.status).toBe('PENDING');
    expect(store.checks.c1.roundId).toBe('r1');
    // Only client-safe fields are kept in the snapshot.
    expect(store.checks.c1.examples).toEqual([{ id: 'r1:q1:1', questionId: 'q1', given: 'g', when: 'w', then: 't' }]);
    expect(enq).toHaveBeenCalledTimes(1);
    expect(enq).toHaveBeenCalledWith(TEST_MATCH_QUEUE, { testCheckId: 'c1' });
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'TEST_CHECK_RELEASED', roundId: 'r1' });
    expect(store.waiting['SYM-1']).toEqual([]);
  });

  test('is idempotent: a second call and non-waiting checks are skipped', async () => {
    const { service, enq } = setup({
      waiting: ['c1', 'c2', 'c3'],
      checks: {
        c1: { id: 'c1', issueKey: 'SYM-1', status: 'WAITING_FOR_EXAMPLES', createdAt: 'T0' },
        c2: { id: 'c2', issueKey: 'SYM-1', status: 'PENDING', createdAt: 'T0' },
        c3: { id: 'c3', issueKey: 'SYM-1', status: 'COMPLETE', createdAt: 'T0' },
      },
    });
    await release(service);
    await release(service);
    expect(enq).toHaveBeenCalledTimes(1);
  });

  test('does nothing when no checks are waiting', async () => {
    const { service, enq } = setup({ waiting: [] });
    await expect(release(service)).resolves.toEqual({ released: 0 });
    expect(enq).not.toHaveBeenCalled();
  });

  test('never throws: storage failure is logged and swallowed', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, repo } = setup();
    repo.getWaitingTestChecks.mockRejectedValue(new Error('kvs down'));
    await expect(release(service)).resolves.toEqual({ released: 0 });
    spy.mockRestore();
  });

  test('enqueue failure marks that check FAILED without throwing', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, store } = setup({ enqueue: jest.fn(async () => { throw new Error('queue down'); }) });
    await expect(release(service)).resolves.toEqual({ released: 0 });
    expect(store.checks.c1.status).toBe('FAILED');
    spy.mockRestore();
  });
});
