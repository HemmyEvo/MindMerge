/**
 * Unit tests for roundService.startRound (R-RE-4.1, R-RE-4.2, R-RE-4.3),
 * using in-memory fakes so no Forge runtime or network is needed.
 */
import fs from 'fs';
import path from 'path';
import { createRoundService, QUESTION_GENERATION_QUEUE, GenerationState, MAX_PLAYERS } from './roundService';
import { getContext } from './contextService';
import { computeRisk } from './riskService';

/** Minimal in-memory repository covering the methods startRound uses. */
function fakeRepo() {
  const rounds = new Map();
  const players = new Map();
  const active = new Map();
  return {
    rounds,
    players,
    active,
    getRound: async (id) => rounds.get(id) || null,
    saveRound: async (round) => {
      rounds.set(round.id, { ...round });
      return round;
    },
    getActiveRoundId: async (mode, key) => active.get(`${mode}#${key}`) || null,
    setActiveRoundId: async (mode, key, id) => {
      active.set(`${mode}#${key}`, id);
    },
    getPlayers: async (id) => players.get(id) || [],
    savePlayers: async (id, list) => {
      players.set(id, list);
      return list;
    },
  };
}

const liveContext = {
  story: { key: 'KAN-1', summary: 'Pay fast', text: 'Pay with wallet', acceptanceCriteria: '', components: [], labels: [] },
  pages: [],
  pastBugs: [],
  warnings: [],
  source: 'FALLBACK',
  source_ref: 'KAN-1',
};

function build(overrides = {}) {
  const repo = fakeRepo();
  let n = 0;
  const deps = {
    repo,
    getContext: jest.fn(async () => liveContext),
    computeRisk,
    enqueue: jest.fn(async () => 'job-1'),
    audit: jest.fn(async () => ({})),
    now: () => '2024-01-01T00:00:00.000Z',
    newId: () => `round-${++n}`,
    // Every account counts as MCP-connected unless a test overrides this.
    isMcpConnected: jest.fn(async () => true),
    ...overrides,
  };
  return { service: createRoundService(deps), deps, repo };
}

describe('startRound', () => {
  test('creates a DRAFT round with PM player, context, risk, audit and one queue job', async () => {
    const { service, deps, repo } = build();
    const result = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1', cloudId: 'cloud-1' });

    expect(result).toMatchObject({ roundId: 'round-1', status: 'DRAFT', generation: GenerationState.QUEUED, reused: false });
    expect(result.risk.level).toBe('HIGH'); // vague word + missing acceptance criteria

    const saved = repo.rounds.get('round-1');
    expect(saved).toMatchObject({ mode: 'LIVE', pmAccountId: 'pm-1', context: liveContext });
    expect(saved.risk).toEqual(result.risk);
    expect(repo.players.get('round-1')).toEqual([expect.objectContaining({ accountId: 'pm-1', role: 'PM' })]);
    expect(deps.getContext).toHaveBeenCalledWith('KAN-1', { mode: 'LIVE', cloudId: 'cloud-1' });
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ROUND_CREATED', actorAccountId: 'pm-1', roundId: 'round-1' }));

    // Enqueue is called exactly once and only carries the round id.
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledWith(QUESTION_GENERATION_QUEUE, { roundId: 'round-1' });
  });

  test('returns the existing active round instead of creating a duplicate', async () => {
    const { service, deps, repo } = build();
    const first = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    const second = await service.startRound({ issueKey: 'KAN-1', accountId: 'someone-else' });

    expect(second).toMatchObject({ roundId: first.roundId, reused: true });
    expect(repo.rounds.size).toBe(1);
    expect(deps.getContext).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
  });

  test('a DONE round does not block a new round', async () => {
    const { service, repo } = build();
    const first = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    repo.rounds.get(first.roundId).status = 'DONE';
    const second = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    expect(second.roundId).not.toBe(first.roundId);
    expect(second.reused).toBe(false);
  });

  test('JUDGE mode is a sandbox round using bundled sample context (no Jira client)', async () => {
    // Real getContext + real sample data: it must not need any Jira client.
    const { service, repo } = build({ getContext });
    const result = await service.startRound({ issueKey: 'JUDGE-1', mode: 'JUDGE', accountId: 'judge-1' });

    const saved = repo.rounds.get(result.roundId);
    expect(saved.mode).toBe('JUDGE');
    expect(saved.context.source).toBe('SAMPLE');
    expect(repo.active.get('JUDGE#JUDGE-1')).toBe(result.roundId);
    expect(repo.active.has('LIVE#JUDGE-1')).toBe(false); // never mixed with LIVE rounds
  });

  test('a queue failure keeps the round, marks it retriable, and the next call retries', async () => {
    const enqueue = jest.fn().mockRejectedValueOnce(new Error('queue down')).mockResolvedValue('job-2');
    const { service, deps, repo } = build({ enqueue });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const first = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    expect(first.generation).toBe(GenerationState.ENQUEUE_FAILED);
    expect(repo.rounds.get('round-1').generation.state).toBe(GenerationState.ENQUEUE_FAILED);
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.objectContaining({ event: 'QUESTION_JOB_ENQUEUE_FAILED' }) }));

    const retry = await service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    expect(retry).toMatchObject({ roundId: 'round-1', reused: true });
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(repo.rounds.get('round-1').generation.state).toBe(GenerationState.QUEUED);
    spy.mockRestore();
  });

  test('rejects a missing caller account id', async () => {
    const { service } = build();
    await expect(service.startRound({ issueKey: 'KAN-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('roundService.js does not import any AI module (R-RE-4.2)', () => {
    const source = fs.readFileSync(path.join(__dirname, 'roundService.js'), 'utf8');
    const imports = source.match(/from\s+['"][^'"]+['"]/g) || [];
    expect(imports.filter((line) => /\/ai\/|@forge\/llm|openai|gemini/i.test(line))).toEqual([]);
  });
});

describe('invitePlayers (R-RE-4.4)', () => {
  /** Starts a fresh round owned by pm-1 and returns its id plus helpers. */
  async function withRound(overrides) {
    const ctx = build(overrides);
    const { roundId } = await ctx.service.startRound({ issueKey: 'KAN-1', accountId: 'pm-1' });
    ctx.deps.audit.mockClear();
    return { ...ctx, roundId };
  }

  test('one account can hold a human role and an AI role as two rows (R-MCP-4.1)', async () => {
    const { service, repo, roundId } = await withRound();
    const result = await service.invitePlayers({
      roundId,
      accountId: 'pm-1',
      invitees: [
        { accountId: 'dev-1', role: 'DEV' },
        { accountId: 'dev-1', role: 'AI' },
      ],
    });
    expect(result).toMatchObject({ added: 2, total: 3 });
    const rows = repo.players.get(roundId).filter((p) => p.accountId === 'dev-1');
    expect(rows.map((p) => p.id)).toEqual([`${roundId}:dev-1:DEV`, `${roundId}:dev-1:AI`]);
  });

  test('an unconnected AI invitee rejects the whole batch with INVALID_STATE and one audit row (R-8.3)', async () => {
    const isMcpConnected = jest.fn(async (id) => id !== 'ai-2');
    const { service, repo, deps, roundId } = await withRound({ isMcpConnected });
    await expect(
      service.invitePlayers({
        roundId,
        accountId: 'pm-1',
        invitees: [
          { accountId: 'dev-1', role: 'DEV' },
          { accountId: 'ai-1', role: 'AI' },
          { accountId: 'ai-2', role: 'AI' },
        ],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_STATE',
      message: 'That person has not connected an AI agent to MindMerge MCP yet. Set up MCP on the Connections page first.',
    });
    expect(repo.players.get(roundId)).toHaveLength(1); // nothing saved
    expect(deps.audit).toHaveBeenCalledTimes(1);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PLAYER_INVITE_REJECTED', detail: { reason: 'AI_NOT_CONNECTED' } })
    );
  });

  test('PM, DEV and QA invitees are never checked for MCP connection', async () => {
    const isMcpConnected = jest.fn(async () => false);
    const { service, roundId } = await withRound({ isMcpConnected });
    await expect(
      service.invitePlayers({
        roundId,
        accountId: 'pm-1',
        invitees: [
          { accountId: 'dev-1', role: 'DEV' },
          { accountId: 'qa-1', role: 'QA' },
        ],
      })
    ).resolves.toMatchObject({ added: 2 });
    expect(isMcpConnected).not.toHaveBeenCalled();
  });

  test('PM invites players with roles; response holds counts and roles only', async () => {
    const { service, repo, deps, roundId } = await withRound();
    const result = await service.invitePlayers({
      roundId,
      accountId: 'pm-1',
      invitees: [
        { accountId: 'dev-1', role: 'DEV' },
        { accountId: 'qa-1', role: 'QA' },
      ],
    });

    expect(result).toMatchObject({ roundId, added: 2, total: 3, roles: ['PM', 'DEV', 'QA'] });
    expect(result.notification).toBeDefined();
    const ids = repo.players.get(roundId).map((p) => p.id);
    expect(ids).toEqual([`${roundId}:pm-1:PM`, `${roundId}:dev-1:DEV`, `${roundId}:qa-1:QA`]);
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'PLAYER_INVITED', actorAccountId: 'pm-1', roundId }));
  });

  test('re-inviting the same (account, role) is idempotent and never duplicates', async () => {
    const { service, repo, deps, roundId } = await withRound();
    const invitees = [
      { accountId: 'dev-1', role: 'DEV' },
      { accountId: 'dev-1', role: 'DEV' }, // duplicate inside one request
    ];
    await service.invitePlayers({ roundId, accountId: 'pm-1', invitees });
    const again = await service.invitePlayers({ roundId, accountId: 'pm-1', invitees });

    expect(again).toMatchObject({ added: 0, total: 2 });
    expect(repo.players.get(roundId)).toHaveLength(2);
    expect(deps.audit).toHaveBeenCalledTimes(1); // the no-op re-invite writes nothing

    // Same person cannot be invited with a second human role (e.g. DEV -> QA).
    const secondHumanRole = await service.invitePlayers({
      roundId,
      accountId: 'pm-1',
      invitees: [{ accountId: 'dev-1', role: 'QA' }],
    });
    expect(secondHumanRole).toMatchObject({ added: 0, total: 2 });
  });

  test('rejects an invalid role', async () => {
    const { service, roundId } = await withRound();
    await expect(
      service.invitePlayers({ roundId, accountId: 'pm-1', invitees: [{ accountId: 'x', role: 'BOSS' }] })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('a non-PM caller is rejected and the attempt is audited', async () => {
    const { service, repo, deps, roundId } = await withRound();
    await expect(
      service.invitePlayers({ roundId, accountId: 'dev-1', invitees: [{ accountId: 'dev-2', role: 'DEV' }] })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.players.get(roundId)).toHaveLength(1);
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'PLAYER_INVITE_REJECTED', actorAccountId: 'dev-1' }));
  });

  test('enforces the player cap, counting simulated players', async () => {
    const { service, repo, deps, roundId } = await withRound();
    // A simulated teammate already occupies a seat (R-RE-7.4).
    repo.players.get(roundId).push({ id: `${roundId}:sim:dev:DEV`, accountId: 'sim:dev', role: 'DEV', simulated: true });

    const fillerInvitees = Array.from({ length: MAX_PLAYERS - 2 }, (_, i) => ({
      accountId: `filler-${i}`,
      role: i === 0 ? 'AI' : 'DEV',
    }));
    const ok = await service.invitePlayers({
      roundId,
      accountId: 'pm-1',
      invitees: fillerInvitees,
    });
    expect(ok.total).toBe(MAX_PLAYERS);

    await expect(
      service.invitePlayers({ roundId, accountId: 'pm-1', invitees: [{ accountId: 'qa-2', role: 'QA' }] })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.players.get(roundId)).toHaveLength(MAX_PLAYERS);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PLAYER_INVITE_REJECTED', detail: expect.objectContaining({ reason: 'PLAYER_CAP' }) })
    );

    // A batch that would overflow is rejected whole: nothing from it is saved.
    await expect(
      service.invitePlayers({
        roundId,
        accountId: 'pm-1',
        invitees: [{ accountId: 'filler-0', role: 'AI' }, { accountId: 'qa-9', role: 'QA' }],
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.players.get(roundId)).toHaveLength(MAX_PLAYERS);

    // Re-inviting an existing seat at the cap is still a harmless no-op.
    await expect(
      service.invitePlayers({ roundId, accountId: 'pm-1', invitees: [{ accountId: 'filler-0', role: 'AI' }] })
    ).resolves.toMatchObject({ added: 0, total: MAX_PLAYERS });
  });

  test('rejects invitations once the round is past OPEN', async () => {
    const { service, repo, roundId } = await withRound();
    repo.rounds.get(roundId).status = 'CLOSED';
    await expect(
      service.invitePlayers({ roundId, accountId: 'pm-1', invitees: [{ accountId: 'dev-1', role: 'DEV' }] })
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  test('allows invitations while OPEN', async () => {
    const { service, repo, roundId } = await withRound();
    repo.rounds.get(roundId).status = 'OPEN';
    await expect(
      service.invitePlayers({ roundId, accountId: 'pm-1', invitees: [{ accountId: 'dev-1', role: 'DEV' }] })
    ).resolves.toMatchObject({ added: 1 });
  });
});

describe('startRound with an active round (Requirement 13.10)', () => {
  test('returns the existing round with reused: true and does not create or enqueue again', async () => {
    const { service, repo, deps } = build();
    const first = await service.startRound({ issueKey: 'KAN-5', accountId: 'pm-1' });
    const again = await service.startRound({ issueKey: 'KAN-5', accountId: 'pm-1' });
    expect(again).toMatchObject({ roundId: first.roundId, reused: true });
    expect(repo.rounds.size).toBe(1);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
  });
});

describe('summarizeStoryRound / getStoryRoundSummary (Requirements 13.1, 13.7, 13.13, 14.1)', () => {
  const { summarizeStoryRound } = require('./roundService');

  test('no round and JUDGE rounds are NONE', () => {
    expect(summarizeStoryRound(null, 'a', [])).toEqual({ phase: 'NONE', status: null, isMember: false });
    expect(summarizeStoryRound({ mode: 'JUDGE', status: 'OPEN', pmAccountId: 'a' }, 'a', [])).toEqual({
      phase: 'NONE',
      status: null,
      isMember: false,
    });
  });

  test('ACTIVE vs DONE and membership (simulated players do not count)', () => {
    const round = { mode: 'LIVE', status: 'OPEN', pmAccountId: 'pm', id: 'r1', answers: ['secret'] };
    const players = [{ accountId: 'dev', simulated: false }, { accountId: 'sim', simulated: true }];
    expect(summarizeStoryRound(round, 'pm', players)).toEqual({ phase: 'ACTIVE', status: 'OPEN', isMember: true });
    expect(summarizeStoryRound(round, 'dev', players).isMember).toBe(true);
    expect(summarizeStoryRound(round, 'sim', players).isMember).toBe(false);
    expect(summarizeStoryRound(round, 'other', players).isMember).toBe(false);
    expect(summarizeStoryRound({ ...round, status: 'DONE' }, 'pm', players)).toEqual({ phase: 'DONE', status: 'DONE', isMember: true });
  });

  test('service reads the LIVE active round and returns only the three fields', async () => {
    const { service } = build();
    expect(await service.getStoryRoundSummary({ issueKey: 'KAN-9', accountId: 'pm-1' })).toEqual({ phase: 'NONE', status: null, isMember: false });
    await service.startRound({ issueKey: 'KAN-9', accountId: 'pm-1' });
    const summary = await service.getStoryRoundSummary({ issueKey: 'KAN-9', accountId: 'pm-1' });
    expect(Object.keys(summary).sort()).toEqual(['isMember', 'phase', 'status']);
    expect(summary).toEqual({ phase: 'ACTIVE', status: 'DRAFT', isMember: true });
    await expect(service.getStoryRoundSummary({ issueKey: 'KAN-9' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
