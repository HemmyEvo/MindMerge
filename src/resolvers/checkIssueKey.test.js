/** Example tests for checkIssueKey (global-page-improvements task 3.1, R3.1-3.6). */
jest.mock('../services/jiraClient', () => ({ createJiraClient: jest.fn() }));

import { chooseIssueKey, resolveCheckIssueKey } from './checkIssueKey';
import { ErrorCodes } from '../lib/errors';

const ctxReq = (key) => ({ context: { accountId: 'a1', extension: key ? { issue: { key } } : {} } });
const client = (result) => ({ getIssue: jest.fn().mockResolvedValue(result) });

describe('chooseIssueKey', () => {
  test('context key wins over the payload key', () => {
    expect(chooseIssueKey('KAN-1', 'KAN-2')).toEqual({ source: 'CONTEXT', key: 'KAN-1' });
  });
  test('valid payload key is used without a context', () => {
    expect(chooseIssueKey(undefined, 'KAN-2')).toEqual({ source: 'PAYLOAD', key: 'KAN-2' });
  });
  test.each([undefined, '', 'kan-1', 'KAN-0', 'KAN 1', 42])('rejects bad payload key %p', (bad) => {
    expect(() => chooseIssueKey(undefined, bad)).toThrow(expect.objectContaining({ code: ErrorCodes.INVALID_INPUT }));
  });
});

describe('resolveCheckIssueKey', () => {
  test('context key makes no Jira call and ignores the payload', async () => {
    const jiraClient = client({ ok: true });
    await expect(resolveCheckIssueKey(ctxReq('KAN-1'), { issueKey: 'KAN-9' }, { jiraClient })).resolves.toBe('KAN-1');
    expect(jiraClient.getIssue).not.toHaveBeenCalled();
  });

  test('bad payload key throws INVALID_INPUT before any Jira call', async () => {
    const jiraClient = client({ ok: true });
    await expect(resolveCheckIssueKey(ctxReq(), { issueKey: 'nope' }, { jiraClient })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_INPUT,
    });
    expect(jiraClient.getIssue).not.toHaveBeenCalled();
  });

  test('valid payload key is checked with Jira and returned', async () => {
    const jiraClient = client({ ok: true });
    await expect(resolveCheckIssueKey(ctxReq(), { issueKey: 'KAN-2' }, { jiraClient })).resolves.toBe('KAN-2');
    expect(jiraClient.getIssue).toHaveBeenCalledWith('KAN-2', ['summary']);
  });

  test.each([401, 403, 404])('Jira %i maps to NOT_FOUND', async (status) => {
    const jiraClient = client({ ok: false, status });
    await expect(resolveCheckIssueKey(ctxReq(), { issueKey: 'KAN-2' }, { jiraClient })).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
  });
});
