/**
 * Tests for the three global-page resolvers (global-page-ui task 4.5):
 * listAllMyRounds, searchUsers, getUsers.
 *
 * The services are mocked: these tests only prove the resolver layer passes
 * the SIGNED context identity, ignores identity fields in the payload, maps
 * errors through toResolverError, and that the names are defined.
 */
import fs from 'fs';
import path from 'path';
import { AppError, ErrorCodes } from '../lib/errors';
import { roundService } from '../services/roundService';
import { userDirectoryService } from '../services/userDirectoryService';
import { storySearchService } from '../services/storySearchService';
import { listAllMyRounds, searchUsers, getUsers, searchStories } from './index';

jest.mock('../services/roundService', () => ({
  roundService: { listAllMyRounds: jest.fn() },
}));

jest.mock('../services/userDirectoryService', () => ({
  userDirectoryService: { searchUsers: jest.fn(), getUsers: jest.fn() },
}));

jest.mock('../services/storySearchService', () => ({
  storySearchService: { searchStories: jest.fn() },
}));

// A global page context: no issue and no project.
const ctx = { accountId: 'ctx-user', cloudId: 'cloud-1', extension: { type: 'jira:globalPage' } };

beforeEach(() => jest.clearAllMocks());

describe('listAllMyRounds', () => {
  test('passes the context accountId and ignores identity fields in the payload', async () => {
    roundService.listAllMyRounds.mockResolvedValue({ rounds: [], truncated: false });
    const res = await listAllMyRounds({
      context: ctx,
      payload: { accountId: 'evil', pmAccountId: 'evil', actorAccountId: 'evil', userId: 'evil' },
    });
    expect(roundService.listAllMyRounds).toHaveBeenCalledWith({ accountId: 'ctx-user' });
    expect(res).toEqual({ rounds: [], truncated: false });
  });

  test('a service error maps to { error: { code, message } }', async () => {
    roundService.listAllMyRounds.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'nope'));
    expect(await listAllMyRounds({ context: ctx, payload: {} })).toEqual({
      error: { code: 'FORBIDDEN', message: 'nope' },
    });
  });

  test('a missing context accountId is FORBIDDEN and the service is not called', async () => {
    const res = await listAllMyRounds({ context: { cloudId: 'c' }, payload: { accountId: 'evil' } });
    expect(res.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(roundService.listAllMyRounds).not.toHaveBeenCalled();
  });
});

describe('searchUsers', () => {
  test('passes only { query } and ignores identity fields', async () => {
    userDirectoryService.searchUsers.mockResolvedValue({ users: [] });
    await searchUsers({ context: ctx, payload: { query: 'ann', accountId: 'evil', extra: 'x' } });
    expect(userDirectoryService.searchUsers).toHaveBeenCalledWith({ query: 'ann' });
  });

  test('a service error maps through toResolverError, unknown errors become INTERNAL', async () => {
    userDirectoryService.searchUsers.mockRejectedValueOnce(new AppError(ErrorCodes.INVALID_INPUT, 'too short'));
    expect(await searchUsers({ context: ctx, payload: { query: 'a' } })).toEqual({
      error: { code: 'INVALID_INPUT', message: 'too short' },
    });
    userDirectoryService.searchUsers.mockRejectedValueOnce(new Error('secret detail'));
    const res = await searchUsers({ context: ctx, payload: { query: 'ann' } });
    expect(res.error.code).toBe(ErrorCodes.INTERNAL);
    expect(JSON.stringify(res)).not.toContain('secret detail');
  });

  test('a missing context accountId is FORBIDDEN and the service is not called', async () => {
    const res = await searchUsers({ context: {}, payload: { query: 'ann' } });
    expect(res.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(userDirectoryService.searchUsers).not.toHaveBeenCalled();
  });
});

describe('getUsers', () => {
  test('passes only { accountIds } (the list is a lookup input, not the caller identity)', async () => {
    userDirectoryService.getUsers.mockResolvedValue({ users: [] });
    await getUsers({ context: ctx, payload: { accountIds: ['a1', 'a2'], accountId: 'evil' } });
    expect(userDirectoryService.getUsers).toHaveBeenCalledWith({ accountIds: ['a1', 'a2'] });
  });

  test('a service error maps through toResolverError', async () => {
    userDirectoryService.getUsers.mockRejectedValue(new AppError(ErrorCodes.INVALID_INPUT, 'bad ids'));
    expect(await getUsers({ context: ctx, payload: { accountIds: [] } })).toEqual({
      error: { code: 'INVALID_INPUT', message: 'bad ids' },
    });
  });

  test('a missing context accountId is FORBIDDEN and the service is not called', async () => {
    const res = await getUsers({ context: {}, payload: { accountIds: ['a1'] } });
    expect(res.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(userDirectoryService.getUsers).not.toHaveBeenCalled();
  });
});

describe('searchStories', () => {
  test('passes only { text, projectKey, cursor } and ignores identity and extra fields', async () => {
    storySearchService.searchStories.mockResolvedValue({ stories: [], nextPageToken: null });
    await searchStories({
      context: ctx,
      payload: { text: 'login', projectKey: 'ABC', cursor: 'c1', accountId: 'evil', pmAccountId: 'evil', extra: 'x' },
    });
    expect(storySearchService.searchStories).toHaveBeenCalledWith({ text: 'login', projectKey: 'ABC', cursor: 'c1' });
  });

  test('a successful call returns only stories and nextPageToken', async () => {
    const stories = [{ issueKey: 'ABC-1', summary: 'S' }];
    storySearchService.searchStories.mockResolvedValue({ stories, nextPageToken: 'next', leaked: 'x' });
    expect(await searchStories({ context: ctx, payload: {} })).toEqual({ stories, nextPageToken: 'next' });
  });

  test('a service error maps to { error }, unknown errors become INTERNAL', async () => {
    storySearchService.searchStories.mockRejectedValueOnce(new AppError(ErrorCodes.INVALID_INPUT, 'bad text'));
    expect(await searchStories({ context: ctx, payload: { text: 'x' } })).toEqual({
      error: { code: 'INVALID_INPUT', message: 'bad text' },
    });
    storySearchService.searchStories.mockRejectedValueOnce(new Error('secret detail'));
    const res = await searchStories({ context: ctx, payload: {} });
    expect(res.error.code).toBe(ErrorCodes.INTERNAL);
    expect(JSON.stringify(res)).not.toContain('secret detail');
  });
});

describe('resolver definitions', () => {
  test('the four names are defined in src/resolvers/index.js', () => {
    const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
    const defined = [...source.matchAll(/resolver\.define\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(defined).toEqual(expect.arrayContaining(['listAllMyRounds', 'searchUsers', 'getUsers', 'searchStories']));
  });
});
