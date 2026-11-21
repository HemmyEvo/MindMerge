/**
 * bugCheckService.overrideVerdict (task 6.5).
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createBugCheckService } from './bugCheckService';

function setup({ status = 'COMPLETE', canEdit = false } = {}) {
  const store = new Map([
    ['100', {
      status, bugKey: 'BUG-1', bugIssueId: '100', developerAccountId: 'dev1',
      reading: 'secret reading', aiVerdict: 'DIFFERENT', verdict: 'DIFFERENT',
    }],
  ]);
  const repo = {
    getBugCheckIdByKey: jest.fn(async (k) => (k === 'BUG-1' ? '100' : null)),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
    saveBugCheck: jest.fn(async (c) => { store.set(c.bugIssueId, c); return c; }),
  };
  const audit = jest.fn(async () => {});
  const jira = {
    getMyPermissions: jest.fn(async () => ({
      ok: true, data: { permissions: { EDIT_ISSUES: { havePermission: canEdit } } },
    })),
  };
  const service = createBugCheckService({ repo, audit, now: () => 'T2', getJiraClient: () => jira });
  return { service, repo, audit, store, jira };
}

describe('bugCheckService.overrideVerdict', () => {
  test('developer overrides: keeps aiVerdict, sets overriddenBy, audits from/to/ai', async () => {
    const { service, store, audit, jira } = setup();
    await service.overrideVerdict({ bugKey: 'BUG-1', verdict: 'SAME', accountId: 'dev1' });
    expect(store.get('100')).toMatchObject({ verdict: 'SAME', aiVerdict: 'DIFFERENT', overriddenBy: 'dev1' });
    expect(jira.getMyPermissions).not.toHaveBeenCalled();
    const entry = audit.mock.calls[0][0];
    expect(entry.action).toBe('BUG_VERDICT_OVERRIDDEN');
    expect(entry.detail).toMatchObject({ from: 'DIFFERENT', to: 'SAME', aiVerdict: 'DIFFERENT' });
    expect(JSON.stringify(entry)).not.toMatch(/secret reading/);
  });

  test('a non-developer with EDIT_ISSUES may override', async () => {
    const { service, store } = setup({ canEdit: true });
    await service.overrideVerdict({ bugKey: 'BUG-1', verdict: 'UNCLEAR', accountId: 'pm1' });
    expect(store.get('100').overriddenBy).toBe('pm1');
  });

  test('a non-developer without EDIT_ISSUES is forbidden and nothing is written', async () => {
    const { service, repo, audit } = setup({ canEdit: false });
    await expect(service.overrideVerdict({ bugKey: 'BUG-1', verdict: 'SAME', accountId: 'x' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  test('rejects wrong status and invalid verdict', async () => {
    await expect(setup({ status: 'READING_SUBMITTED' }).service
      .overrideVerdict({ bugKey: 'BUG-1', verdict: 'SAME', accountId: 'dev1' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(setup().service.overrideVerdict({ bugKey: 'BUG-1', verdict: 'MAYBE', accountId: 'dev1' }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
