/**
 * bugCheckService.startManual (task 5.5): manual start on an existing Bug.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createBugCheckService } from './bugCheckService';

function setup(typeName = 'Bug') {
  const store = new Map();
  const pointers = new Map();
  const repo = {
    getBugCheckIdByKey: jest.fn(async (k) => pointers.get(k) || null),
    setBugCheckIdByKey: jest.fn(async (k, id) => { pointers.set(k, id); }),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
    saveBugCheck: jest.fn(async (c) => { store.set(c.bugIssueId, c); return c; }),
  };
  const audit = jest.fn(async () => {});
  const jira = {
    getIssue: jest.fn(async () => ({
      ok: true, status: 200, data: { id: 10042, fields: { issuetype: { name: typeName } } },
    })),
  };
  const service = createBugCheckService({ repo, audit, now: () => 'T1', getJiraClient: () => jira });
  return { service, repo, store, pointers, jira };
}

describe('bugCheckService.startManual', () => {
  test('creates the record once and a second call returns the same record', async () => {
    const { service, repo, store } = setup();
    const first = await service.startManual({ bugKey: 'BUG-1', accountId: 'u1' });
    expect(first).toEqual({ status: 'NEW', created: true });
    const second = await service.startManual({ bugKey: 'BUG-1', accountId: 'u1' });
    expect(second).toEqual({ status: 'NEW', created: false });
    expect(repo.saveBugCheck).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(1);
  });

  test('a non-Bug is refused and nothing is saved', async () => {
    const { service, repo } = setup('Story');
    await expect(service.startManual({ bugKey: 'SYM-1', accountId: 'u1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('the trigger and the manual path produce the same record', async () => {
    const manual = setup();
    await manual.service.startManual({ bugKey: 'BUG-1', accountId: 'u1' });
    const trigger = setup();
    await trigger.service.recordCreatedBug({ bugIssueId: '10042', bugKey: 'BUG-1' });
    expect(manual.store.get('10042')).toEqual(trigger.store.get('10042'));
    expect(manual.pointers.get('BUG-1')).toBe(trigger.pointers.get('BUG-1'));
  });
});
