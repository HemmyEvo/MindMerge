/**
 * Tests for roundService.listAllMyRounds (R-GP-18.1 to 18.3): the caller's own
 * LIVE rounds across all projects. In-memory fakes only.
 */
import { createRoundService } from './roundService';

const SECRET = 'SECRET-ANSWER-TEXT';

function setup({ truncated = false } = {}) {
  const rounds = new Map([
    ['r1', { id: 'r1', issueKey: 'SYM-1', mode: 'LIVE', status: 'REVEALED', pmAccountId: 'pm-1', updatedAt: '2024-01-02T00:00:00.000Z', timerEndsAt: null, context: { secret: SECRET } }],
    ['r2', { id: 'r2', issueKey: 'ABC-2', mode: 'LIVE', status: 'OPEN', pmAccountId: 'pm-2', updatedAt: '2024-01-03T00:00:00.000Z', timerEndsAt: '2024-02-01T00:00:00.000Z' }],
    ['r3', { id: 'r3', issueKey: 'SYM-3', mode: 'LIVE', status: 'DONE', pmAccountId: 'pm-1', updatedAt: '2024-01-04T00:00:00.000Z' }],
    ['r4', { id: 'r4', issueKey: 'SYM-4', mode: 'JUDGE', status: 'OPEN', pmAccountId: 'pm-1', updatedAt: '2024-01-05T00:00:00.000Z' }],
  ]);
  const players = {
    r1: [
      { id: 'p1', accountId: 'pm-1', role: 'PM', simulated: false, done: true },
      { id: 'p2', accountId: 'dev-1', role: 'DEV', simulated: false, done: true },
      { id: 'p3', accountId: 'sim-acct', role: 'QA', simulated: true, done: false },
    ],
    r2: [
      { id: 'p4', accountId: 'pm-2', role: 'PM', simulated: false, done: true },
      { id: 'p5', accountId: 'dev-1', role: 'DEV', simulated: false, done: false, answers: SECRET },
    ],
    r3: [{ id: 'p6', accountId: 'pm-1', role: 'PM', simulated: false }],
    r4: [{ id: 'p7', accountId: 'pm-1', role: 'PM', simulated: false }],
  };
  const repo = {
    listAllActiveRounds: jest.fn(async () => ({
      entries: [
        { issueKey: 'SYM-1', roundId: 'r1' },
        { issueKey: 'ABC-2', roundId: 'r2' },
        { issueKey: 'SYM-3', roundId: 'r3' },
        { issueKey: 'SYM-4', roundId: 'r4' },
        { issueKey: 'SYM-9', roundId: 'missing' },
      ],
      truncated,
    })),
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
    getPlayers: async (id) => players[id] || [],
  };
  const service = createRoundService({
    repo,
    enqueue: jest.fn(),
    audit: jest.fn(),
    now: () => '2024-01-01T00:00:00.000Z',
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  });
  return { service, repo };
}

describe('listAllMyRounds', () => {
  test('lists rounds across projects where the caller is a member, newest first', async () => {
    const { service, repo } = setup();
    const dev = await service.listAllMyRounds({ accountId: 'dev-1' });
    expect(repo.listAllActiveRounds).toHaveBeenCalledWith('LIVE');
    expect(dev.rounds.map((r) => r.issueKey)).toEqual(['ABC-2', 'SYM-1']);
    const pm = await service.listAllMyRounds({ accountId: 'pm-1' });
    expect(pm.rounds.map((r) => r.issueKey)).toEqual(['SYM-1']); // DONE and JUDGE are left out
  });

  test('a stranger sees nothing, and a simulated player never matches', async () => {
    const { service } = setup();
    expect((await service.listAllMyRounds({ accountId: 'stranger' })).rounds).toEqual([]);
    expect((await service.listAllMyRounds({ accountId: 'sim-acct' })).rounds).toEqual([]);
  });

  test('derives projectKey, isPm, viewerRoles and needsMyAnswer', async () => {
    const { service } = setup();
    const dev = await service.listAllMyRounds({ accountId: 'dev-1' });
    expect(dev.rounds[0]).toEqual({
      issueKey: 'ABC-2',
      projectKey: 'ABC',
      status: 'OPEN',
      mode: 'LIVE',
      updatedAt: '2024-01-03T00:00:00.000Z',
      timerEndsAt: '2024-02-01T00:00:00.000Z',
      isPm: false,
      viewerRoles: ['DEV'],
      needsMyAnswer: true,
    });
    expect(dev.rounds[1].needsMyAnswer).toBe(false); // REVEALED, not OPEN
    const pm = await service.listAllMyRounds({ accountId: 'pm-1' });
    expect(pm.rounds[0]).toMatchObject({ isPm: true, viewerRoles: ['PM'], needsMyAnswer: false });
  });

  test('output has only whitelisted keys and no round id or content', async () => {
    const { service } = setup();
    const result = await service.listAllMyRounds({ accountId: 'dev-1' });
    for (const item of result.rounds) {
      expect(Object.keys(item).sort()).toEqual(
        ['isPm', 'issueKey', 'mode', 'needsMyAnswer', 'projectKey', 'status', 'timerEndsAt', 'updatedAt', 'viewerRoles'],
      );
    }
    const json = JSON.stringify(result);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('"r1"');
    expect(json).not.toContain('pm-2');
  });

  test('passes truncated through', async () => {
    expect((await setup({ truncated: true }).service.listAllMyRounds({ accountId: 'dev-1' })).truncated).toBe(true);
    expect((await setup().service.listAllMyRounds({ accountId: 'dev-1' })).truncated).toBe(false);
  });

  test('missing accountId is FORBIDDEN and reads nothing', async () => {
    const { service, repo } = setup();
    await expect(service.listAllMyRounds({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.listAllActiveRounds).not.toHaveBeenCalled();
  });
});
