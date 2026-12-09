import { createReadinessService, computeReadiness, ReadinessStatus } from './readinessService';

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
            { key: 'KAN-2', fields: { summary: 'Button colour', description: 'Change button colour to blue.', components: [], labels: [], issuelinks: [] } },
            { key: 'KAN-1', fields: { summary: 'Pay at checkout', description: adfDesc, components: [{ name: 'Pay' }], labels: [], issuelinks: [] } },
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
});
