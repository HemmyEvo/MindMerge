/**
 * jiraClient.getMyPermissions (test-and-bug-check task 4.3).
 * The Forge api is mocked; `route` URL-encodes each interpolated value.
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
        return response;
      },
    };
  };
  api.asApp = () => {
    calls.asApp += 1;
    throw new Error('asApp must not be used for permission reads');
  };
  return calls;
}

describe('getMyPermissions', () => {
  it('sends an encoded GET through asUser and returns the data', async () => {
    const body = { permissions: { EDIT_ISSUES: { havePermission: true } } };
    const calls = mockApi({ ok: true, status: 200, json: async () => body });
    const res = await createJiraClient().getMyPermissions('ABC-1', ['EDIT_ISSUES']);
    expect(calls.asUser).toBe(1);
    expect(calls.asApp).toBe(0);
    const [url, opts] = calls.requests[0];
    expect(url).toBe('/rest/api/3/mypermissions?issueKey=ABC-1&permissions=EDIT_ISSUES');
    expect(opts.method).toBeUndefined();
    expect(res).toEqual({ ok: true, status: 200, data: body });
  });

  it('maps an HTTP error without throwing', async () => {
    mockApi({ ok: false, status: 404, json: async () => { throw new Error('x'); } });
    const res = await createJiraClient().getMyPermissions('ABC-1', ['EDIT_ISSUES']);
    expect(res).toEqual({ ok: false, status: 404, data: null });
  });
});
