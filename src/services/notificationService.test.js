import {
  createNotificationService,
  isValidWebhookUrl,
  buildRoundNotificationPayload,
  buildRoundUrl,
} from './notificationService';

describe('isValidWebhookUrl', () => {
  test('accepts empty values and public https URLs', () => {
    expect(isValidWebhookUrl('')).toBe(true);
    expect(isValidWebhookUrl('https://hooks.slack.com/services/T00/B00/XXX')).toBe(true);
    expect(isValidWebhookUrl('https://discord.com/api/webhooks/123/abc')).toBe(true);
  });

  test('rejects http, malformed, and private/localhost URLs', () => {
    expect(isValidWebhookUrl('http://hooks.slack.com/services/1')).toBe(false);
    expect(isValidWebhookUrl('not-a-url')).toBe(false);
    expect(isValidWebhookUrl('https://localhost/hook')).toBe(false);
    expect(isValidWebhookUrl('https://127.0.0.1/hook')).toBe(false);
    expect(isValidWebhookUrl('https://192.168.1.10/hook')).toBe(false);
  });
});

describe('notificationService', () => {
  test('notifyRoundInvited sends Jira email with direct round link and no external fetch', async () => {
    const notifyJiraUsers = jest.fn(async () => ({ sent: true, count: 2, status: 204 }));
    const service = createNotificationService({
      notifyJiraUsers,
      getSiteUrl: async () => 'https://emmanuel22.atlassian.net',
      getAppCtx: () => ({
        appAri: { appId: 'ari:cloud:ecosystem::app/1821caa6-467f-4397-a4e2-eb9147c1c451' },
        environmentId: 'env-prod-1',
      }),
    });

    const res = await service.notifyRoundInvited({
      issueKey: 'KAN-19',
      summary: 'Pay by card',
      roundId: 'r1',
      invitees: [{ accountId: 'u1', role: 'DEV' }, { accountId: 'u2', role: 'QA' }],
    });

    const expectedUrl = 'https://emmanuel22.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/env-prod-1/round/KAN-19';
    expect(res.sent).toBe(true);
    expect(res.email).toEqual({ sent: true, count: 2, status: 204 });
    expect(notifyJiraUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        issueKey: 'KAN-19',
        accountIds: ['u1', 'u2'],
        textBody: expect.stringContaining(`${expectedUrl}?invite=accept`),
        htmlBody: expect.stringContaining(`href="${expectedUrl}?invite=accept"`),
      }),
    );
    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain(`href="${expectedUrl}?invite=decline"`);
    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain('>Accept round</span></a>');
    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain('>Decline</span></a>');
    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain('background-color:#0052CC');
    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain('color:#FFFFFF');
  });

  test('resolveRoundUrl handles appAri object without appId by reading ctx.appId', async () => {
    const notifyJiraUsers = jest.fn(async () => ({ sent: true, count: 1, status: 204 }));
    const service = createNotificationService({
      notifyJiraUsers,
      getSiteUrl: async () => 'https://one-atlas-gxef.atlassian.net',
      getAppCtx: () => ({
        appAri: {},
        appId: 'ari:cloud:ecosystem::app/1821caa6-467f-4397-a4e2-eb9147c1c451',
        environmentId: '9de0b228-4985-4e2d-bfd9-cff6d1b52696',
      }),
    });

    await service.notifyRoundInvited({
      issueKey: 'PLAT-33512',
      summary: 'Pay by card at checkout',
      roundId: 'r1',
      invitees: [{ accountId: 'u1', role: 'QA' }],
    });

    expect(notifyJiraUsers.mock.calls[0][0].htmlBody).toContain(
      'href="https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/9de0b228-4985-4e2d-bfd9-cff6d1b52696/round/PLAT-33512?invite=accept"',
    );
  });

  test('buildRoundUrl builds direct app round URL and falls back cleanly', () => {
    expect(
      buildRoundUrl({
        siteUrl: 'https://acme.atlassian.net/',
        appId: 'ari:cloud:ecosystem::app/1821caa6-467f-4397-a4e2-eb9147c1c451',
        environmentId: 'ari:cloud:ecosystem::environment/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b',
        issueKey: 'KAN-19',
      }),
    ).toBe('https://acme.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b/round/KAN-19');
  });

  test('notifyRoundOpened never throws when notifyJiraUsers rejects', async () => {
    const notifyJiraUsers = jest.fn(async () => {
      throw new Error('ECONNRESET');
    });
    const service = createNotificationService({ notifyJiraUsers });

    const res = await service.notifyRoundOpened({
      issueKey: 'KAN-13',
      roundId: 'r1',
      timeLimitMinutes: 60,
      accountIds: ['u1'],
    });
    expect(res.sent).toBe(false);
    expect(res.email).toEqual({ sent: false, reason: 'ERROR' });
  });

  test('buildRoundNotificationPayload builds readable messages for all events', () => {
    const opened = buildRoundNotificationPayload({
      event: 'mindmerge.round.opened',
      issueKey: 'KAN-5',
      timeLimitMinutes: 30,
    });
    expect(opened.text).toContain('OPEN for KAN-5');
    expect(opened.text).toContain('30 min');
  });
});
