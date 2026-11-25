/**
 * getAgreedExamples resolver tests (comparison-engine task 7.1; R-CE-6.1, R-CE-6.2).
 *
 * Real pieces: the resolver, agreedExamplesReader and jiraWriter.
 * Fake: ONLY @forge/api (asUser / asApp spies). asApp must never be called.
 */
import { getAgreedExamples } from './index';

// Names must start with "mock" so jest allows them inside the factory.
const mockUserRequest = jest.fn();
const mockAppRequest = jest.fn();

jest.mock('@forge/api', () => ({
  __esModule: true,
  default: {
    asUser: () => ({ requestJira: (...args) => mockUserRequest(...args) }),
    asApp: () => ({ requestJira: (...args) => mockAppRequest(...args) }),
  },
  route: (strings, ...values) =>
    strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
}));
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

const PROPERTY = {
  schemaVersion: 1,
  roundId: 'r1',
  status: 'DONE',
  approvedBy: 'pm-1',
  approvedAt: '2024-05-01T10:00:00.000Z',
  supersedes: null,
  examples: [{ id: 'e1', questionId: 'q1', given: 'G', when: 'W', then: 'T', secret: 'DROP-ME' }],
  internalNote: 'DROP-ME-TOO',
};

const call = (context, payload) =>
  getAgreedExamples({ context: { accountId: 'u1', ...context }, payload });
const panel = (key = 'KAN-1') => ({ extension: { issue: { key } } });

beforeEach(() => {
  mockUserRequest.mockReset();
  mockAppRequest.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('found: returns only the known fields, field by field', async () => {
  mockUserRequest.mockResolvedValue(json(200, { key: 'symmetry.agreedExamples', value: PROPERTY }));
  const result = await call(panel());
  expect(result).toEqual({
    found: true,
    schemaVersion: 1,
    version: 1,
    roundId: 'r1',
    approvedBy: 'pm-1',
    approvedAt: '2024-05-01T10:00:00.000Z',
    supersedes: null,
    examples: [{ id: 'e1', questionId: 'q1', given: 'G', when: 'W', then: 'T' }],
  });
  expect(JSON.stringify(result)).not.toContain('DROP-ME');
});

test('reads the property of the context issue with asUser, never asApp', async () => {
  mockUserRequest.mockResolvedValue(json(200, { value: PROPERTY }));
  await call(panel('KAN-7'));
  expect(mockUserRequest).toHaveBeenCalledTimes(1);
  expect(mockUserRequest.mock.calls[0][0]).toBe('/rest/api/3/issue/KAN-7/properties/symmetry.agreedExamples');
  expect(mockAppRequest).not.toHaveBeenCalled();
});

test('404: no property yet -> { found: false, examples: null }', async () => {
  mockUserRequest.mockResolvedValue(json(404, {}));
  expect(await call(panel())).toEqual({ found: false, examples: null });
});

test('read error: safe message, no Jira body leaked', async () => {
  mockUserRequest.mockResolvedValue({ status: 500, ok: false, json: async () => ({ leak: 'SECRET-BODY' }) });
  const result = await call(panel());
  expect(result.error.code).toBe('INTERNAL');
  expect(JSON.stringify(result)).not.toContain('SECRET-BODY');

  mockUserRequest.mockRejectedValue(new Error('socket SECRET-DETAIL'));
  const networkResult = await call(panel());
  expect(networkResult.error.code).toBe('INTERNAL');
  expect(JSON.stringify(networkResult)).not.toContain('SECRET-DETAIL');
});

test('malformed property: treated as not found, flagged malformed', async () => {
  for (const value of ['text', 42, [], { schemaVersion: 1, roundId: 'r1', examples: 'nope' }, { roundId: 'r1', examples: [] }]) {
    mockUserRequest.mockResolvedValue(json(200, { value }));
    expect(await call(panel())).toEqual({ found: false, examples: null, malformed: true });
  }
});

test('malformed entries inside examples are dropped or blanked, not crashed on', async () => {
  const value = { ...PROPERTY, examples: [null, 'x', { id: 'e2', given: 5, when: 'W' }] };
  mockUserRequest.mockResolvedValue(json(200, { value }));
  const result = await call(panel());
  expect(result.examples).toEqual([{ id: 'e2', questionId: '', given: '', when: 'W', then: '' }]);
});

test('newer schemaVersion: returns safe fields plus unsupportedSchemaVersion', async () => {
  mockUserRequest.mockResolvedValue(json(200, { value: { ...PROPERTY, schemaVersion: 2 } }));
  const result = await call(panel());
  expect(result.found).toBe(true);
  expect(result.schemaVersion).toBe(2);
  expect(result.unsupportedSchemaVersion).toBe(true);
  expect(result.examples).toHaveLength(1);
});

test('context issue key beats the payload key', async () => {
  mockUserRequest.mockResolvedValue(json(404, {}));
  await call(panel('KAN-1'), { issueKey: 'OTH-9' });
  expect(mockUserRequest.mock.calls[0][0]).toContain('/issue/KAN-1/');
});

test('payload key is used as a fallback when valid (project page)', async () => {
  mockUserRequest.mockResolvedValue(json(404, {}));
  await call({ extension: { project: { key: 'KAN' } } }, { issueKey: 'KAN-3' });
  expect(mockUserRequest.mock.calls[0][0]).toContain('/issue/KAN-3/');
});

test('invalid or missing payload key is rejected before any Jira call', async () => {
  for (const issueKey of ['kan-1', 'KAN-1/../x', 'KAN-1?x=1', '', undefined, 5, 'KAN-0']) {
    const result = await call({ extension: { project: { key: 'KAN' } } }, { issueKey });
    expect(result.error.code).toBe('INVALID_INPUT');
  }
  expect(mockUserRequest).not.toHaveBeenCalled();
  expect(mockAppRequest).not.toHaveBeenCalled();
});
