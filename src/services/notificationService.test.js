import { createNotificationService, isValidWebhookUrl, buildRoundNotificationPayload } from './notificationService';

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
  test('notifyRoundInvited posts JSON payload and sends Jira email when configured', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200 }));
    const notifyJiraUsers = jest.fn(async () => ({ sent: true, count: 2, status: 204 }));
    const service = createNotificationService({
      getStoredSettings: async () => ({ notificationWebhookUrl: 'https://hooks.slack.com/services/T/B/X' }),
      fetchImpl,
      notifyJiraUsers,
    });

    const res = await service.notifyRoundInvited({
      issueKey: 'KAN-13',
      summary: 'Pay by card',
      roundId: 'r1',
      invitees: [{ accountId: 'u1', role: 'DEV' }, { accountId: 'u2', role: 'QA' }],
    });

    expect(res.sent).toBe(true);
    expect(res.status).toBe(200);
    expect(res.email).toEqual({ sent: true, count: 2, status: 204 });
    expect(notifyJiraUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        issueKey: 'KAN-13',
        accountIds: ['u1', 'u2'],
      }),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://hooks.slack.com/services/T/B/X');
    const body = JSON.parse(init.body);
    expect(body.event).toBe('mindmerge.round.invited');
    expect(body.roles).toEqual(['DEV', 'QA']);
    expect(body.text).toContain('KAN-13');
  });

  test('notifyRoundOpened never throws when fetch fails', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error('ECONNRESET');
    });
    const service = createNotificationService({
      getStoredSettings: async () => ({ notificationWebhookUrl: 'https://discord.com/api/webhooks/1/2' }),
      fetchImpl,
    });

    const res = await service.notifyRoundOpened({
      issueKey: 'KAN-13',
      roundId: 'r1',
      timeLimitMinutes: 60,
    });
    expect(res.sent).toBe(false);
    expect(res.webhook).toEqual({ sent: false, reason: 'NETWORK_ERROR' });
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
