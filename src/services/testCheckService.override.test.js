/**
 * testCheckService.overrideLabel (task 4.3): edit permission, label rules,
 * audit, and the AI label being kept.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createTestCheckService } from './testCheckService';

function setup({ canEdit = true, status = 'COMPLETE', permsOk = true } = {}) {
  const state = {
    check: { id: 'c1', issueKey: 'SYM-1', status, roundId: 'r1' },
    result: {
      examples: [{ exampleId: 'e1', aiLabel: 'MISSING', label: 'MISSING', testIds: [], reason: 'r', overriddenBy: null }],
      unmatched: [{ testId: 'c1:t1', aiLabel: 'UNMATCHED', label: 'UNMATCHED', overriddenBy: null }],
    },
  };
  const repo = {
    getTestCheck: jest.fn(async (id) => (id === 'c1' ? state.check : null)),
    getTestCheckResult: jest.fn(async () => state.result),
    saveTestCheckResult: jest.fn(async (id, r) => { state.result = r; }),
  };
  const audit = jest.fn(async () => {});
  const getMyPermissions = jest.fn(async () => ({
    ok: permsOk,
    status: permsOk ? 200 : 500,
    data: { permissions: { EDIT_ISSUES: { havePermission: canEdit } } },
  }));
  const service = createTestCheckService({
    repo, audit, getMyPermissions,
    readExamples: jest.fn(), enqueue: jest.fn(), now: () => 't', newId: () => 'x',
  });
  return { service, state, repo, audit, getMyPermissions };
}

const base = { testCheckId: 'c1', targetType: 'EXAMPLE', targetId: 'e1', label: 'COVERED', accountId: 'u1', issueKey: 'SYM-1' };

describe('overrideLabel', () => {
  test('sets label and overriddenBy, keeps aiLabel, and audits ids and labels only', async () => {
    const { service, state, audit, getMyPermissions } = setup();
    await service.overrideLabel(base);
    expect(getMyPermissions).toHaveBeenCalledWith('SYM-1', ['EDIT_ISSUES']);
    expect(state.result.examples[0]).toMatchObject({ aiLabel: 'MISSING', label: 'COVERED', overriddenBy: 'u1' });
    expect(audit).toHaveBeenCalledTimes(1);
    const entry = audit.mock.calls[0][0];
    expect(entry.action).toBe('TEST_LABEL_OVERRIDDEN');
    expect(entry.actorAccountId).toBe('u1');
    expect(entry.detail).toEqual({ testCheckId: 'c1', targetType: 'EXAMPLE', targetId: 'e1', from: 'MISSING', to: 'COVERED' });
  });

  test('overrides an unmatched test', async () => {
    const { service, state } = setup();
    await service.overrideLabel({ ...base, targetType: 'TEST', targetId: 'c1:t1', label: 'COVERED' });
    expect(state.result.unmatched[0]).toMatchObject({ aiLabel: 'UNMATCHED', label: 'COVERED', overriddenBy: 'u1' });
  });

  test('refuses a caller without edit permission, or when the permission read fails', async () => {
    for (const opts of [{ canEdit: false }, { permsOk: false }]) {
      const { service, repo, audit } = setup(opts);
      await expect(service.overrideLabel(base)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(repo.saveTestCheckResult).not.toHaveBeenCalled();
      expect(audit).not.toHaveBeenCalled();
    }
  });

  test('rejects invalid labels and target types', async () => {
    const { service } = setup();
    await expect(service.overrideLabel({ ...base, label: 'UNMATCHED' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.overrideLabel({ ...base, label: 'NOPE' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.overrideLabel({ ...base, targetType: 'X' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('NOT_FOUND for an unknown check, another issue, or unknown target; INVALID_STATE when not complete', async () => {
    const { service } = setup();
    await expect(service.overrideLabel({ ...base, testCheckId: 'zz' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.overrideLabel({ ...base, issueKey: 'OTHER-1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.overrideLabel({ ...base, targetId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const pending = setup({ status: 'PENDING' });
    await expect(pending.service.overrideLabel(base)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});
