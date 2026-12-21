import { createSettingsService, DEFAULT_SETTINGS } from './settingsService';
import { computeRisk, MAX_RISK_SCORE } from './riskService';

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

function createFakeJira({ canEdit = true, isAdmin = false } = {}) {
  return {
    async getGlobalPermissions() {
      return {
        ok: true,
        data: {
          permissions: {
            ADMINISTER: { havePermission: isAdmin },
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
    // 9 rules, and their points add up to the maximum score (20), so the
    // catalog shown in Settings cannot drift from riskService.computeRisk.
    expect(res.ruleCatalog).toHaveLength(9);
    expect(res.ruleCatalog.reduce((sum, rule) => sum + rule.points, 0)).toBe(MAX_RISK_SCORE);
    expect(res.ruleCatalog.map((rule) => rule.code)).toContain('MISSING_EDGE_CASES');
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

  describe('resetAllLiveRounds (site-wide delete)', () => {
    const CONFIRMATION = 'RESET PRODUCTION ROUNDS';

    function build({ canEdit, isAdmin }) {
      const repo = { ...createFakeRepo(), deleteAllLiveRounds: jest.fn(async () => ({ deleted: 3 })) };
      const audit = jest.fn(async () => {});
      const service = createSettingsService({
        getRepo: () => repo,
        getJiraClient: () => createFakeJira({ canEdit, isAdmin }),
        getMcpStatus: async () => ({ connected: false }),
        audit,
      });
      return { repo, audit, service };
    }

    test('rejects a user who can edit issues but is not a Jira administrator', async () => {
      const { repo, service } = build({ canEdit: true, isAdmin: false });
      await expect(
        service.resetAllLiveRounds({ accountId: 'acc-edit', confirmation: CONFIRMATION }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(repo.deleteAllLiveRounds).not.toHaveBeenCalled();
    });

    test('rejects a Jira administrator who types the wrong confirmation text', async () => {
      const { repo, service } = build({ canEdit: true, isAdmin: true });
      await expect(
        service.resetAllLiveRounds({ accountId: 'acc-admin', confirmation: 'reset' }),
      ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
      expect(repo.deleteAllLiveRounds).not.toHaveBeenCalled();
    });

    test('lets a Jira administrator reset and writes an audit entry', async () => {
      const { repo, audit, service } = build({ canEdit: true, isAdmin: true });
      const result = await service.resetAllLiveRounds({ accountId: 'acc-admin', confirmation: CONFIRMATION });
      expect(result).toEqual({ deleted: 3 });
      expect(repo.deleteAllLiveRounds).toHaveBeenCalledTimes(1);
      expect(audit).toHaveBeenCalledWith(expect.objectContaining({ actorAccountId: 'acc-admin' }));
    });

    test('getSettings reports canReset only for Jira administrators', async () => {
      const editor = await build({ canEdit: true, isAdmin: false }).service.getSettings({ accountId: 'a' });
      const admin = await build({ canEdit: true, isAdmin: true }).service.getSettings({ accountId: 'b' });
      expect(editor.permissions).toEqual({ canEdit: true, canReset: false });
      expect(admin.permissions).toEqual({ canEdit: true, canReset: true });
    });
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

  describe('invite presets (saved teams)', () => {
    const makeService = (repo) =>
      createSettingsService({
        getRepo: () => repo,
        getJiraClient: () => createFakeJira({ canEdit: true }),
        getMcpStatus: async () => ({ connected: false }),
        audit: jest.fn(async () => {}),
      });

    const squad = {
      id: 'preset-1',
      name: 'Checkout squad',
      members: [
        { accountId: 'u-1', displayName: 'Charvi', role: 'DEV', participation: 'BOTH' },
        { accountId: 'u-2', displayName: 'Ada', role: 'Designer', participation: 'PERSON' },
        { accountId: 'u-3', displayName: 'Bot owner', role: 'ignored', participation: 'AGENT' },
      ],
    };

    test('saves a valid preset; agent-only members store no human role', async () => {
      const repo = createFakeRepo();
      const service = makeService(repo);
      const updated = await service.updateSettings({
        accountId: 'acc-1',
        patch: { customRoles: ['Designer'], invitePresets: [squad] },
      });
      expect(updated.settings.invitePresets).toEqual([
        {
          id: 'preset-1',
          name: 'Checkout squad',
          members: [
            { accountId: 'u-1', displayName: 'Charvi', role: 'DEV', participation: 'BOTH' },
            { accountId: 'u-2', displayName: 'Ada', role: 'Designer', participation: 'PERSON' },
            { accountId: 'u-3', displayName: 'Bot owner', role: '', participation: 'AGENT' },
          ],
        },
      ]);
    });

    test('rejects a preset with an unknown human role, a blank name, or no members', async () => {
      const service = makeService(createFakeRepo());
      const bad = [
        { ...squad, members: [{ accountId: 'u-1', role: 'Astronaut', participation: 'PERSON' }] },
        { ...squad, name: '   ' },
        { ...squad, members: [] },
      ];
      for (const preset of bad) {
        await expect(
          service.updateSettings({ accountId: 'acc-1', patch: { invitePresets: [preset] } }),
        ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
      }
    });

    test('removing a company role drops preset members who used it', async () => {
      const repo = createFakeRepo();
      const service = makeService(repo);
      await service.updateSettings({ accountId: 'acc-1', patch: { customRoles: ['Designer'], invitePresets: [squad] } });
      const after = await service.updateSettings({ accountId: 'acc-1', patch: { customRoles: [] } });
      const members = after.settings.invitePresets[0].members.map((m) => m.accountId);
      expect(members).toEqual(['u-1', 'u-3']);
    });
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
