/**
 * Tests for userDirectoryService (task 4.4). The Jira client is a plain fake.
 */
import { createUserDirectoryService } from './userDirectoryService';
import { ErrorCodes } from '../lib/errors';

const ok = (data) => ({ ok: true, status: 200, data });
const fail = (status) => ({ ok: false, status, data: null });

function build({ search = ok([]), bulk = ok([]) } = {}) {
  const client = {
    searchUsers: jest.fn(async () => search),
    getUsersByIds: jest.fn(async () => bulk),
  };
  return { client, service: createUserDirectoryService({ client }) };
}

async function codeOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error.code;
  }
  return null;
}

describe('searchUsers', () => {
  test.each([[undefined], [42], [''], [' a '], ['x'.repeat(101)]])(
    'rejects bad query %p without calling Jira',
    async (query) => {
      const { client, service } = build();
      expect(await codeOf(service.searchUsers({ query }))).toBe(ErrorCodes.INVALID_INPUT);
      expect(client.searchUsers).not.toHaveBeenCalled();
    },
  );

  test('trims the query and drops extra fields', async () => {
    const { client, service } = build({
      search: ok([
        {
          accountId: 'a1',
          displayName: 'Ann',
          active: true,
          emailAddress: 'ann@example.com',
          avatarUrls: { '48x48': 'x' },
          groups: { items: [] },
        },
      ]),
    });
    const result = await service.searchUsers({ query: '  an ' });
    expect(client.searchUsers).toHaveBeenCalledWith('an');
    expect(result).toEqual({ users: [{ accountId: 'a1', displayName: 'Ann', active: true }] });
  });

  test('flags inactive users and skips entries without accountId', async () => {
    const { service } = build({
      search: ok([{ accountId: 'a1', displayName: 'Old', active: false }, { displayName: 'No id' }, null]),
    });
    const result = await service.searchUsers({ query: 'ol' });
    expect(result.users).toEqual([{ accountId: 'a1', displayName: 'Old', active: false }]);
  });

  test('caps results at 10', async () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ accountId: `id${i}`, displayName: `U${i}`, active: true }));
    const { service } = build({ search: ok(many) });
    expect((await service.searchUsers({ query: 'uu' })).users).toHaveLength(10);
  });

  test('empty list is a normal result', async () => {
    const { service } = build();
    expect(await service.searchUsers({ query: 'zz' })).toEqual({ users: [] });
  });

  test('maps 401/403 to FORBIDDEN, other failures to INTERNAL', async () => {
    expect(await codeOf(build({ search: fail(403) }).service.searchUsers({ query: 'ab' }))).toBe(ErrorCodes.FORBIDDEN);
    expect(await codeOf(build({ search: fail(401) }).service.searchUsers({ query: 'ab' }))).toBe(ErrorCodes.FORBIDDEN);
    expect(await codeOf(build({ search: fail(500) }).service.searchUsers({ query: 'ab' }))).toBe(ErrorCodes.INTERNAL);
    expect(await codeOf(build({ search: ok(null) }).service.searchUsers({ query: 'ab' }))).toBe(ErrorCodes.INTERNAL);
  });

  test('a thrown client error becomes INTERNAL without its message', async () => {
    const service = createUserDirectoryService({
      client: { searchUsers: async () => { throw new Error('boom secret'); } },
    });
    try {
      await service.searchUsers({ query: 'ab' });
    } catch (error) {
      expect(error.code).toBe(ErrorCodes.INTERNAL);
      expect(error.message).not.toContain('secret');
    }
    expect.assertions(2);
  });
});

describe('getUsers', () => {
  test.each([
    [undefined],
    ['abc'],
    [[]],
    [[1]],
    [['bad id']],
    [['a/b']],
    [['x'.repeat(129)]],
    [Array.from({ length: 11 }, (_, i) => `id${i}`)],
  ])('rejects bad accountIds %p without calling Jira', async (accountIds) => {
    const { client, service } = build();
    expect(await codeOf(service.getUsers({ accountIds }))).toBe(ErrorCodes.INVALID_INPUT);
    expect(client.getUsersByIds).not.toHaveBeenCalled();
  });

  test('returns only accountId and displayName', async () => {
    const { client, service } = build({
      bulk: ok([
        { accountId: '557058:abc-1', displayName: 'Ann', active: true, emailAddress: 'a@b.c', avatarUrls: {} },
      ]),
    });
    const result = await service.getUsers({ accountIds: ['557058:abc-1'] });
    expect(client.getUsersByIds).toHaveBeenCalledWith(['557058:abc-1']);
    expect(result).toEqual({ users: [{ accountId: '557058:abc-1', displayName: 'Ann' }] });
  });

  test('caps results at 10', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ accountId: `id${i}`, displayName: `U${i}` }));
    const { service } = build({ bulk: ok(many) });
    const ids = Array.from({ length: 10 }, (_, i) => `id${i}`);
    expect((await service.getUsers({ accountIds: ids })).users).toHaveLength(10);
  });

  test('maps failures like searchUsers', async () => {
    expect(await codeOf(build({ bulk: fail(403) }).service.getUsers({ accountIds: ['a1'] }))).toBe(ErrorCodes.FORBIDDEN);
    expect(await codeOf(build({ bulk: fail(500) }).service.getUsers({ accountIds: ['a1'] }))).toBe(ErrorCodes.INTERNAL);
  });
});
