import { buildRoundInviteUrl } from './inviteLink';

const APP_ID = '1821caa6-467f-4397-a4e2-eb9147c1c451';

describe('buildRoundInviteUrl', () => {
  test('builds the direct Jira Global Page round URL when siteUrl, appId, and environmentId exist', () => {
    expect(
      buildRoundInviteUrl({
        siteUrl: 'https://acme.atlassian.net/',
        appId: APP_ID,
        environmentId: 'env-123',
        issueKey: 'KAN-13',
      }),
    ).toBe(`https://acme.atlassian.net/jira/apps/${APP_ID}/env-123/round/KAN-13`);
  });

  test('falls back to /browse/<issueKey> when appId or environmentId is missing', () => {
    expect(
      buildRoundInviteUrl({
        siteUrl: 'https://acme.atlassian.net',
        appId: '',
        environmentId: '',
        issueKey: 'KAN-13',
      }),
    ).toBe('https://acme.atlassian.net/browse/KAN-13');
  });
});
