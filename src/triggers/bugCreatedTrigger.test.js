/**
 * bugCreatedTrigger: Bug filter from the payload only, both spellings of the
 * issue type field, and no @forge/api import.
 */
import fs from 'fs';
import path from 'path';
import { createBugCreatedHandler } from './bugCreatedTrigger';
import { createBugCheckService } from '../services/bugCheckService';

// Spies on both Forge request entry points. The trigger must never call either:
// it has no user session (asUser) and needs no Jira read (asApp).
const mockAsApp = jest.fn();
const mockAsUser = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: {},
  asApp: (...a) => mockAsApp(...a),
  asUser: (...a) => mockAsUser(...a),
  route: (s, ...v) => s.reduce((acc, p, i) => acc + p + (v[i] ?? ''), ''),
}));

function setup() {
  const service = { recordCreatedBug: jest.fn(async () => ({ created: true })) };
  const handler = createBugCreatedHandler({ service, log: jest.fn() });
  return { service, handler };
}

const event = (fields) => ({ issue: { id: '10001', key: 'SYM-9', fields } });

describe('bugCreatedTrigger', () => {
  test.each([
    ['issuetype', { issuetype: { name: 'Bug' } }],
    ['issueType', { issueType: { name: 'Bug' } }],
  ])('records a Bug when the payload uses %s', async (_label, fields) => {
    const { service, handler } = setup();
    expect(await handler(event(fields))).toEqual({ status: 'created' });
    expect(service.recordCreatedBug).toHaveBeenCalledWith({ bugIssueId: '10001', bugKey: 'SYM-9' });
  });

  test('ignores non-Bugs, missing type, and missing issue', async () => {
    const { service, handler } = setup();
    expect((await handler(event({ issuetype: { name: 'Story' } }))).reason).toBe('not-a-bug');
    expect((await handler(event({}))).reason).toBe('not-a-bug');
    expect((await handler({})).reason).toBe('no-issue');
    expect(service.recordCreatedBug).not.toHaveBeenCalled();
  });

  test('reports a duplicate delivery as skipped', async () => {
    const { service, handler } = setup();
    service.recordCreatedBug.mockResolvedValue({ created: false });
    expect((await handler(event({ issuetype: { name: 'Bug' } }))).status).toBe('skipped');
  });

  describe('with the real service and an in-memory repository', () => {
    function wire() {
      const records = new Map();
      const pointers = new Map();
      const repo = {
        getBugCheck: jest.fn(async (id) => records.get(id) || null),
        saveBugCheck: jest.fn(async (rec) => { records.set(rec.bugIssueId, { ...rec }); }),
        setBugCheckIdByKey: jest.fn(async (key, id) => { pointers.set(key, id); }),
      };
      const audit = jest.fn(async () => {});
      const service = createBugCheckService({ repo, audit, now: () => '2025-01-01T00:00:00.000Z' });
      const handler = createBugCreatedHandler({ service, log: jest.fn() });
      return { records, repo, audit, handler };
    }
    const bugEvent = event({ issuetype: { name: 'Bug' } });

    beforeEach(() => { mockAsApp.mockClear(); mockAsUser.mockClear(); });

    test('same event twice gives one NEW record; asApp and asUser are never called', async () => {
      const { records, repo, audit, handler } = wire();
      expect(await handler(bugEvent)).toEqual({ status: 'created' });
      expect((await handler(bugEvent)).status).toBe('skipped');
      expect(records.size).toBe(1);
      expect(records.get('10001')).toMatchObject({ status: 'NEW', bugKey: 'SYM-9' });
      expect(repo.saveBugCheck).toHaveBeenCalledTimes(1);
      expect(audit).toHaveBeenCalledTimes(1);
      expect(mockAsApp).not.toHaveBeenCalled();
      expect(mockAsUser).not.toHaveBeenCalled();
    });

    test('a redelivery does not overwrite a record that has moved to LINKED', async () => {
      const { records, repo, handler } = wire();
      await handler(bugEvent);
      records.set('10001', { ...records.get('10001'), status: 'LINKED', storyKey: 'SYM-1' });
      repo.saveBugCheck.mockClear();

      expect((await handler(bugEvent)).status).toBe('skipped');
      expect(repo.saveBugCheck).not.toHaveBeenCalled();
      expect(records.get('10001')).toMatchObject({ status: 'LINKED', storyKey: 'SYM-1' });
    });

    test('a non-Bug event creates nothing and calls no Jira API', async () => {
      const { records, repo, handler } = wire();
      const res = await handler(event({ issuetype: { name: 'Story' } }));
      expect(res.reason).toBe('not-a-bug');
      expect(records.size).toBe(0);
      expect(repo.saveBugCheck).not.toHaveBeenCalled();
      expect(mockAsApp).not.toHaveBeenCalled();
      expect(mockAsUser).not.toHaveBeenCalled();
    });
  });

  test('source has no @forge/api import', () => {
    const src = fs.readFileSync(path.join(__dirname, 'bugCreatedTrigger.js'), 'utf8');
    expect(src).not.toMatch(/@forge\/api/);
  });
});
