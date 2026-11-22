/**
 * testCheckService.getResult / listHistory: earlier checks stay as history.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createTestCheckService } from './testCheckService';

const EXAMPLES = [{ id: 'e1', questionId: 'q1', given: 'g', when: 'w', then: 't' }];
const TESTS = [{ name: 'n', description: 'd' }];

function setup() {
  const s = { checks: {}, tests: {}, results: {}, latest: {}, history: [] };
  const repo = {
    getRound: jest.fn(async () => null),
    saveTestCheck: jest.fn(async (c) => { s.checks[c.id] = { ...c }; }),
    getTestCheck: jest.fn(async (id) => s.checks[id] || null),
    saveReportedTests: jest.fn(async (id, t) => { s.tests[id] = t; }),
    getReportedTests: jest.fn(async (id) => s.tests[id] || []),
    setLatestTestCheckId: jest.fn(async (k, id) => { s.latest[k] = id; }),
    getLatestTestCheckId: jest.fn(async (k) => s.latest[k] || null),
    addTestCheckHistory: jest.fn(async (k, e) => {
      s.history = s.history.filter((h) => h.checkId !== e.checkId);
      s.history.push(e);
    }),
    // Newest first, like kvsRepository.
    listTestCheckHistory: jest.fn(async (k, limit) =>
      [...s.history].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, limit)),
    getTestCheckResult: jest.fn(async (id) => s.results[id] || null),
  };
  let n = 0;
  let t = 0;
  const service = createTestCheckService({
    repo,
    readExamples: async () => ({ found: true, roundId: null, examples: EXAMPLES }),
    enqueue: jest.fn(async () => {}),
    audit: jest.fn(async () => {}),
    now: () => `2025-01-01T00:00:0${t++}Z`,
    newId: () => `c${++n}`,
  });
  return { service, s };
}

const report = (service) =>
  service.createReport({ issueKey: 'SYM-1', tests: TESTS, accountId: 'u1', source: 'PANEL' });

describe('test check history', () => {
  test('two reports are both listed, newest first, and latest is the second', async () => {
    const { service, s } = setup();
    await report(service);
    await report(service);

    const history = await service.listHistory({ issueKey: 'SYM-1' });
    expect(history.map((h) => h.testCheckId)).toEqual(['c2', 'c1']);
    expect(s.latest['SYM-1']).toBe('c2');
    expect((await service.getResult({ issueKey: 'SYM-1' })).testCheckId).toBe('c2');
  });

  test('the first check is still readable by id', async () => {
    const { service } = setup();
    await report(service);
    await report(service);
    const first = await service.getResult({ testCheckId: 'c1' });
    expect(first).toMatchObject({ testCheckId: 'c1', status: 'PENDING', examples: [], unmatched: [] });
  });

  test('a completed check returns snapshot fields with overrides applied', async () => {
    const { service, s } = setup();
    await report(service);
    s.checks.c1.status = 'COMPLETE';
    s.results.c1 = {
      examples: [{ exampleId: 'e1', aiLabel: 'MISSING', label: 'COVERED', testIds: ['c1:t1'], reason: 'r', overriddenBy: 'pm' }],
      unmatched: [{ testId: 'c1:t2', aiLabel: 'UNMATCHED', label: 'UNMATCHED' }],
    };
    const res = await service.getResult({ testCheckId: 'c1' });
    expect(res.examples[0]).toMatchObject({ exampleId: 'e1', given: 'g', when: 'w', then: 't', label: 'COVERED', aiLabel: 'MISSING' });
    expect(res.unmatched[0].testId).toBe('c1:t2');
    // History shows the current status, not the stale entry.
    expect((await service.listHistory({ issueKey: 'SYM-1' }))[0].status).toBe('COMPLETE');
  });

  test('includeTestNames adds names only; without it the result has no tests field (MCP shape)', async () => {
    const { service, s } = setup();
    await report(service);
    const withNames = await service.getResult({ testCheckId: 'c1', includeTestNames: true });
    const stored = s.tests.c1;
    expect(withNames.tests).toEqual(stored.map((t) => ({ testId: t.id, name: t.name })));
    expect(withNames.tests[0]).toEqual({ testId: expect.any(String), name: 'n' });
    // No description, steps or expected text leak through.
    expect(Object.keys(withNames.tests[0]).sort()).toEqual(['name', 'testId']);

    const plain = await service.getResult({ testCheckId: 'c1' });
    expect(plain).not.toHaveProperty('tests');
  });

  test('returns null for unknown ids and ids that belong to another issue', async () => {
    const { service } = setup();
    await report(service);
    await expect(service.getResult({ testCheckId: 'nope' })).resolves.toBeNull();
    await expect(service.getResult({ testCheckId: 'c1', issueKey: 'OTHER-1' })).resolves.toBeNull();
    await expect(service.getResult({ issueKey: 'EMPTY-1' })).resolves.toBeNull();
  });
});
