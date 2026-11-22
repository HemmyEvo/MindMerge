/**
 * Bug check resolvers (task 5.4, global-page-improvements task 3.2):
 * identity comes from the signed context, the bug key from the context or,
 * without one, from the payload `issueKey` after an asUser view check.
 * Payload identity claims are ignored and errors are mapped.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));
jest.mock('../services/jiraClient', () => ({ createJiraClient: jest.fn() }));
jest.mock('../services/bugCheckService', () => ({
  bugCheckService: { suggestStories: jest.fn(), linkStory: jest.fn(), getView: jest.fn() },
}));

import { bugCheckService } from '../services/bugCheckService';
import { createJiraClient } from '../services/jiraClient';
import { AppError, ErrorCodes } from '../lib/errors';
import { bugCheckResolverDefinitions as defs } from './bugCheckResolvers';

const req = (payload) => ({
  context: { accountId: 'real-user', cloudId: 'cloud-1', extension: { issue: { key: 'BUG-1' } } },
  payload,
});

beforeEach(() => jest.resetAllMocks());

describe('bug check resolvers', () => {
  test('linkStory uses the context identity and bug key, not the payload', async () => {
    bugCheckService.linkStory.mockResolvedValue({ status: 'LINKED' });
    const res = await defs.linkStory(req({ storyKey: 'SYM-5', accountId: 'evil', bugKey: 'EVIL-9', issueKey: 'EVIL-9' }));
    expect(res).toEqual({ status: 'LINKED' });
    expect(bugCheckService.linkStory).toHaveBeenCalledWith({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'real-user' });
    expect(createJiraClient).not.toHaveBeenCalled();
  });

  test('linkStory maps service errors', async () => {
    bugCheckService.linkStory.mockRejectedValue(new AppError(ErrorCodes.NOT_FOUND, 'nope'));
    const res = await defs.linkStory(req({ storyKey: 'SYM-5' }));
    expect(res.error.code).toBe('NOT_FOUND');
  });

  test('suggestStories passes the context bug key and cloudId', async () => {
    bugCheckService.suggestStories.mockResolvedValue({ suggestions: [], warnings: [] });
    await defs.suggestStories(req({ bugKey: 'EVIL-9', cloudId: 'evil' }));
    expect(bugCheckService.suggestStories).toHaveBeenCalledWith({ bugKey: 'BUG-1', cloudId: 'cloud-1' });
  });
});

describe('bug check resolvers without an issue context (global page, R3)', () => {
  const noCtx = (payload) => ({ context: { accountId: 'real-user', cloudId: 'cloud-1' }, payload });
  let getIssue;
  beforeEach(() => {
    getIssue = jest.fn().mockResolvedValue({ ok: true, data: {} });
    createJiraClient.mockReturnValue({ getIssue });
  });

  test('falls back to the payload issueKey after one asUser view check; a forged accountId is ignored', async () => {
    bugCheckService.getView.mockResolvedValue({ status: 'WAITING' });
    await defs.getBugCheck(noCtx({ issueKey: 'BUG-7', accountId: 'evil' }));
    expect(getIssue).toHaveBeenCalledTimes(1);
    expect(getIssue.mock.calls[0][0]).toBe('BUG-7');
    expect(bugCheckService.getView).toHaveBeenCalledWith({ bugKey: 'BUG-7', accountId: 'real-user' });
  });

  test('a missing or invalid payload key is INVALID_INPUT with no Jira or service call', async () => {
    for (const payload of [{ storyKey: 'SYM-5' }, { issueKey: 'nope' }]) {
      const res = await defs.linkStory(noCtx(payload));
      expect(res.error.code).toBe('INVALID_INPUT');
    }
    expect(getIssue).not.toHaveBeenCalled();
    expect(bugCheckService.linkStory).not.toHaveBeenCalled();
  });

  test('a bug the caller cannot view is NOT_FOUND with no service call', async () => {
    getIssue.mockResolvedValue({ ok: false, status: 404 });
    const res = await defs.getBugCheck(noCtx({ issueKey: 'BUG-7' }));
    expect(res.error.code).toBe('NOT_FOUND');
    expect(bugCheckService.getView).not.toHaveBeenCalled();
  });
});
