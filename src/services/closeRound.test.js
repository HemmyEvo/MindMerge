/**
 * Unit tests for roundService.closeRound and the submitAnswer deadline
 * (R-RE-4.10, 4.11). In-memory fakes only.
 */
import { createRoundService, ANSWER_COMPARISON_QUEUE } from './roundService';

const NOW = '2024-01-01T12:00:00.000Z';

function setup({ status = 'OPEN', timerEndsAt = null, enqueueFails = false } = {}) {
  const rounds = new Map([
    ['r1', { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1', timerEndsAt }],
  ]);
  const state = {
    players: [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
      { id: 'p-dev', accountId: 'dev-1', role: 'DEV', done: false },
    ],
    questions: [{ id: 'q1' }],
    answers: new Map(),
  };
  const repo = {
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
    saveRound: async (r) => rounds.set(r.id, { ...r }),
    getPlayers: async () => state.players.map((p) => ({ ...p })),
    savePlayers: async (_id, list) => {
      state.players = list.map((p) => ({ ...p }));
    },
    getQuestions: async () => state.questions,
    saveAnswer: async (a) => state.answers.set(a.id, { ...a }),
    getAnswers: async () => [...state.answers.values()],
  };
  const deps = {
    repo,
    enqueue: jest.fn(async () => {
      if (enqueueFails) throw new Error('queue down');
      return 'job';
    }),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  };
  return { service: createRoundService(deps), deps, rounds };
}

describe('closeRound', () => {
  test('PM closes: CLOSED, one enqueue, one audit', async () => {
    const { service, deps, rounds } = setup();
    await expect(service.closeRound({ roundId: 'r1', accountId: 'pm-1' })).resolves.toEqual({ status: 'CLOSED' });
    expect(rounds.get('r1').status).toBe('CLOSED');
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledWith(ANSWER_COMPARISON_QUEUE, { roundId: 'r1' });
    expect(deps.audit).toHaveBeenCalledTimes(1);
    expect(deps.audit.mock.calls[0][0]).toMatchObject({
      action: 'ROUND_STATUS_CHANGED',
      actorType: 'HUMAN',
      actorAccountId: 'pm-1',
      detail: { from: 'OPEN', to: 'CLOSED', reason: 'PM_CLOSED' },
    });
  });

  test('non-PM is rejected, audited, and state is unchanged', async () => {
    const { service, deps, rounds } = setup();
    await expect(service.closeRound({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(rounds.get('r1').status).toBe('OPEN');
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROUND_CLOSE_REJECTED', actorAccountId: 'dev-1' })
    );
  });

  test.each(['DRAFT', 'REVEALED', 'DONE'])('round in %s gives INVALID_STATE', async (status) => {
    const { service, deps } = setup({ status });
    await expect(service.closeRound({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  test('closing twice is idempotent with a single enqueue', async () => {
    const { service, deps } = setup();
    await service.closeRound({ roundId: 'r1', accountId: 'pm-1' });
    await expect(service.closeRound({ roundId: 'r1', accountId: 'pm-1' })).resolves.toEqual({ status: 'CLOSED' });
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.audit).toHaveBeenCalledTimes(1);
  });

  test('enqueue failure keeps the round CLOSED', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, rounds } = setup({ enqueueFails: true });
    await expect(service.closeRound({ roundId: 'r1', accountId: 'pm-1' })).resolves.toEqual({ status: 'CLOSED' });
    expect(rounds.get('r1').status).toBe('CLOSED');
    errSpy.mockRestore();
  });
});

describe('submitAnswer deadline', () => {
  test('late answer closes the round lazily and is rejected + audited', async () => {
    const { service, deps, rounds } = setup({ timerEndsAt: '2024-01-01T11:00:00.000Z' });
    await expect(
      service.submitAnswer({ roundId: 'r1', questionId: 'q1', text: 'late', accountId: 'dev-1' })
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(rounds.get('r1').status).toBe('CLOSED');
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ANSWER_REJECTED', detail: expect.objectContaining({ reason: 'DEADLINE_PASSED' }) })
    );
  });

  test('answer before the deadline is still accepted', async () => {
    const { service } = setup({ timerEndsAt: '2024-01-01T13:00:00.000Z' });
    await expect(
      service.submitAnswer({ roundId: 'r1', questionId: 'q1', text: 'ok', accountId: 'dev-1' })
    ).resolves.toMatchObject({ saved: true });
  });
});
