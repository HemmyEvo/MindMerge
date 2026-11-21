/**
 * Test check resolvers (task 4.3): identity and issue key come from the
 * signed context, payload claims are ignored, errors are mapped.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));
jest.mock('../services/testCheckService', () => ({
  testCheckService: {
    createReport: jest.fn(),
    getResult: jest.fn(),
    listHistory: jest.fn(),
    overrideLabel: jest.fn(),
  },
}));

import { testCheckService } from '../services/testCheckService';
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
  });

  test('getTestCheck passes the context issue key and returns null when none exists', async () => {
    testCheckService.getResult.mockResolvedValue(null);
    expect(await defs.getTestCheck(req({ issueKey: 'EVIL-9' }))).toBeNull();
    expect(testCheckService.getResult).toHaveBeenCalledWith({ testCheckId: undefined, issueKey: 'SYM-1' });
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

  test('a call without an issue in the context is refused', async () => {
    const res = await defs.reportTests({ context: { accountId: 'u' }, payload: { tests: [] } });
    expect(res.error.code).toBe('INVALID_INPUT');
    expect(testCheckService.createReport).not.toHaveBeenCalled();
  });
});
