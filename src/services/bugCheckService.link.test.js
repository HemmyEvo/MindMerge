/**
 * bugCheckService.linkStory (task 5.4): access check, examples snapshot, re-link.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createBugCheckService } from './bugCheckService';

function setup({ viewStatus = 200, found = null, round = null } = {}) {
  const store = new Map([['100', { status: 'NEW', bugKey: 'BUG-1', bugIssueId: '100', createdAt: 't0' }]]);
  const repo = {
    getBugCheckIdByKey: jest.fn(async (k) => (k === 'BUG-1' ? '100' : null)),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
    saveBugCheck: jest.fn(async (c) => { store.set(c.bugIssueId, c); return c; }),
    getRound: jest.fn(async () => round),
  };
  const audit = jest.fn(async () => {});
  const jira = { getIssue: jest.fn(async () => ({ ok: viewStatus === 200, status: viewStatus, data: {} })) };
  const state = { found };
  const service = createBugCheckService({
    repo, audit, now: () => 'T1',
    readExamples: jest.fn(async () => state.found),
    getJiraClient: () => jira,
    suggest: jest.fn(async () => ({ suggestions: [], warnings: [] })),
  });
  return { service, repo, audit, jira, store, state };
}

const withExamples = (roundId = 'r1', n = 2) => ({
  found: true,
  roundId,
  examples: Array.from({ length: n }, (_, i) => ({ id: `e${i}`, questionId: 'q', given: 'g', when: 'w', then: `t${i}` })),
});

describe('bugCheckService.linkStory', () => {
  test('stores the story and an examples snapshot, sets LINKED, audits', async () => {
    const { service, store, audit } = setup({ found: withExamples() });
    const res = await service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'u1' });
    expect(res.status).toBe('LINKED');
    expect(res.noExamples).toBe(false);
    const saved = store.get('100');
    expect(saved.storyKey).toBe('SYM-5');
    expect(saved.examples).toEqual([
      { id: 'e0', given: 'g', when: 'w', then: 't0' },
      { id: 'e1', given: 'g', when: 'w', then: 't1' },
    ]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'BUG_STORY_LINKED', actorAccountId: 'u1', detail: expect.not.objectContaining({ examples: expect.anything() }),
    }));
  });

  test('story without examples still links with a notice flag', async () => {
    const { service, store } = setup({ found: { found: false, examples: null } });
    const res = await service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'u1' });
    expect(res).toMatchObject({ status: 'LINKED', examples: [], noExamples: true });
    expect(store.get('100').noExamples).toBe(true);
  });

  test('unreadable story gives NOT_FOUND and saves nothing', async () => {
    const { service, repo } = setup({ viewStatus: 404, found: withExamples() });
    await expect(service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'u1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('missing check gives NOT_FOUND with a start hint', async () => {
    const { service } = setup();
    await expect(service.linkStory({ bugKey: 'BUG-9', storyKey: 'SYM-5', accountId: 'u1' })).rejects.toMatchObject({
      code: 'NOT_FOUND', message: expect.stringMatching(/start the bug check/i),
    });
  });

  test('invalid story key is INVALID_INPUT before any Jira call', async () => {
    const { service, jira } = setup();
    await expect(service.linkStory({ bugKey: 'BUG-1', storyKey: 'x; DROP', accountId: 'u1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(jira.getIssue).not.toHaveBeenCalled();
  });

  test('examples from a JUDGE round are refused', async () => {
    const { service } = setup({ found: withExamples('rj'), round: { id: 'rj', mode: 'JUDGE' } });
    await expect(service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'u1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('re-linking replaces the snapshot', async () => {
    const { service, store, state } = setup({ found: withExamples('r1', 2) });
    await service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'u1' });
    state.found = withExamples('r2', 1);
    await service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-6', accountId: 'u1' });
    expect(store.get('100').storyKey).toBe('SYM-6');
    expect(store.get('100').examples).toHaveLength(1);
  });
});
