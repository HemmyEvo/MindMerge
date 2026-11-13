/**
 * Unit tests for roundService.getRoundState (R-RE-4.5, 4.6, 4.9, 4.10, 4.12).
 * In-memory fakes only: no Forge runtime or network.
 */
import { createRoundService, ANSWER_COMPARISON_QUEUE } from './roundService';

const NOW = '2024-01-01T12:00:00.000Z';
const PAST = '2024-01-01T11:00:00.000Z';
const FUTURE = '2024-01-01T13:00:00.000Z';

/** In-memory repo with the methods getRoundState uses. */
function fakeRepo() {
  const rounds = new Map();
  const active = new Map();
  const state = { players: [], questions: [], answers: [] };
  return {
    rounds,
    active,
    state,
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
    saveRound: async (round) => {
      rounds.set(round.id, { ...round });
      return round;
    },
    getActiveRoundId: async (mode, key) => active.get(`${mode}#${key}`) || null,
    getPlayers: async () => state.players,
    getQuestions: async () => state.questions,
    getAnswers: async () => state.answers,
    listComparisons: async (...args) => {
      state.comparisonReads = (state.comparisonReads || 0) + 1;
      return state.comparisons || [];
    },
  };
}

function setup({ status = 'OPEN', timerEndsAt = FUTURE } = {}) {
  const repo = fakeRepo();
  repo.rounds.set('r1', { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1', timerEndsAt, risk: { level: 'LOW' } });
  repo.active.set('LIVE#KAN-1', 'r1');
  repo.state.players = [
    { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
    { id: 'p-dev', accountId: 'dev-1', role: 'DEV', done: false },
  ];
  repo.state.questions = [
    { id: 'q1', position: 1, text: 'What if?', why_asked: 'gap', source_refs: ['KAN-1'] },
    { id: 'q2', position: 2, text: 'And then?', why_asked: 'gap2', source_refs: [] },
  ];
  const deps = {
    repo,
    enqueue: jest.fn(async () => 'job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  };
  return { service: createRoundService(deps), deps, repo };
}

const ans = (playerId, questionId, text) => ({ id: `${playerId}:${questionId}`, roundId: 'r1', playerId, questionId, text, submittedAt: NOW });

describe('getRoundState', () => {
  test('returns a no-round state when the issue has no active round', async () => {
    const { service } = setup();
    const result = await service.getRoundState({ issueKey: 'KAN-9', accountId: 'anyone' });
    expect(result).toEqual({ round: null, issueKey: 'KAN-9', mode: 'LIVE', canStart: true });
  });

  test('rejects a user who is neither invited nor the PM', async () => {
    const { service } = setup();
    await expect(service.getRoundState({ roundId: 'r1', accountId: 'outsider' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('shows only the caller own answers and no other account ids before REVEALED', async () => {
    const { service, repo } = setup();
    repo.state.answers = [ans('p-pm', 'q1', 'PM secret'), ans('p-dev', 'q1', 'DEV secret')];
    const result = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });

    expect(result.answers.map((a) => a.text)).toEqual(['DEV secret']);
    expect(result.viewerRoles).toEqual(['DEV']);
    expect(result.isPm).toBe(false);
    expect(result.round).toMatchObject({ id: 'r1', issueKey: 'KAN-1', status: 'OPEN', timerEndsAt: FUTURE });
    expect(result.questions[0]).toMatchObject({ id: 'q1', position: 1, why_asked: 'gap', source_refs: ['KAN-1'] });
    const json = JSON.stringify(result);
    expect(json).not.toContain('PM secret');
    expect(json).not.toContain('pm-1');
  });

  test('regenerationsLeft is returned to the PM only', async () => {
    const { service, repo } = setup({ status: 'DRAFT' });
    repo.rounds.set('r1', { ...repo.rounds.get('r1'), regeneration_count: 1 });

    const pm = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    const dev = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });

    expect(pm.regenerationsLeft).toBe(2);
    expect(dev).not.toHaveProperty('regenerationsLeft');
  });

  test('regenerationsLeft defaults to the maximum when no regeneration happened', async () => {
    const { service } = setup({ status: 'DRAFT' });
    const pm = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(pm.regenerationsLeft).toBe(3);
  });

  test('not closed before the deadline', async () => {
    const { service, deps, repo } = setup({ timerEndsAt: FUTURE });
    const result = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(result.round.status).toBe('OPEN');
    expect(repo.rounds.get('r1').status).toBe('OPEN');
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  test('lazy timer close fires once and enqueues once', async () => {
    const { service, deps, repo } = setup({ timerEndsAt: PAST });
    const first = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    const second = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });

    expect(first.round.status).toBe('CLOSED');
    expect(second.round.status).toBe('CLOSED');
    expect(repo.rounds.get('r1').status).toBe('CLOSED');
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledWith(ANSWER_COMPARISON_QUEUE, { roundId: 'r1' });
    expect(deps.audit).toHaveBeenCalledTimes(1);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ actorType: 'APP', detail: expect.objectContaining({ reason: 'TIMER_EXPIRED', to: 'CLOSED' }) })
    );
  });

  test('auto-closes when every player answered every question', async () => {
    const { service, deps, repo } = setup();
    repo.state.answers = ['p-pm', 'p-dev'].flatMap((p) => [ans(p, 'q1', 'a'), ans(p, 'q2', 'b')]);
    const result = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(result.round.status).toBe('CLOSED');
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.objectContaining({ reason: 'ALL_ANSWERED' }) }));
  });

  test('does not auto-close when an answer is missing', async () => {
    const { service, deps, repo } = setup();
    repo.state.answers = [ans('p-pm', 'q1', 'a'), ans('p-pm', 'q2', 'b'), ans('p-dev', 'q1', 'c')];
    const result = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(result.round.status).toBe('OPEN');
    expect(deps.enqueue).not.toHaveBeenCalled();
  });
});
