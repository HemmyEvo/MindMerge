/**
 * bugCheckService.submitReading (task 6.1): validation, snapshot, enqueue.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createBugCheckService, BUG_COMPARISON_QUEUE } from './bugCheckService';

function setup({ status = 'LINKED', enqueue, issue } = {}) {
  const store = new Map([
    ['100', { status, bugKey: 'BUG-1', bugIssueId: '100', storyKey: 'SYM-5', examples: [] }],
  ]);
  const repo = {
    getBugCheckIdByKey: jest.fn(async (k) => (k === 'BUG-1' ? '100' : null)),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
    saveBugCheck: jest.fn(async (c) => { store.set(c.bugIssueId, c); return c; }),
  };
  const audit = jest.fn(async () => {});
  const enq = enqueue || jest.fn(async () => {});
  const jira = {
    getIssue: jest.fn(async () => ({
      ok: true,
      status: 200,
      data: issue || {
        fields: {
          summary: 'Login fails',
          description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Steps: click' }] }] },
        },
      },
    })),
  };
  const service = createBugCheckService({
    repo, audit, now: () => 'T1', enqueue: enq, getJiraClient: () => jira,
  });
  return { service, repo, audit, enq, store, jira };
}

describe('bugCheckService.submitReading', () => {
  test('exports the queue name the manifest uses', () => {
    expect(BUG_COMPARISON_QUEUE).toBe('bug-comparison');
  });

  test('stores reading and QA snapshot, enqueues only the id, audits without text', async () => {
    const { service, store, enq, audit } = setup();
    const res = await service.submitReading({ bugKey: 'BUG-1', reading: 'Should show an error', accountId: 'dev1' });
    expect(res.status).toBe('READING_SUBMITTED');
    expect(store.get('100')).toMatchObject({
      status: 'READING_SUBMITTED',
      reading: 'Should show an error',
      developerAccountId: 'dev1',
      qaReport: { summary: 'Login fails', description: 'Steps: click' },
    });
    expect(enq).toHaveBeenCalledTimes(1);
    expect(enq).toHaveBeenCalledWith('bug-comparison', { bugIssueId: '100' });
    const entry = audit.mock.calls[0][0];
    expect(entry.action).toBe('BUG_READING_SUBMITTED');
    expect(JSON.stringify(entry)).not.toMatch(/Should show an error|Login fails/);
  });

  test('rejects wrong status, empty and over-long readings', async () => {
    await expect(setup({ status: 'NEW' }).service.submitReading({ bugKey: 'BUG-1', reading: 'x', accountId: 'd' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(setup({ status: 'COMPLETE' }).service.submitReading({ bugKey: 'BUG-1', reading: 'x', accountId: 'd' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    const { service, repo } = setup();
    await expect(service.submitReading({ bugKey: 'BUG-1', reading: '   ', accountId: 'd' }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.submitReading({ bugKey: 'BUG-1', reading: 'a'.repeat(4001), accountId: 'd' }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('caps each QA report field at 4,000 characters', async () => {
    const { service, store } = setup({ issue: { fields: { summary: 's'.repeat(5000), description: 'd'.repeat(5000) } } });
    await service.submitReading({ bugKey: 'BUG-1', reading: 'r', accountId: 'd' });
    expect(store.get('100').qaReport.summary).toHaveLength(4000);
    expect(store.get('100').qaReport.description).toHaveLength(4000);
  });

  test('enqueue failure keeps the record, flags it, and resubmit re-enqueues', async () => {
    const enqueue = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, store } = setup({ enqueue });
    const first = await service.submitReading({ bugKey: 'BUG-1', reading: 'r', accountId: 'd' });
    expect(first.status).toBe('READING_SUBMITTED');
    expect(store.get('100').enqueueFailed).toBe(true);
    await service.submitReading({ bugKey: 'BUG-1', reading: 'r', accountId: 'd' });
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(store.get('100').enqueueFailed).toBe(false);
    spy.mockRestore();
  });
});
