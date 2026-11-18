/**
 * Unit tests for roundService.submitAnswer (R-RE-4.7, 4.8, 4.9, 4.12, 7.8).
 * In-memory fakes only: no Forge runtime or network.
 */
import { createRoundService, ANSWER_COMPARISON_QUEUE, MAX_ANSWER_LENGTH } from './roundService';

const NOW = '2024-01-01T12:00:00.000Z';

function setup({ status = 'OPEN', players } = {}) {
  const rounds = new Map([['r1', { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1' }]]);
  const state = {
    players: players || [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
      { id: 'p-dev', accountId: 'dev-1', role: 'DEV', done: false },
    ],
    questions: [{ id: 'q1' }, { id: 'q2' }],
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
    enqueue: jest.fn(async () => 'job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  };
  return { service: createRoundService(deps), deps, state, rounds };
}

const base = { roundId: 'r1', questionId: 'q1', text: '  my answer  ', accountId: 'dev-1' };

describe('submitAnswer', () => {
  test('saves a trimmed answer and returns only saved/done/status; overwrite is idempotent', async () => {
    const { service, state } = setup();
    const first = await service.submitAnswer(base);
    expect(first).toEqual({ saved: true, done: false, status: 'OPEN' });
    await service.submitAnswer({ ...base, text: 'changed' });

    expect(state.answers.size).toBe(1);
    const stored = [...state.answers.values()][0];
    expect(stored).toMatchObject({ id: 'r1:q1:p-dev', playerId: 'p-dev', text: 'changed', submittedAt: NOW });
  });

  test('audits success without answer text', async () => {
    const { service, deps } = setup();
    await service.submitAnswer({ ...base, text: 'super secret' });
    const entry = deps.audit.mock.calls[0][0];
    expect(entry).toMatchObject({ action: 'ANSWER_SUBMITTED', actorAccountId: 'dev-1', actorType: 'HUMAN' });
    expect(JSON.stringify(entry)).not.toContain('super secret');
    expect(entry.detail.length).toBe(12);
  });

  test('outsider is rejected with FORBIDDEN and audited', async () => {
    const { service, deps, state } = setup();
    await expect(service.submitAnswer({ ...base, accountId: 'outsider' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(state.answers.size).toBe(0);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ANSWER_REJECTED', actorAccountId: 'outsider', detail: expect.objectContaining({ reason: 'NOT_INVITED' }) })
    );
  });

  test('a simulated player is never matched by an account id', async () => {
    const { service } = setup({ players: [{ id: 'p-sim', accountId: 'dev-1', role: 'DEV', simulated: true, done: false }] });
    await expect(service.submitAnswer(base)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test.each(['DRAFT', 'CLOSED', 'REVEALED'])('round in %s is rejected with INVALID_STATE and audited', async (status) => {
    const { service, deps, state } = setup({ status });
    await expect(service.submitAnswer(base)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(state.answers.size).toBe(0);
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ANSWER_REJECTED', detail: expect.objectContaining({ reason: 'ROUND_NOT_OPEN' }) })
    );
  });

  test('unknown question and missing round', async () => {
    const { service } = setup();
    await expect(service.submitAnswer({ ...base, questionId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.submitAnswer({ ...base, questionId: undefined })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.submitAnswer({ ...base, roundId: 'zzz' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('rejects empty, blank and too-long text', async () => {
    const { service, state } = setup();
    for (const text of ['', '   ', undefined, 42]) {
      await expect(service.submitAnswer({ ...base, text })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
    await expect(service.submitAnswer({ ...base, text: 'x'.repeat(MAX_ANSWER_LENGTH + 1) })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.submitAnswer({ ...base, text: 'x'.repeat(MAX_ANSWER_LENGTH) })).resolves.toMatchObject({ saved: true });
    expect(state.answers.size).toBe(1);
  });

  test('multiple roles need playerRole; wrong role is forbidden', async () => {
    const players = [
      { id: 'p-dev', accountId: 'dev-1', role: 'DEV', done: false },
      { id: 'p-qa', accountId: 'dev-1', role: 'QA', done: false },
    ];
    const { service, state } = setup({ players });
    await expect(service.submitAnswer(base)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.submitAnswer({ ...base, playerRole: 'PM' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await service.submitAnswer({ ...base, playerRole: 'QA' });
    expect([...state.answers.keys()]).toEqual(['r1:q1:p-qa']);
  });

  // R-MCP-4.1: one account, one human row and one AI row, kept apart by role.
  describe('same account with a human role and an AI role', () => {
    const twoRows = () => [
      { id: 'r1:dev-1:DEV', accountId: 'dev-1', role: 'DEV', done: false },
      { id: 'r1:dev-1:AI', accountId: 'dev-1', role: 'AI', done: false },
    ];

    test('no playerRole (panel) answers as the human role', async () => {
      const { service, state } = setup({ players: twoRows() });
      await service.submitAnswer(base);
      expect([...state.answers.keys()]).toEqual(['r1:q1:r1:dev-1:DEV']);
    });

    test('playerRole AI answers as the AI row and does not touch the human row', async () => {
      const { service, state } = setup({ players: twoRows() });
      await service.submitAnswer({ ...base, playerRole: 'AI', text: 'agent view' });
      await service.submitAnswer(base);
      expect(state.answers.get('r1:q1:r1:dev-1:AI').text).toBe('agent view');
      expect(state.answers.get('r1:q1:r1:dev-1:DEV').text).toBe('my answer');
      expect(state.answers.size).toBe(2);
    });

    test('done is tracked per row', async () => {
      const { service, state } = setup({ players: twoRows() });
      await service.submitAnswer({ ...base, playerRole: 'AI' });
      const result = await service.submitAnswer({ ...base, questionId: 'q2', playerRole: 'AI' });
      expect(result.done).toBe(true);
      expect(state.players.find((p) => p.role === 'AI').done).toBe(true);
      expect(state.players.find((p) => p.role === 'DEV').done).toBe(false);
    });

    test('an account with only a human role cannot answer as AI', async () => {
      const { service } = setup();
      await expect(service.submitAnswer({ ...base, playerRole: 'AI' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  test('done becomes true after the last question; round stays OPEN until all players finish', async () => {
    const { service, state, deps } = setup();
    expect((await service.submitAnswer(base)).done).toBe(false);
    const result = await service.submitAnswer({ ...base, questionId: 'q2' });
    expect(result).toEqual({ saved: true, done: true, status: 'OPEN' });
    expect(state.players.find((p) => p.id === 'p-dev').done).toBe(true);
    expect(state.players.find((p) => p.id === 'p-pm').done).toBe(false);
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  test('last answer auto-closes the round and enqueues the comparison once', async () => {
    const { service, deps, rounds } = setup();
    await service.submitAnswer(base);
    await service.submitAnswer({ ...base, questionId: 'q2' });
    await service.submitAnswer({ ...base, accountId: 'pm-1' });
    const last = await service.submitAnswer({ ...base, accountId: 'pm-1', questionId: 'q2' });

    expect(last).toEqual({ saved: true, done: true, status: 'CLOSED' });
    expect(rounds.get('r1').status).toBe('CLOSED');
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledWith(ANSWER_COMPARISON_QUEUE, { roundId: 'r1' });
    // A further submit is rejected because the round is closed.
    await expect(service.submitAnswer(base)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
  });

  test('response contains no foreign data', async () => {
    const { service } = setup();
    await service.submitAnswer({ ...base, accountId: 'pm-1', text: 'PM secret' });
    const result = await service.submitAnswer(base);
    expect(Object.keys(result).sort()).toEqual(['done', 'saved', 'status']);
    expect(JSON.stringify(result)).not.toContain('PM secret');
  });

  test('submitSimulatedAnswer uses the same path for simulated players and audits as APP', async () => {
    const players = [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
      { id: 'sim-1', accountId: null, role: 'DEV', simulated: true, done: false },
    ];
    const { service, deps, state } = setup({ players });
    await service.submitSimulatedAnswer({ roundId: 'r1', questionId: 'q1', text: 'sim', playerId: 'sim-1' });
    expect([...state.answers.keys()]).toEqual(['r1:q1:sim-1']);
    expect(deps.audit.mock.calls[0][0]).toMatchObject({ actorType: 'APP', actorAccountId: null });
    // A real player id cannot be targeted through the simulated path.
    await expect(service.submitSimulatedAnswer({ roundId: 'r1', questionId: 'q1', text: 'x', playerId: 'p-pm' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
