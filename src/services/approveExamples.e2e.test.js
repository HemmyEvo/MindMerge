/**
 * End-to-end approval tests (task 6.5; R-CE-5.2, R-CE-5.5, R-CE-5.7).
 *
 * Real pieces: the approveExamples resolver, resolutionService and jiraWriter.
 * Fakes: ONLY @forge/api (asUser / asApp spies + a `route` tag) and an
 * in-memory repository injected with setRepository().
 *
 * Why: the unit tests inject a fake writer, so they cannot prove that the
 * whole chain (identity -> PM check -> permission check -> PUT -> DONE) stays
 * inside the privacy rules. These tests do.
 */
import { setRepository } from '../storage/repository';
import { approveExamples as approveResolver } from '../resolvers/index';

// Names must start with "mock" so jest allows them inside the factory.
const mockUserRequest = jest.fn();
const mockAppRequest = jest.fn();

jest.mock('@forge/api', () => ({
  __esModule: true,
  default: {
    asUser: () => ({ requestJira: (...args) => mockUserRequest(...args) }),
    asApp: () => ({ requestJira: (...args) => mockAppRequest(...args) }),
  },
  // Same idea as the real tag: values are URL-encoded into the path.
  route: (strings, ...values) =>
    strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
}));
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const SECRET = 'TOP-SECRET-CUSTOMER-TEXT';
const PROPERTY_PATH = '/rest/api/3/issue/KAN-1/properties/symmetry.agreedExamples';

const json = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

function makeRepo({ mode = 'LIVE' } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode, status: 'RESOLVING', pmAccountId: 'pm-1', drafting: { state: 'READY' } };
  const audits = [];
  const questions = [{ id: 'q1', text: 'First?', position: 1 }, { id: 'q2', text: 'Second?', position: 2 }];
  const examples = [
    { questionId: 'q1', position: 1, given: 'g1', when: 'w1', then: 't1', origin: 'AI' },
    { questionId: 'q2', position: 1, given: 'g2', when: 'w2', then: 't2', origin: 'AI' },
  ].map((e) => ({ ...e, id: `r1:${e.questionId}:${e.position}`, roundId: 'r1' }));
  const repo = {
    getRound: async (id) => (id === 'r1' ? { ...round } : null),
    saveRound: async (r) => { round = { ...r }; return r; },
    getQuestions: async () => questions,
    listExamples: async () => examples,
    appendAudit: async (e) => { audits.push(e); return e; },
  };
  return { repo, audits, getRound: () => round };
}

const ctx = (accountId) => ({ accountId, cloudId: 'c1', extension: { issue: { key: 'KAN-1' } } });
const call = (accountId = 'pm-1', payload = {}) =>
  approveResolver({ context: ctx(accountId), payload: { roundId: 'r1', ...payload } });

/** Routes the fake Jira: permission GET, property GET (404), property PUT. */
function wireJira({ havePermission = true, putStatus = 200 } = {}) {
  mockUserRequest.mockImplementation(async (path) => {
    if (path.startsWith('/rest/api/3/mypermissions')) {
      return json(200, { permissions: { EDIT_ISSUES: { havePermission } } });
    }
    if (path === PROPERTY_PATH) return json(404, {});
    return json(500, {});
  });
  mockAppRequest.mockImplementation(async () =>
    putStatus >= 200 && putStatus < 300 ? json(putStatus, {}) : json(putStatus, { message: SECRET })
  );
}

/** Asserts asApp was used for nothing except (at most) the single property PUT. */
function expectAppOnlyForPut() {
  for (const [path, options] of mockAppRequest.mock.calls) {
    expect(path).toBe(PROPERTY_PATH);
    expect(options.method).toBe('PUT');
  }
}

let errorSpy;
beforeEach(() => {
  mockUserRequest.mockReset();
  mockAppRequest.mockReset();
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe('approveExamples end to end', () => {
  test('JUDGE round: zero Jira calls, DONE in the sandbox, sandbox-flagged audit', async () => {
    const fake = makeRepo({ mode: 'JUDGE' });
    setRepository(fake.repo);
    wireJira();

    const res = await call();

    expect(res).toMatchObject({ status: 'DONE', sandbox: true, approvedBy: 'pm-1' });
    expect(mockUserRequest).not.toHaveBeenCalled();
    expect(mockAppRequest).not.toHaveBeenCalled();
    expect(fake.getRound()).toMatchObject({ status: 'DONE', writeBack: { state: 'SKIPPED_SANDBOX' } });
    expect(fake.audits).toHaveLength(1);
    expect(fake.audits[0]).toMatchObject({ action: 'EXAMPLES_APPROVED', sandbox: true, actorAccountId: 'pm-1' });
  });

  test('LIVE happy path: one asApp PUT, approvedBy comes from the context, DONE and audited', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    wireJira();

    // The payload tries to name a different approver; it must be ignored.
    const res = await call('pm-1', { accountId: 'evil', approvedBy: 'evil', pmAccountId: 'evil' });

    expect(res).toMatchObject({ status: 'DONE', sandbox: false, approvedBy: 'pm-1' });

    // asUser: property read (404 -> supersedes null) and permission check.
    const userPaths = mockUserRequest.mock.calls.map((c) => c[0]);
    expect(userPaths).toContain(PROPERTY_PATH);
    expect(userPaths.some((p) => p.startsWith('/rest/api/3/mypermissions?issueKey=KAN-1&permissions=EDIT_ISSUES'))).toBe(true);
    expect(mockUserRequest.mock.calls.every(([, o]) => !o || !o.method || o.method === 'GET')).toBe(true);

    // asApp: exactly one PUT.
    expect(mockAppRequest).toHaveBeenCalledTimes(1);
    const [path, options] = mockAppRequest.mock.calls[0];
    expect(path).toBe(PROPERTY_PATH);
    expect(options.method).toBe('PUT');
    const body = JSON.parse(options.body);
    expect(body.approvedBy).toBe('pm-1');
    expect(typeof body.approvedAt).toBe('string');
    expect(body.supersedes).toBeNull();
    expect(body.examples).toHaveLength(2);
    expect(JSON.stringify(body)).not.toMatch(/evil/);

    expect(fake.getRound()).toMatchObject({ status: 'DONE', approvedBy: 'pm-1', writeBack: { state: 'WRITTEN' } });
    expect(fake.audits).toHaveLength(1);
    expect(fake.audits[0]).toMatchObject({ action: 'EXAMPLES_APPROVED', actorAccountId: 'pm-1', sandbox: false });
    expect(fake.audits[0].detail).toMatchObject({ approvedBy: 'pm-1', approvedAt: body.approvedAt });
    expectAppOnlyForPut();
  });

  test('permission denied: no asApp call, RESOLVING, FAILED, safe FORBIDDEN; then retry succeeds', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    wireJira({ havePermission: false });

    const res = await call();

    expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(mockAppRequest).not.toHaveBeenCalled();
    expect(fake.getRound()).toMatchObject({ status: 'RESOLVING', writeBack: { state: 'FAILED' } });
    expect(fake.audits.map((a) => a.action)).toEqual(['EXAMPLES_APPROVAL_FAILED']);
    expect(fake.audits[0].detail).toEqual({ stage: 'WRITE', code: 'FORBIDDEN' });

    wireJira({ havePermission: true });
    const retry = await call();
    expect(retry).toMatchObject({ status: 'DONE' });
    expect(mockAppRequest).toHaveBeenCalledTimes(1);
    expect(fake.getRound().status).toBe('DONE');
    expect(fake.audits.map((a) => a.action)).toEqual(['EXAMPLES_APPROVAL_FAILED', 'EXAMPLES_APPROVED']);
    expectAppOnlyForPut();
  });

  test('PUT 500 with a secret body: safe error, nothing leaked, RESOLVING; retry succeeds', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    wireJira({ putStatus: 500 });

    const res = await call();

    expect(res.error).toMatchObject({ code: 'INTERNAL' });
    expect(fake.getRound()).toMatchObject({ status: 'RESOLVING', writeBack: { state: 'FAILED' } });
    expect(fake.audits.map((a) => a.action)).toEqual(['EXAMPLES_APPROVAL_FAILED']);
    expect(fake.audits[0].detail).toEqual({ stage: 'WRITE', code: 'INTERNAL' });

    const everything = JSON.stringify([res, fake.audits, errorSpy.mock.calls]);
    expect(everything).not.toContain(SECRET);

    wireJira({ putStatus: 200 });
    await expect(call()).resolves.toMatchObject({ status: 'DONE' });
    expect(fake.getRound().status).toBe('DONE');
    expectAppOnlyForPut();
  });

  test.each([
    ['non-PM', 'dev-1', {}],
    ['non-PM forging accountId', 'dev-1', { accountId: 'pm-1' }],
    ['non-PM forging pmAccountId', 'dev-1', { pmAccountId: 'dev-1', accountId: 'pm-1' }],
  ])('%s: FORBIDDEN and zero Jira calls', async (_label, caller, extra) => {
    const fake = makeRepo();
    setRepository(fake.repo);
    wireJira();

    const res = await call(caller, extra);

    expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(mockUserRequest).not.toHaveBeenCalled();
    expect(mockAppRequest).not.toHaveBeenCalled();
    expect(fake.getRound().status).toBe('RESOLVING');
  });
});
