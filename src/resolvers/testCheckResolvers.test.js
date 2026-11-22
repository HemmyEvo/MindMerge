/**
 * Test check resolvers (task 4.3, global-page-improvements task 3.2):
 * identity comes from the signed context, the issue key from the context or,
 * without one, from the payload after an asUser view check. Payload identity
 * claims are ignored and errors are mapped.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));
jest.mock('../services/jiraClient', () => ({ createJiraClient: jest.fn() }));
jest.mock('../services/testCheckService', () => ({
  testCheckService: {
    createReport: jest.fn(),
    getResult: jest.fn(),
    listHistory: jest.fn(),
    overrideLabel: jest.fn(),
  },
}));

import { testCheckService } from '../services/testCheckService';
import { createJiraClient } from '../services/jiraClient';
import { AppError, ErrorCodes } from '../lib/errors';
import { testCheckResolverDefinitions as defs } from './testCheckResolvers';

const req = (payload) => ({
  context: { accountId: 'real-user', extension: { issue: { key: 'SYM-1' } } },
  payload,
});

beforeEach(() => jest.resetAllMocks());

describe('test check resolvers', () => {
  test('reportTests uses the context identity and issue key, not the payload', async () => {
    testCheckService.createReport.mockResolvedValue({ testCheckId: 'c1', status: 'PENDING' });
    const res = await defs.reportTests(req({ tests: [{ name: 'n' }], accountId: 'evil', issueKey: 'EVIL-9' }));
    expect(res).toEqual({ testCheckId: 'c1', status: 'PENDING' });
    expect(testCheckService.createReport).toHaveBeenCalledWith({
      issueKey: 'SYM-1', tests: [{ name: 'n' }], accountId: 'real-user', source: 'PANEL',
    });
    // A context key needs no extra Jira check.
    expect(createJiraClient).not.toHaveBeenCalled();
  });

  test('getTestCheck passes the context issue key, asks for test names and returns null when none exists', async () => {
    testCheckService.getResult.mockResolvedValue(null);
    expect(await defs.getTestCheck(req({ issueKey: 'EVIL-9' }))).toBeNull();
    expect(testCheckService.getResult).toHaveBeenCalledWith({
      testCheckId: undefined, issueKey: 'SYM-1', includeTestNames: true,
    });
  });

  test('getTestCheck by id of another issue maps to NOT_FOUND', async () => {
    testCheckService.getResult.mockResolvedValue(null);
    const res = await defs.getTestCheck(req({ testCheckId: 'other' }));
    expect(res.error.code).toBe('NOT_FOUND');
  });

  test('listTestChecks lists the context issue', async () => {
    testCheckService.listHistory.mockResolvedValue([{ testCheckId: 'c1' }]);
    expect(await defs.listTestChecks(req({}))).toEqual({ checks: [{ testCheckId: 'c1' }] });
    expect(testCheckService.listHistory).toHaveBeenCalledWith({ issueKey: 'SYM-1' });
  });

  test('overrideTestLabel forwards the context identity and maps service errors', async () => {
    testCheckService.overrideLabel.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'no'));
    const res = await defs.overrideTestLabel(
      req({ testCheckId: 'c1', targetType: 'EXAMPLE', targetId: 'e1', label: 'COVERED', accountId: 'evil' })
    );
    expect(res.error.code).toBe('FORBIDDEN');
    expect(testCheckService.overrideLabel).toHaveBeenCalledWith({
      testCheckId: 'c1', targetType: 'EXAMPLE', targetId: 'e1', label: 'COVERED',
      accountId: 'real-user', issueKey: 'SYM-1',
    });
  });
});

describe('test check resolvers without an issue context (global page, R3)', () => {
  const noCtx = (payload) => ({ context: { accountId: 'real-user' }, payload });
  let getIssue;
  beforeEach(() => {
    getIssue = jest.fn().mockResolvedValue({ ok: true, data: {} });
    createJiraClient.mockReturnValue({ getIssue });
  });

  test('falls back to the payload key after one asUser view check; a forged accountId is ignored', async () => {
    testCheckService.createReport.mockResolvedValue({ testCheckId: 'c1', status: 'PENDING' });
    await defs.reportTests(noCtx({ issueKey: 'SYM-7', tests: [{ name: 'n' }], accountId: 'evil' }));
    expect(getIssue).toHaveBeenCalledTimes(1);
    expect(getIssue.mock.calls[0][0]).toBe('SYM-7');
    expect(testCheckService.createReport).toHaveBeenCalledWith({
      issueKey: 'SYM-7', tests: [{ name: 'n' }], accountId: 'real-user', source: 'PANEL',
    });
  });

  test('a missing or invalid payload key is INVALID_INPUT with no Jira or service call', async () => {
    for (const payload of [{ tests: [] }, { issueKey: 'bad key' }]) {
      const res = await defs.listTestChecks(noCtx(payload));
      expect(res.error.code).toBe('INVALID_INPUT');
    }
    expect(getIssue).not.toHaveBeenCalled();
    expect(testCheckService.listHistory).not.toHaveBeenCalled();
  });

  test('an issue the caller cannot view is NOT_FOUND with no service call', async () => {
    getIssue.mockResolvedValue({ ok: false, status: 403 });
    const res = await defs.getTestCheck(noCtx({ issueKey: 'SYM-7' }));
    expect(res.error.code).toBe('NOT_FOUND');
    expect(testCheckService.getResult).not.toHaveBeenCalled();
  });
});
