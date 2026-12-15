import { createReadinessService, computeReadiness, isReady, ReadinessStatus } from './readinessService';

const STORY_TYPE = { name: 'Story', hierarchyLevel: 0 };

/** A minimal Jira issue for listRiskyStories. */
function issue(key, issuetype, summary = 'Some work') {
  return { key, fields: { summary, description: '', components: [], labels: [], issuelinks: [], issuetype } };
}

/**
 * Fake Jira client: the first search returns `issues` (the story list); the
 * sprint searches return `sprint` results keyed by the JQL sprint function.
 */
function fakeJira(issues, { sprint = {}, nextPageToken } = {}) {
  return {
    searchJql: jest.fn(async (jql) => {
      if (jql.includes('openSprints()')) return { ok: true, data: { issues: (sprint.active || []).map((k) => ({ key: k })) } };
      if (jql.includes('futureSprints()')) return { ok: true, data: { issues: (sprint.future || []).map((k) => ({ key: k })) } };
      return { ok: true, data: { issues, nextPageToken } };
    }),
  };
}

describe('computeReadiness', () => {
  test('returns OUT_OF_DATE when round is stale', () => {
    expect(computeReadiness({ round: { status: 'DONE', stale: { state: 'STALE' } }, skip: null, risk: { score: 0 } }).status).toBe(
      ReadinessStatus.OUT_OF_DATE,
    );
  });

  test('returns AGREED when round is DONE', () => {
    expect(computeReadiness({ round: { status: 'DONE' }, skip: null, risk: { score: 10 } }).status).toBe(
      ReadinessStatus.AGREED,
    );
  });

  test('returns ROUND_OPEN when round is active', () => {
    expect(computeReadiness({ round: { status: 'OPEN' }, skip: null, risk: { score: 10 } }).status).toBe(
      ReadinessStatus.ROUND_OPEN,
    );
  });

  test('returns SKIPPED when skip record exists', () => {
    expect(computeReadiness({ round: null, skip: { reason: 'Low risk' }, risk: { score: 10 } })).toEqual({
      status: ReadinessStatus.SKIPPED,
      reason: 'Low risk',
    });
  });

  test('returns NEEDS_ROUND at score >= threshold and NOT_NEEDED below', () => {
    expect(computeReadiness({ round: null, skip: null, risk: { score: 6, threshold: 6 } }).status).toBe(
      ReadinessStatus.NEEDS_ROUND,
    );
    expect(computeReadiness({ round: null, skip: null, risk: { score: 5, threshold: 6 } }).status).toBe(
      ReadinessStatus.NOT_NEEDED,
    );
  });
});

describe('readinessService', () => {
  test('listRiskyStories parses ADF descriptions, scores stories, and sorts highest first', async () => {
    const adfDesc = {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'If the bank fails to reply, retry payment.' }] }],
    };
    const fakeClient = {
      searchJql: jest.fn().mockResolvedValue({
        ok: true,
        data: {
          issues: [
            { key: 'KAN-2', fields: { summary: 'Button colour', description: 'Change button colour to blue.', components: [], labels: [], issuelinks: [], issuetype: STORY_TYPE } },
            { key: 'KAN-1', fields: { summary: 'Pay at checkout', description: adfDesc, components: [{ name: 'Pay' }], labels: [], issuelinks: [], issuetype: STORY_TYPE } },
          ],
        },
      }),
    };
    const fakeRepo = {
      findActiveLiveRound: jest.fn().mockResolvedValue(null),
      getRoundSkip: jest.fn().mockResolvedValue(null),
    };

    const svc = createReadinessService({
      getRepo: () => fakeRepo,
      getJiraClient: () => fakeClient,
      audit: jest.fn(),
    });

    const res = await svc.listRiskyStories({ accountId: 'acct-1' });
    expect(res.threshold).toBe(6);
    expect(res.stories.map((s) => s.key)).toEqual(['KAN-1', 'KAN-2']);
    expect(res.stories[0].score).toBeGreaterThanOrEqual(6);
    expect(res.stories[0].needsRound).toBe(true);
  });

  test('listRiskyStories keeps story-level types like Task and drops epics, bugs and sub-tasks (same as Story Check)', async () => {
    const client = fakeJira([
      issue('KAN-1', { name: 'Story', hierarchyLevel: 0 }),
      issue('KAN-2', { name: 'Task', hierarchyLevel: 0 }),
      issue('KAN-3', { name: 'Epic', hierarchyLevel: 1 }),
      issue('KAN-4', { name: 'Bug', hierarchyLevel: 0 }),
      issue('KAN-5', { name: 'Sub-task', hierarchyLevel: -1 }),
    ]);
    const repo = { findActiveLiveRound: jest.fn().mockResolvedValue(null), getRoundSkip: jest.fn().mockResolvedValue(null) };
    const svc = createReadinessService({ getRepo: () => repo, getJiraClient: () => client, audit: jest.fn() });

    const res = await svc.listRiskyStories({ accountId: 'acct-1' });
    expect(res.stories.map((s) => s.key).sort()).toEqual(['KAN-1', 'KAN-2']);
    // The query no longer depends on a type literally named "Story".
    expect(client.searchJql.mock.calls[0][0]).toContain('issuetype in standardIssueTypes()');
    expect(client.searchJql.mock.calls[0][0]).toContain('statusCategory != Done');
    expect(res.truncated).toBe(false);
  });

  /** Fake Jira that serves `total` story issues in pages of 50, with page tokens. */
  function pagedJira(total) {
    const all = Array.from({ length: total }, (_, i) => issue(`KAN-${i + 1}`, STORY_TYPE));
    return {
      searchJql: jest.fn(async (jql, _fields, max, token) => {
        if (jql.includes('Sprints()')) return { ok: true, data: { issues: [] } };
        const start = token ? Number(token) : 0;
        const page = all.slice(start, start + max);
        const next = start + max < all.length ? String(start + max) : undefined;
        return { ok: true, data: { issues: page, nextPageToken: next } };
      }),
    };
  }
  const emptyRepo = () => ({ findActiveLiveRound: jest.fn().mockResolvedValue(null), getRoundSkip: jest.fn().mockResolvedValue(null) });

  test('listRiskyStories supports single-batch pagination with limit and pageToken', async () => {
    const client = pagedJira(60);
    const svc = createReadinessService({ getRepo: emptyRepo, getJiraClient: () => client, audit: jest.fn() });

    const page1 = await svc.listRiskyStories({ accountId: 'acct-1', limit: 25 });
    expect(page1.stories).toHaveLength(25);
    expect(page1.nextPageToken).toBe('25');

    const page2 = await svc.listRiskyStories({ accountId: 'acct-1', limit: 25, pageToken: page1.nextPageToken });
    expect(page2.stories).toHaveLength(25);
    expect(page2.nextPageToken).toBe('50');

    const page3 = await svc.listRiskyStories({ accountId: 'acct-1', limit: 25, pageToken: page2.nextPageToken });
    expect(page3.stories).toHaveLength(10);
    expect(page3.nextPageToken).toBeNull();
  });

  test('listRiskyStories follows Jira page tokens and loads every page', async () => {
    const client = pagedJira(120);
    const svc = createReadinessService({ getRepo: emptyRepo, getJiraClient: () => client, audit: jest.fn() });
    const res = await svc.listRiskyStories({ accountId: 'acct-1' });
    expect(res.stories).toHaveLength(120);
    expect(new Set(res.stories.map((s) => s.key)).size).toBe(120);
    expect(res.truncated).toBe(false);
  });

  test('listRiskyStories stops at 200 and reports truncated when Jira has more', async () => {
    const client = pagedJira(260);
    const svc = createReadinessService({ getRepo: emptyRepo, getJiraClient: () => client, audit: jest.fn() });
    const res = await svc.listRiskyStories({ accountId: 'acct-1' });
    expect(res.stories).toHaveLength(200);
    expect(res.truncated).toBe(true);
    expect(res.limit).toBe(200);
  });

  test('a finished round shows as AGREED and ready; an abandoned one does not count', async () => {
    const rounds = {
      'r-done': { id: 'r-done', mode: 'LIVE', status: 'DONE' },
      'r-abandoned': { id: 'r-abandoned', mode: 'LIVE', status: 'DONE', abandonedReason: 'STORY_CHANGED' },
      'r-judge': { id: 'r-judge', mode: 'JUDGE', status: 'DONE' },
    };
    const index = { 'KAN-1': 'r-done', 'KAN-2': 'r-abandoned', 'KAN-3': 'r-judge' };
    const repo = {
      getActiveRoundId: jest.fn(async (_mode, key) => index[key] || null),
      getRound: jest.fn(async (id) => rounds[id] || null),
      findActiveLiveRound: jest.fn(),
      getRoundSkip: jest.fn().mockResolvedValue(null),
    };
    const client = fakeJira([issue('KAN-1', STORY_TYPE), issue('KAN-2', STORY_TYPE), issue('KAN-3', STORY_TYPE)]);
    const svc = createReadinessService({ getRepo: () => repo, getJiraClient: () => client, audit: jest.fn() });

    const byKey = Object.fromEntries((await svc.listRiskyStories({ accountId: 'acct-1' })).stories.map((s) => [s.key, s]));
    expect(byKey['KAN-1'].readiness.status).toBe(ReadinessStatus.AGREED);
    expect(byKey['KAN-1'].ready).toBe(true);
    expect(byKey['KAN-1'].roundId).toBe('r-done');
    // Abandoned and sandbox rounds are treated as "no round".
    expect(byKey['KAN-2'].roundId).toBeNull();
    expect(byKey['KAN-3'].roundId).toBeNull();
    // The DONE-hiding lookup is not used when the index lookup exists.
    expect(repo.findActiveLiveRound).not.toHaveBeenCalled();
  });

  test('sprint membership is attached, and missing sprint support is reported', async () => {
    const repo = { findActiveLiveRound: jest.fn().mockResolvedValue(null), getRoundSkip: jest.fn().mockResolvedValue(null) };
    const client = fakeJira([issue('KAN-1', STORY_TYPE), issue('KAN-2', STORY_TYPE), issue('KAN-3', STORY_TYPE)], {
      sprint: { active: ['KAN-1'], future: ['KAN-2'] },
    });
    const svc = createReadinessService({ getRepo: () => repo, getJiraClient: () => client, audit: jest.fn() });
    const res = await svc.listRiskyStories({ accountId: 'acct-1' });
    const sprintOf = Object.fromEntries(res.stories.map((s) => [s.key, s.sprint]));
    expect(sprintOf).toEqual({ 'KAN-1': 'ACTIVE', 'KAN-2': 'FUTURE', 'KAN-3': null });
    expect(res.sprintsAvailable).toBe(true);

    // A project without Scrum boards makes the sprint JQL fail: list still loads.
    const noSprints = {
      searchJql: jest.fn(async (jql) => (jql.includes('Sprints()') ? { ok: false, status: 400 } : { ok: true, data: { issues: [issue('KAN-1', STORY_TYPE)] } })),
    };
    const svc2 = createReadinessService({ getRepo: () => repo, getJiraClient: () => noSprints, audit: jest.fn() });
    const res2 = await svc2.listRiskyStories({ accountId: 'acct-1' });
    expect(res2.sprintsAvailable).toBe(false);
    expect(res2.stories[0].sprint).toBeNull();
  });

  test('isReady matches the Definition of Ready', () => {
    expect(isReady(ReadinessStatus.AGREED)).toBe(true);
    expect(isReady(ReadinessStatus.NOT_NEEDED)).toBe(true);
    expect(isReady(ReadinessStatus.SKIPPED)).toBe(true);
    expect(isReady(ReadinessStatus.NEEDS_ROUND)).toBe(false);
    expect(isReady(ReadinessStatus.ROUND_OPEN)).toBe(false);
    expect(isReady(ReadinessStatus.OUT_OF_DATE)).toBe(false);
  });

  test('skipRound and unskipRound require EDIT_ISSUES and audit', async () => {
    const saved = new Map();
    const audit = jest.fn().mockResolvedValue({});
    const fakeClient = {
      getMyPermissions: jest.fn().mockResolvedValue({
        ok: true,
        data: { permissions: { EDIT_ISSUES: { havePermission: true } } },
      }),
    };
    const fakeRepo = {
      findActiveLiveRound: jest.fn().mockResolvedValue(null),
      saveRoundSkip: jest.fn(async (k, v) => saved.set(k, v)),
      deleteRoundSkip: jest.fn(async (k) => saved.delete(k)),
    };

    const svc = createReadinessService({
      getRepo: () => fakeRepo,
      getJiraClient: () => fakeClient,
      audit,
      now: () => '2026-12-08T00:00:00.000Z',
    });

    const skipped = await svc.skipRound({ issueKey: 'KAN-1', reason: 'Already discussed', accountId: 'pm-1' });
    expect(skipped.readiness).toEqual({ status: 'SKIPPED', reason: 'Already discussed' });
    expect(saved.has('KAN-1')).toBe(true);

    const cleared = await svc.unskipRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    expect(cleared).toEqual({ issueKey: 'KAN-1', cleared: true });
    expect(saved.has('KAN-1')).toBe(false);
    expect(audit).toHaveBeenCalledTimes(2);
  });

  test('dismissAiSuggestion requires EDIT_ISSUES, hides the dismissed item, and audits', async () => {
    let record = {
      issueKey: 'PAY-318',
      hash: 'h1',
      suggestions: [
        { label: 'Bank pop-up closed', reason: 'Unclear what happens if closed.' },
        { label: 'Retry timeout', reason: 'Unclear if retry is idempotent.' },
      ],
      dismissedIndices: [],
    };
    const audit = jest.fn().mockResolvedValue({});
    const pmClient = {
      getMyPermissions: jest.fn().mockResolvedValue({
        ok: true,
        data: { permissions: { EDIT_ISSUES: { havePermission: true } } },
      }),
    };
    const nonPmClient = {
      getMyPermissions: jest.fn().mockResolvedValue({
        ok: true,
        data: { permissions: { EDIT_ISSUES: { havePermission: false } } },
      }),
    };
    const fakeRepo = {
      getAiSuggestions: jest.fn(async () => record),
      saveAiSuggestions: jest.fn(async (_k, next) => {
        record = next;
        return next;
      }),
    };

    const nonPmSvc = createReadinessService({ getRepo: () => fakeRepo, getJiraClient: () => nonPmClient, audit });
    await expect(nonPmSvc.dismissAiSuggestion({ issueKey: 'PAY-318', index: 0, accountId: 'dev-1' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const pmSvc = createReadinessService({
      getRepo: () => fakeRepo,
      getJiraClient: () => pmClient,
      audit,
      now: () => '2026-12-13T00:00:00.000Z',
    });
    const res = await pmSvc.dismissAiSuggestion({ issueKey: 'PAY-318', index: 0, accountId: 'pm-1' });
    expect(res.aiSuggestions).toEqual([
      { index: 1, label: 'Retry timeout', reason: 'Unclear if retry is idempotent.' },
    ]);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AI_SUGGESTION_DISMISSED',
        actorAccountId: 'pm-1',
        detail: { issueKey: 'PAY-318', index: 0 },
      }),
    );
  });
});
