import { createSettingsService, DEFAULT_SETTINGS } from './settingsService';
import { computeRisk } from './riskService';

function createFakeRepo(initial = null) {
  let stored = initial;
  return {
    async getSettings() {
      return stored;
    },
    async saveSettings(record) {
      stored = record;
      return stored;
    },
  };
}

function createFakeJira({ canEdit = true } = {}) {
  return {
    async getGlobalPermissions() {
      return {
        ok: true,
        data: {
          permissions: {
            ADMINISTER_PROJECTS: { havePermission: false },
            EDIT_ISSUES: { havePermission: canEdit },
          },
        },
      };
    },
  };
}

describe('settingsService', () => {
  test('getSettings returns defaults, rule catalog, and live MCP connection status', async () => {
    const repo = createFakeRepo();
    const service = createSettingsService({
      getRepo: () => repo,
      getJiraClient: () => createFakeJira({ canEdit: true }),
      getMcpStatus: async () => ({ connected: true, firstCallAt: '2026-01-01T00:00:00Z', lastCallAt: '2026-01-02T00:00:00Z' }),
      audit: jest.fn(async () => {}),
    });

    const res = await service.getSettings({ accountId: 'acc-1' });
    expect(res.settings).toEqual(DEFAULT_SETTINGS);
    expect(res.ruleCatalog).toHaveLength(8);
    expect(res.connections.mcp.status).toBe('CONNECTED');
    expect(res.connections.mcp.connected).toBe(true);
    expect(res.permissions.canEdit).toBe(true);
  });

  test('updateSettings persists valid changes, enforces pmApprovesChanges, and audits', async () => {
    const repo = createFakeRepo();
    const audit = jest.fn(async () => {});
    const service = createSettingsService({
      getRepo: () => repo,
      getJiraClient: () => createFakeJira({ canEdit: true }),
      getMcpStatus: async () => ({ connected: false, firstCallAt: null, lastCallAt: null }),
      audit,
      now: () => '2026-12-09T10:00:00.000Z',
    });

    const updated = await service.updateSettings({
      accountId: 'acc-1',
      patch: {
        roundCloses: 'BEFORE_SPRINT_PLANNING',
        questionsPerRound: 4,
        suggestOnRiskyStories: false,
        pmApprovesChanges: false, // should remain forced true
        enabledSignals: { VAGUE_WORDS: false },
      },
    });

    expect(updated.settings.roundCloses).toBe('BEFORE_SPRINT_PLANNING');
    expect(updated.settings.questionsPerRound).toBe(4);
    expect(updated.settings.suggestOnRiskyStories).toBe(false);
    expect(updated.settings.pmApprovesChanges).toBe(true);
    expect(updated.settings.enabledSignals.VAGUE_WORDS).toBe(false);
    expect(updated.settings.enabledSignals.PAST_BUGS).toBe(true);
    expect(updated.updatedBy).toBe('acc-1');
    expect(audit).toHaveBeenCalledTimes(1);
  });

  test('updateSettings rejects callers without Jira edit/admin permissions', async () => {
    const repo = createFakeRepo();
    const service = createSettingsService({
      getRepo: () => repo,
      getJiraClient: () => createFakeJira({ canEdit: false }),
      getMcpStatus: async () => ({ connected: false }),
      audit: jest.fn(async () => {}),
    });

    await expect(
      service.updateSettings({ accountId: 'acc-2', patch: { questionsPerRound: 4 } }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('computeRisk respects enabledSignals and suggestOnRiskyStories options', () => {
    const ctx = {
      story: { summary: 'Fast payment checkout', text: 'Handle failure', acceptanceCriteria: '' },
      pastBugs: [],
    };
    const defaultRisk = computeRisk(ctx);
    expect(defaultRisk.needsRound).toBe(true);
    expect(defaultRisk.reasons.some((r) => r.code === 'VAGUE_WORDS')).toBe(true);

    const disabledVague = computeRisk(ctx, {
      enabledSignals: { VAGUE_WORDS: false },
      suggestOnRiskyStories: false,
    });
    expect(disabledVague.reasons.some((r) => r.code === 'VAGUE_WORDS')).toBe(false);
    expect(disabledVague.needsRound).toBe(false);
  });

  test('updateSettings normalizes teamRoles to valid human roles (PM, DEV, QA), deduplicates accountId, and rejects AI', async () => {
    const repo = createFakeRepo();
    const service = createSettingsService({
      getRepo: () => repo,
      getJiraClient: () => createFakeJira({ canEdit: true }),
      getMcpStatus: async () => ({ connected: false }),
      audit: jest.fn(async () => {}),
    });

    const updated = await service.updateSettings({
      accountId: 'acc-1',
      patch: {
        teamRoles: [
          { accountId: 'u-1', displayName: 'Ada', role: 'DEV' },
          { accountId: 'u-1', displayName: 'Ada', role: 'QA' },
          { accountId: 'u-3', displayName: 'Grace', role: 'PM' },
        ],
      },
    });

    expect(updated.settings.teamRoles).toEqual([
      { accountId: 'u-1', displayName: 'Ada', role: 'DEV' },
      { accountId: 'u-3', displayName: 'Grace', role: 'PM' },
    ]);

    await expect(
      service.updateSettings({
        accountId: 'acc-1',
        patch: {
          teamRoles: [{ accountId: 'u-2', displayName: 'Bot', role: 'AI' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      service.updateSettings({
        accountId: 'acc-1',
        patch: {
          teamRoles: [{ accountId: '', displayName: 'Blank', role: 'DEV' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
