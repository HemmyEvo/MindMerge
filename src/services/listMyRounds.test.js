/**
 * Tests for roundService.listMyRounds (R-CE-2.7, R-CE-2.9): the fallback list
 * of the full-page reveal view. In-memory fakes only.
 */
import { createRoundService } from './roundService';

const SECRET = 'SECRET-ANSWER-TEXT';

function setup() {
  const rounds = new Map([
    ['r1', { id: 'r1', issueKey: 'SYM-1', mode: 'LIVE', status: 'REVEALED', pmAccountId: 'pm-1', updatedAt: '2024-01-02T00:00:00.000Z', context: { secret: SECRET } }],
    ['r2', { id: 'r2', issueKey: 'SYM-2', mode: 'LIVE', status: 'OPEN', pmAccountId: 'pm-2', updatedAt: '2024-01-03T00:00:00.000Z' }],
    ['r3', { id: 'r3', issueKey: 'SYM-3', mode: 'LIVE', status: 'DONE', pmAccountId: 'pm-1', updatedAt: '2024-01-04T00:00:00.000Z' }],
    ['r4', { id: 'r4', issueKey: 'SYM-4', mode: 'JUDGE', status: 'OPEN', pmAccountId: 'pm-1', updatedAt: '2024-01-05T00:00:00.000Z' }],
  ]);
  const players = {
    r1: [
      { id: 'p1', accountId: 'pm-1', role: 'PM', simulated: false },
      { id: 'p2', accountId: 'dev-1', role: 'DEV', simulated: false },
      { id: 'p3', accountId: 'sim-acct', role: 'QA', simulated: true },
    ],
    r2: [{ id: 'p4', accountId: 'pm-2', role: 'PM', simulated: false }, { id: 'p5', accountId: 'dev-1', role: 'DEV', simulated: false }],
    r3: [{ id: 'p6', accountId: 'pm-1', role: 'PM', simulated: false }],
    r4: [{ id: 'p7', accountId: 'pm-1', role: 'PM', simulated: false }],
  };
  const repo = {
    // Returns every index entry (including a foreign project) so the service's own filtering is tested.
    listActiveRounds: jest.fn(async () => [
      { issueKey: 'SYM-1', roundId: 'r1' },
      { issueKey: 'SYM-2', roundId: 'r2' },
      { issueKey: 'SYM-3', roundId: 'r3' },
      { issueKey: 'SYM-4', roundId: 'r4' },
      { issueKey: 'OTHER-1', roundId: 'r1' },
      { issueKey: 'SYM-9', roundId: 'missing' },
    ]),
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

describe('listMyRounds', () => {
  test('lists rounds where the caller is PM or an invited player, newest first', async () => {
    const { service } = setup();
    const result = await service.listMyRounds({ projectKey: 'SYM', accountId: 'dev-1' });
    expect(result.rounds.map((r) => r.issueKey)).toEqual(['SYM-2', 'SYM-1']);
    const pm = await service.listMyRounds({ projectKey: 'SYM', accountId: 'pm-1' });
    expect(pm.rounds.map((r) => r.issueKey)).toEqual(['SYM-1']); // DONE and JUDGE are left out
  });

  test('a stranger sees nothing', async () => {
    const { service } = setup();
    expect((await service.listMyRounds({ projectKey: 'SYM', accountId: 'stranger' })).rounds).toEqual([]);
  });

  test('a simulated player never matches, even with the same account id', async () => {
    const { service } = setup();
    expect((await service.listMyRounds({ projectKey: 'SYM', accountId: 'sim-acct' })).rounds).toEqual([]);
  });

  test('returns summary fields only, with no round content', async () => {
    const { service } = setup();
    const result = await service.listMyRounds({ projectKey: 'SYM', accountId: 'pm-1' });
    expect(Object.keys(result.rounds[0]).sort()).toEqual(['issueKey', 'mode', 'status', 'updatedAt']);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  test('rejects a missing caller and an invalid project key', async () => {
    const { service, repo } = setup();
    await expect(service.listMyRounds({ projectKey: 'SYM' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.listMyRounds({ projectKey: 'sym-1; DROP', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.listActiveRounds).not.toHaveBeenCalled();
  });
});
