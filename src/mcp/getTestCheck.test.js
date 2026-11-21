/**
 * Tests for get_test_check (test-and-bug-check task 2.4). Fake service, fake Jira client.
 */
import { createGetTestCheckTool, getTestCheckSchema } from './getTestCheck';
import { withToolGuard } from './withToolGuard';
import { createTestCheckService } from '../services/testCheckService';

const RESULT = { testCheckId: 'tc1', issueKey: 'SHOP-1', status: 'COMPLETE', fallback: false, examples: [], unmatched: [] };

function setup({ result = RESULT, canView = () => true } = {}) {
  const service = { getResult: jest.fn().mockResolvedValue(result) };
  const jiraClient = {
    getIssue: jest.fn(async (key) => (canView(key) ? { ok: true, status: 200 } : { ok: false, status: 403 })),
  };
  const tool = createGetTestCheckTool({ service, getJiraClient: () => jiraClient });
  const handler = withToolGuard('get_test_check', getTestCheckSchema, tool, { jiraClient, writeAudit: jest.fn() });
  const call = (payload) => handler(payload, { accountId: 'agent-1' });
  return { service, jiraClient, call };
}

describe('get_test_check', () => {
  test('needs testCheckId or issueKey', async () => {
    const { call } = setup();
    expect((await call({})).error.code).toBe('INVALID_INPUT');
  });

  test('returns exactly what the service returns (same shape as the panel)', async () => {
    const { call, service } = setup();
    expect(await call({ issueKey: 'SHOP-1' })).toEqual(RESULT);
    expect(service.getResult).toHaveBeenCalledWith({ testCheckId: undefined, issueKey: 'SHOP-1' });
  });

  test('testCheckId only: checks view permission on the issue of the loaded check', async () => {
    const { call, jiraClient } = setup();
    expect(await call({ testCheckId: 'tc1' })).toEqual(RESULT);
    expect(jiraClient.getIssue).toHaveBeenCalledWith('SHOP-1', ['summary']);
  });

  test('testCheckId only without view permission gives NOT_FOUND', async () => {
    const { call } = setup({ canView: () => false });
    expect((await call({ testCheckId: 'tc1' })).error.code).toBe('NOT_FOUND');
  });

  test('issueKey without view permission gives NOT_FOUND before the service is read', async () => {
    const { call, service } = setup({ canView: () => false });
    expect((await call({ issueKey: 'SHOP-1' })).error.code).toBe('NOT_FOUND');
    expect(service.getResult).not.toHaveBeenCalled();
  });

  test('panel and MCP return identical results for the same check (real service)', async () => {
    const check = {
      id: 'tc9', issueKey: 'SHOP-1', status: 'COMPLETE', fallback: false, createdAt: '2026-01-01T00:00:00Z',
      examples: [{ id: 'e1', given: 'G', when: 'W', then: 'T' }],
    };
    const stored = {
      examples: [{ exampleId: 'e1', aiLabel: 'COVERED', label: 'COVERED', testIds: ['tc9:t1'], reason: 'r' }],
      unmatched: [],
    };
    const repo = {
      getTestCheck: async (id) => (id === 'tc9' ? check : null),
      getTestCheckResult: async (id) => (id === 'tc9' ? stored : null),
      getLatestTestCheckId: async () => 'tc9',
    };
    const service = createTestCheckService({ repo, readExamples: jest.fn(), enqueue: jest.fn(), audit: jest.fn(), now: () => '', newId: () => '' });
    const jiraClient = { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) };
    const handler = withToolGuard(
      'get_test_check', getTestCheckSchema,
      createGetTestCheckTool({ service, getJiraClient: () => jiraClient }),
      { jiraClient, writeAudit: jest.fn() }
    );

    const panel = await service.getResult({ issueKey: 'SHOP-1' });
    const byKey = await handler({ issueKey: 'SHOP-1' }, { accountId: 'agent-1' });
    const byId = await handler({ testCheckId: 'tc9' }, { accountId: 'agent-1' });
    expect(byKey).toEqual(panel);
    expect(byId).toEqual(panel);
    expect(panel.examples[0]).toMatchObject({ exampleId: 'e1', label: 'COVERED' });
  });

  test('unknown id gives NOT_FOUND', async () => {
    const { call } = setup({ result: null });
    expect((await call({ testCheckId: 'nope' })).error.code).toBe('NOT_FOUND');
  });
});
