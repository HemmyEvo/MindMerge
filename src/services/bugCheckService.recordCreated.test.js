/**
 * bugCheckService.recordCreatedBug: creates once, idempotent on duplicates.
 * Uses an in-memory fake repository (no Forge runtime).
 */
import { createBugCheckService } from './bugCheckService';

function setup() {
  const store = { checks: {}, pointers: {} };
  const repo = {
    getBugCheck: jest.fn(async (id) => store.checks[id] || null),
    saveBugCheck: jest.fn(async (c) => { store.checks[c.bugIssueId] = { ...c }; }),
    setBugCheckIdByKey: jest.fn(async (k, id) => { store.pointers[k] = id; }),
  };
  const audit = jest.fn(async () => {});
  const service = createBugCheckService({ repo, audit, now: () => '2025-01-01T00:00:00.000Z' });
  return { service, repo, audit, store };
}

describe('recordCreatedBug', () => {
  test('saves a NEW record, the key pointer, and one APP audit entry', async () => {
    const { service, store, audit } = setup();
    expect(await service.recordCreatedBug({ bugIssueId: '10001', bugKey: 'SYM-9' })).toEqual({ created: true });
    expect(store.checks['10001']).toEqual({
      status: 'NEW', bugKey: 'SYM-9', bugIssueId: '10001', createdAt: '2025-01-01T00:00:00.000Z',
    });
    expect(store.pointers['SYM-9']).toBe('10001');
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'BUG_CHECK_CREATED', actorType: 'APP' });
  });

  test('second delivery returns created:false and writes nothing', async () => {
    const { service, repo, audit } = setup();
    await service.recordCreatedBug({ bugIssueId: '10001', bugKey: 'SYM-9' });
    const res = await service.recordCreatedBug({ bugIssueId: '10001', bugKey: 'SYM-9' });
    expect(res).toEqual({ created: false });
    expect(repo.saveBugCheck).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
  });

  test('missing id or key stores nothing', async () => {
    const { service, repo } = setup();
    expect(await service.recordCreatedBug({ bugIssueId: '', bugKey: 'SYM-9' })).toEqual({ created: false });
    expect(await service.recordCreatedBug({ bugIssueId: '1' })).toEqual({ created: false });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
  });
});
