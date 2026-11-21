/**
 * testCheckService.createReport: validation, PENDING and WAITING paths,
 * JUDGE guard, enqueue failure, audit content.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createTestCheckService, TEST_MATCH_QUEUE } from './testCheckService';

const EXAMPLES = { found: true, roundId: 'r1', examples: [{ id: 'e1', given: 'g', when: 'w', then: 't' }] };
const okTest = (over = {}) => ({ name: 'Login works', description: 'User logs in', ...over });

function setup({ found = EXAMPLES, round = { id: 'r1', mode: 'LIVE' }, enqueue } = {}) {
  const store = { checks: {}, tests: {}, latest: {}, history: [], waiting: {} };
  const repo = {
    getRound: jest.fn(async () => round),
    saveTestCheck: jest.fn(async (c) => { store.checks[c.id] = { ...c }; }),
    saveReportedTests: jest.fn(async (id, t) => { store.tests[id] = t; }),
    setLatestTestCheckId: jest.fn(async (k, id) => { store.latest[k] = id; }),
    addTestCheckHistory: jest.fn(async (k, e) => { store.history.push(e); }),
    getWaitingTestChecks: jest.fn(async (k) => store.waiting[k] || []),
    setWaitingTestChecks: jest.fn(async (k, ids) => { store.waiting[k] = ids; }),
  };
  const enq = enqueue || jest.fn(async () => {});
  const audit = jest.fn(async () => {});
  const service = createTestCheckService({
    repo,
    readExamples: jest.fn(async () => found),
    enqueue: enq,
    audit,
    now: () => '2025-01-01T00:00:00.000Z',
    newId: () => 'c1',
  });
  return { service, store, enq, audit };
}

const run = (service, tests) => service.createReport({ issueKey: 'SYM-1', tests, accountId: 'acc-1', source: 'PANEL' });

describe('createReport validation', () => {
  test.each([
    ['51 tests', Array.from({ length: 51 }, () => okTest())],
    ['field over 4,000 characters', [okTest({ steps: 'x'.repeat(4001) })]],
    ['total over 60,000 characters', Array.from({ length: 16 }, () => okTest({ steps: 'x'.repeat(4000) }))],
    ['missing name', [{ description: 'd' }]],
  ])('rejects %s without echoing text', async (_label, tests) => {
    const { service, enq } = setup();
    const err = await run(service, tests).catch((e) => e);
    expect(err.code).toBe('INVALID_INPUT');
    expect(err.message).not.toMatch(/xxxx/);
    expect(enq).not.toHaveBeenCalled();
  });
});

describe('createReport paths', () => {
  test('PENDING path enqueues exactly once with only the id', async () => {
    const { service, store, enq } = setup();
    const result = await run(service, [okTest(), okTest({ name: 'Second' })]);
    expect(result).toEqual({ testCheckId: 'c1', status: 'PENDING' });
    expect(enq).toHaveBeenCalledTimes(1);
    expect(enq).toHaveBeenCalledWith(TEST_MATCH_QUEUE, { testCheckId: 'c1' });
    expect(store.checks.c1.examples).toEqual(EXAMPLES.examples);
    expect(store.tests.c1.map((t) => t.id)).toEqual(['c1:t1', 'c1:t2']);
    expect(store.latest['SYM-1']).toBe('c1');
  });

  test('WAITING path stores the check, does not enqueue, and warns', async () => {
    const { service, store, enq } = setup({ found: { found: false, examples: null } });
    const result = await run(service, [okTest()]);
    expect(result.status).toBe('WAITING_FOR_EXAMPLES');
    expect(result.warning).toMatch(/No approved examples yet/);
    expect(store.waiting['SYM-1']).toEqual(['c1']);
    expect(enq).not.toHaveBeenCalled();
  });

  test('refuses a JUDGE round', async () => {
    const { service, enq } = setup({ round: { id: 'r1', mode: 'JUDGE' } });
    const err = await run(service, [okTest()]).catch((e) => e);
    expect(err.code).toBe('FORBIDDEN');
    expect(enq).not.toHaveBeenCalled();
  });

  test('enqueue failure marks the check FAILED', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, store } = setup({ enqueue: jest.fn(async () => { throw new Error('queue down'); }) });
    const result = await run(service, [okTest()]);
    expect(result.status).toBe('FAILED');
    expect(store.checks.c1.status).toBe('FAILED');
    spy.mockRestore();
  });

  test('audit holds ids and counts, never test text', async () => {
    const { service, audit } = setup();
    await service.createReport({
      issueKey: 'SYM-1',
      tests: [okTest({ name: 'SECRET-NAME', description: 'SECRET-DESC' })],
      accountId: 'acc-1',
      source: 'MCP',
    });
    expect(audit).toHaveBeenCalledTimes(1);
    const entry = audit.mock.calls[0][0];
    expect(entry.action).toBe('TEST_CHECK_CREATED');
    expect(entry.actorType).toBe('AI');
    expect(JSON.stringify(entry)).not.toMatch(/SECRET/);
    expect(entry.detail.testCount).toBe(1);
  });
});
