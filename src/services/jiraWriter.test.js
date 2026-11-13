/**
 * jiraWriter tests (R-CE-5.1, R-CE-5.7, R-CE-5.8). The Forge api is mocked.
 */
jest.mock('@forge/api', () => ({ __esModule: true, default: {}, route: (s) => s.join('') }));

import { createJiraWriter, assertNotJudge } from './jiraWriter';

// Fake `route`: encodes values like the real tagged template does.
const route = (strings, ...values) =>
  strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');

const res = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

function setup({ permission = res(200, { permissions: { EDIT_ISSUES: { havePermission: true } } }), put = res(200, {}) } = {}) {
  const userCalls = [];
  const appCalls = [];
  const api = {
    asUser: () => ({
      requestJira: async (...a) => {
        userCalls.push(a);
        if (permission instanceof Error) throw permission;
        return permission;
      },
    }),
    asApp: () => ({
      requestJira: async (...a) => {
        appCalls.push(a);
        if (put instanceof Error) throw put;
        return put;
      },
    }),
  };
  return { writer: createJiraWriter({ api, route }), userCalls, appCalls };
}

const round = { id: 'r1', mode: 'REAL', issueKey: 'SYM-1' };
const property = { schemaVersion: 1, roundId: 'r1', status: 'DONE', examples: [] };

describe('jiraWriter', () => {
  let errSpy;
  beforeEach(() => { errSpy = jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => errSpy.mockRestore());

  test('JUDGE round is blocked before any request', async () => {
    const { writer, userCalls, appCalls } = setup();
    await expect(writer.writeAgreedExamples({ round: { ...round, mode: 'JUDGE' }, property }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(userCalls).toHaveLength(0);
    expect(appCalls).toHaveLength(0);
    expect(() => assertNotJudge({ mode: 'JUDGE' })).toThrow();
    expect(() => assertNotJudge({ mode: 'REAL' })).not.toThrow();
  });

  test('permission denied -> FORBIDDEN and no PUT', async () => {
    const { writer, appCalls } = setup({
      permission: res(200, { permissions: { EDIT_ISSUES: { havePermission: false } } }),
    });
    await expect(writer.writeAgreedExamples({ round, property })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(appCalls).toHaveLength(0);
  });

  test('permission API failure -> safe error and no PUT', async () => {
    for (const permission of [res(500, { secret: 'leak' }), new Error('boom secret')]) {
      const { writer, appCalls } = setup({ permission });
      const err = await writer.writeAgreedExamples({ round, property }).catch((e) => e);
      expect(err.code).toBe('INTERNAL');
      expect(err.message).not.toMatch(/secret|boom/);
      expect(appCalls).toHaveLength(0);
    }
  });

  test('success: asUser for permission, asApp only for the PUT', async () => {
    const { writer, userCalls, appCalls } = setup({ put: res(201, {}) });
    const result = await writer.writeAgreedExamples({ round, issueKey: 'SYM-1', property });
    expect(result).toEqual({ ok: true, created: true });
    expect(userCalls).toHaveLength(1);
    expect(userCalls[0][0]).toBe('/rest/api/3/mypermissions?issueKey=SYM-1&permissions=EDIT_ISSUES');
    expect(appCalls).toHaveLength(1);
    expect(appCalls[0][0]).toBe('/rest/api/3/issue/SYM-1/properties/symmetry.agreedExamples');
    expect(appCalls[0][1].method).toBe('PUT');
    expect(JSON.parse(appCalls[0][1].body)).toEqual(property);
  });

  test('PUT failure maps to a safe error without the response body', async () => {
    const { writer } = setup({ put: res(400, { errorMessages: ['customer secret text'] }) });
    const err = await writer.writeAgreedExamples({ round, property }).catch((e) => e);
    expect(err.code).toBe('INTERNAL');
    expect(err.message).not.toMatch(/secret/);
    const logged = errSpy.mock.calls.flat().join(' ');
    expect(logged).toContain('400');
    expect(logged).not.toMatch(/secret/);
  });

  test('issue key goes through route (encoded)', async () => {
    const { writer, appCalls, userCalls } = setup();
    await writer.writeAgreedExamples({ round: { ...round, issueKey: 'X/../../y?z' }, property });
    expect(userCalls[0][0]).not.toContain('/../');
    expect(appCalls[0][0]).toContain(encodeURIComponent('X/../../y?z'));
  });

  test('rejects malformed property and mismatched issue key before any request', async () => {
    const { writer, userCalls } = setup();
    await expect(writer.writeAgreedExamples({ round, property: { roundId: 'r1' } }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(writer.writeAgreedExamples({ round, issueKey: 'OTHER-1', property }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(userCalls).toHaveLength(0);
  });

  test('a mismatched issueKey is rejected before any request (camelCase round key)', async () => {
    const { writer, userCalls, appCalls } = setup();
    await expect(writer.writeAgreedExamples({ round: { id: 'r1', mode: 'LIVE', issueKey: 'SYM-1' }, issueKey: 'SYM-2', property }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    // Legacy snake_case key is still honoured as a fallback.
    await expect(writer.writeAgreedExamples({ round: { id: 'r1', mode: 'LIVE', issue_key: 'SYM-1' }, issueKey: 'SYM-2', property }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(userCalls).toHaveLength(0);
    expect(appCalls).toHaveLength(0);
  });

  test('readAgreedExamples returns value, null on 404, safe error otherwise', async () => {
    expect(await setup({ permission: res(200, { key: 'k', value: { a: 1 } }) }).writer.readAgreedExamples('SYM-1'))
      .toEqual({ a: 1 });
    expect(await setup({ permission: res(404, {}) }).writer.readAgreedExamples('SYM-1')).toBeNull();
    await expect(setup({ permission: res(500, {}) }).writer.readAgreedExamples('SYM-1'))
      .rejects.toMatchObject({ code: 'INTERNAL' });
  });
});
