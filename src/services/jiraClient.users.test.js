/**
 * jiraClient user reads (global-page-ui task 4.3, R-GP-18.4 to 18.6).
 * The Forge api is mocked; `route` mimics the real one by URL-encoding each
 * interpolated value.
 */
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: {},
  route: (strings, ...values) =>
    strings.reduce((out, part, i) => out + part + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
  assumeTrustedRoute: (s) => s,
}));

import api from '@forge/api';
import { createJiraClient } from './jiraClient';

function mockApi(response) {
  const calls = { asUser: 0, asApp: 0, requests: [] };
  api.asUser = () => {
    calls.asUser += 1;
    return {
      requestJira: async (...a) => {
        calls.requests.push(a);
        if (response instanceof Error) throw response;
        return response;
      },
    };
  };
  api.asApp = () => {
    calls.asApp += 1;
    throw new Error('asApp must not be used for user reads');
  };
  return calls;
}

const okResponse = (body, status = 200) => ({ ok: true, status, json: async () => body });

describe('searchUsers', () => {
  it('encodes the query, sets maxResults=10, and uses a GET via asUser', async () => {
    const calls = mockApi(okResponse([{ accountId: 'a1', displayName: 'Ann', active: true }]));
    const res = await createJiraClient().searchUsers('an&n o');
    expect(calls.asUser).toBe(1);
    expect(calls.asApp).toBe(0);
    const [url, opts] = calls.requests[0];
    expect(url).toBe('/rest/api/3/user/search?query=an%26n%20o&maxResults=10');
    expect(opts.method).toBeUndefined(); // default GET
    expect(res).toEqual({ ok: true, status: 200, data: [{ accountId: 'a1', displayName: 'Ann', active: true }] });
  });

  it('maps an HTTP error to { ok:false, status } without throwing', async () => {
    mockApi({ ok: false, status: 403, json: async () => ({ errorMessages: ['no'] }) });
    const res = await createJiraClient().searchUsers('ann');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });

  it('survives a non-JSON body', async () => {
    mockApi({ ok: false, status: 401, json: async () => { throw new Error('bad json'); } });
    const res = await createJiraClient().searchUsers('ann');
    expect(res).toEqual({ ok: false, status: 401, data: null });
  });
});

describe('getUsersByIds', () => {
  it('sends one encoded accountId parameter per ID and unwraps values', async () => {
    const calls = mockApi(okResponse({ values: [{ accountId: 'a1', displayName: 'Ann' }] }));
    const res = await createJiraClient().getUsersByIds(['a1', '70121:b/2']);
    const [url, opts] = calls.requests[0];
    expect(url).toBe('/rest/api/3/user/bulk?accountId=a1&accountId=70121%3Ab%2F2&maxResults=10');
    expect(opts.method).toBeUndefined();
    expect(calls.asApp).toBe(0);
    expect(res.data).toEqual([{ accountId: 'a1', displayName: 'Ann' }]);
  });

  it('dedupes, drops blanks, and caps at 10 IDs', async () => {
    const calls = mockApi(okResponse({ values: [] }));
    const ids = Array.from({ length: 12 }, (_, i) => `id${i}`);
    await createJiraClient().getUsersByIds(['id0', '', ...ids]);
    const url = calls.requests[0][0];
    expect(url.match(/accountId=/g)).toHaveLength(10);
    expect(url).not.toContain('id10');
  });

  it('makes no request for an empty list', async () => {
    const calls = mockApi(okResponse({ values: [] }));
    const res = await createJiraClient().getUsersByIds([]);
    expect(calls.requests).toHaveLength(0);
    expect(res).toEqual({ ok: true, status: 200, data: [] });
  });

  it('maps an HTTP error to data:null', async () => {
    mockApi({ ok: false, status: 500, json: async () => ({}) });
    const res = await createJiraClient().getUsersByIds(['a1']);
    expect(res).toEqual({ ok: false, status: 500, data: null });
  });
});
