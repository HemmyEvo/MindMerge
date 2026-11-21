/**
 * Bug check resolvers (task 5.4): identity and bug key come from the signed
 * context, payload claims are ignored, errors are mapped.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));
jest.mock('../services/bugCheckService', () => ({
  bugCheckService: { suggestStories: jest.fn(), linkStory: jest.fn() },
}));

import { bugCheckService } from '../services/bugCheckService';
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
    const res = await defs.linkStory(req({ storyKey: 'SYM-5', accountId: 'evil', bugKey: 'EVIL-9' }));
    expect(res).toEqual({ status: 'LINKED' });
    expect(bugCheckService.linkStory).toHaveBeenCalledWith({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'real-user' });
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

  test('a request without an issue context is INVALID_INPUT', async () => {
    const res = await defs.linkStory({ context: { accountId: 'u' }, payload: { storyKey: 'SYM-5' } });
    expect(res.error.code).toBe('INVALID_INPUT');
  });
});
