/**
 * Unit tests for the simulated-teammates service (R-RE-7.3, 7.4, 7.10, 7.11).
 * In-memory fakes only; no Forge runtime.
 */
import { buildSimulatedPlayer, createSimulatedTeammates } from './simulatedTeammates';
import { redactRoundForViewer } from '../services/privacy';

const NOW = '2024-01-01T12:00:00.000Z';

function setup({ mode = 'LIVE', status = 'DRAFT', extraPlayers = [] } = {}) {
  const state = {
    round: { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1' },
    players: [{ id: 'r1:pm-1:PM', accountId: 'pm-1', role: 'PM', done: false, simulated: false }, ...extraPlayers],
  };
  const repo = {
    getRound: async (id) => (id === 'r1' ? { ...state.round } : null),
    getPlayers: async () => state.players.map((p) => ({ ...p })),
    savePlayers: async (_id, list) => {
      state.players = list.map((p) => ({ ...p }));
    },
  };
  const audit = jest.fn(async () => ({}));
  const service = createSimulatedTeammates({ repo, audit, now: () => NOW });
  return { service, audit, state };
}

const real = (n, role) => ({ id: `r1:acc-${n}:${role}`, accountId: `acc-${n}`, role, done: false, simulated: false });

describe('buildSimulatedPlayer', () => {
  test('builds the documented shape', () => {
    expect(buildSimulatedPlayer('r1', 'DEV')).toEqual({
      id: 'r1:sim:DEV:DEV',
      accountId: 'sim:DEV',
      role: 'DEV',
      displayLabel: 'Sim DEV',
      done: false,
      simulated: true,
    });
  });

  test('rejects PM and unknown roles', () => {
    expect(() => buildSimulatedPlayer('r1', 'PM')).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
    expect(() => buildSimulatedPlayer('r1', 'X')).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });
});

describe('addSimulatedPlayers', () => {
  test('defaults to DEV and QA and audits as APP', async () => {
    const { service, audit, state } = setup();
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1' })).resolves.toEqual({
      roundId: 'r1',
      added: 2,
      total: 3,
      roles: ['DEV', 'QA'],
    });
    expect(state.players.filter((p) => p.simulated).map((p) => p.accountId)).toEqual(['sim:DEV', 'sim:QA']);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'SIMULATED_PLAYERS_ADDED',
      actorType: 'APP',
      actorAccountId: null,
      roundId: 'r1',
      detail: { requestedBy: 'pm-1', simulated: true, roles: ['DEV', 'QA'] },
    });
  });

  test('works on an OPEN round and supports AI', async () => {
    const { service } = setup({ status: 'OPEN' });
    const result = await service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1', roles: ['AI'] });
    expect(result).toMatchObject({ added: 1, roles: ['AI'] });
  });

  test('re-adding is idempotent and writes no extra audit', async () => {
    const { service, audit, state } = setup();
    await service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1' });
    const again = await service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1', roles: ['DEV', 'QA', 'DEV'] });
    expect(again).toMatchObject({ added: 0, total: 3, roles: [] });
    expect(state.players).toHaveLength(3);
    expect(audit).toHaveBeenCalledTimes(1);
  });

  test('simulated players count toward the player cap', async () => {
    // PM + 24 real = 25 seats (with MAX_PLAYERS=26); adding DEV and QA would make 27.
    const extraPlayers = Array.from({ length: 24 }, (_, i) => real(i + 1, i % 2 === 0 ? 'DEV' : 'QA'));
    const { service, state, audit } = setup({ extraPlayers });
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(state.players).toHaveLength(25);
    // The rejection is audited and nothing was saved.
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PLAYER_INVITE_REJECTED', detail: expect.objectContaining({ reason: 'PLAYER_CAP' }) })
    );
    // One seat left: a single role still fits.
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1', roles: ['QA'] })).resolves.toMatchObject({
      total: 26,
    });
  });

  test('rejects a non-PM caller and an anonymous caller', async () => {
    const { service, audit, state } = setup();
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.addSimulatedPlayers({ roundId: 'r1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(state.players).toHaveLength(1);
    expect(audit).not.toHaveBeenCalled();
  });

  test('rejects JUDGE rounds', async () => {
    const { service } = setup({ mode: 'JUDGE' });
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test.each(['REVEALED', 'CLOSED', 'DONE'])('rejects status %s', async (status) => {
    const { service } = setup({ status });
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  test('rejects bad roles and a missing round', async () => {
    const { service } = setup();
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1', roles: ['PM'] })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(service.addSimulatedPlayers({ roundId: 'r1', accountId: 'pm-1', roles: [] })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(service.addSimulatedPlayers({ roundId: 'nope', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('privacy with simulated players', () => {
  test('exposes the simulated flag, and a spoofed sim account id matches nothing', () => {
    const sim = buildSimulatedPlayer('r1', 'DEV');
    const players = [{ id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false }, sim];
    const answers = [{ id: 'a1', roundId: 'r1', questionId: 'q1', playerId: sim.id, text: 'secret', submittedAt: NOW }];
    const view = redactRoundForViewer({ id: 'r1', status: 'OPEN' }, answers, 'sim:DEV', players);
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(view.players.find((p) => p.role === 'DEV')).toMatchObject({ simulated: true });
  });
});

// ---------------------------------------------------------------------------
// simulateAnswers / answerAs (task 7.4)
// ---------------------------------------------------------------------------

/**
 * In-memory world with questions and answers. The fake `submitSimulatedAnswer`
 * mimics roundService: it saves the answer, recomputes "done", and closes the
 * round (one comparison enqueue) when everyone has answered everything.
 */
function setupAnswering({ mode = 'LIVE', status = 'OPEN', realPlayers = [] } = {}) {
  const state = {
    round: { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1' },
    players: [
      { id: 'r1:pm-1:PM', accountId: 'pm-1', role: 'PM', done: true, simulated: false },
      buildSimulatedPlayer('r1', 'DEV'),
      buildSimulatedPlayer('r1', 'QA'),
      ...realPlayers,
    ],
    questions: [
      { id: 'q1', text: 'What if the cart is empty?' },
      { id: 'q2', text: 'What if the user is offline?' },
    ],
    answers: [],
    enqueues: 0,
  };
  const repo = {
    getRound: async (id) => (id === 'r1' ? { ...state.round } : null),
    getPlayers: async () => state.players.map((p) => ({ ...p })),
    savePlayers: async (_id, list) => {
      state.players = list.map((p) => ({ ...p }));
    },
    getQuestions: async () => state.questions,
    getAnswers: async () => state.answers.map((a) => ({ ...a })),
    getActiveRoundId: async (m, key) => (m === 'LIVE' && key === 'KAN-1' ? 'r1' : null),
  };
  const submitSimulatedAnswer = jest.fn(async ({ roundId, questionId, text, playerId }) => {
    if (!state.questions.some((q) => q.id === questionId)) {
      throw Object.assign(new Error('Question not found'), { code: 'NOT_FOUND' });
    }
    if (!text || !text.trim()) throw Object.assign(new Error('empty'), { code: 'INVALID_INPUT' });
    state.answers = state.answers.filter((a) => !(a.playerId === playerId && a.questionId === questionId));
    state.answers.push({ roundId, questionId, playerId, text });
    state.players = state.players.map((p) =>
      p.id === playerId ? { ...p, done: state.questions.every((q) => state.answers.some((a) => a.playerId === p.id && a.questionId === q.id)) } : p
    );
    if (state.players.every((p) => p.done) && state.round.status === 'OPEN') {
      state.round.status = 'CLOSED';
      state.enqueues += 1;
    }
    return { saved: true, status: state.round.status };
  });
  const audit = jest.fn(async () => ({}));
  const service = createSimulatedTeammates({ repo, audit, now: () => NOW, submitSimulatedAnswer });
  return { service, audit, state, submitSimulatedAnswer };
}

describe('simulateAnswers', () => {
  test('fills only missing answers, returns counts only, audits once', async () => {
    const { service, state, audit } = setupAnswering();
    // DEV already answered q1 on their own.
    state.answers.push({ roundId: 'r1', questionId: 'q1', playerId: 'r1:sim:DEV:DEV', text: 'mine' });
    const result = await service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' });
    expect(result).toEqual({ written: 3, remainingPlayers: 0 });
    expect(state.answers.find((a) => a.playerId === 'r1:sim:DEV:DEV' && a.questionId === 'q1').text).toBe('mine');
    expect(JSON.stringify(result)).not.toMatch(/literal|Block it/i);
    const rows = audit.mock.calls.map((c) => c[0]).filter((e) => e.action === 'SIMULATED_ANSWERS_WRITTEN');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorType: 'APP',
      actorAccountId: null,
      roundId: 'r1',
      detail: { requestedBy: 'pm-1', simulated: true, written: 3, roundId: 'r1' },
    });
  });

  test('auto-closes on the last answer with exactly one enqueue', async () => {
    const { service, state } = setupAnswering();
    await service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' });
    expect(state.round.status).toBe('CLOSED');
    expect(state.enqueues).toBe(1);
  });

  test('a second run on a still-open round writes 0', async () => {
    const { service, state } = setupAnswering({
      realPlayers: [{ id: 'r1:acc-1:DEV', accountId: 'acc-1', role: 'DEV', done: false, simulated: false }],
    });
    const first = await service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' });
    expect(first).toEqual({ written: 4, remainingPlayers: 1 });
    expect(state.round.status).toBe('OPEN');
    const second = await service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' });
    expect(second).toEqual({ written: 0, remainingPlayers: 1 });
  });

  test('stops gracefully when the round closes mid-way', async () => {
    const { service, submitSimulatedAnswer } = setupAnswering();
    submitSimulatedAnswer.mockImplementationOnce(async () => ({ saved: true, status: 'CLOSED' }));
    const result = await service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' });
    expect(result.written).toBe(1);
    expect(submitSimulatedAnswer).toHaveBeenCalledTimes(1);
  });

  test('rejects non-PM, JUDGE and wrong status without writing', async () => {
    const a = setupAnswering();
    await expect(a.service.simulateAnswers({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const b = setupAnswering({ mode: 'JUDGE' });
    await expect(b.service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const c = setupAnswering({ status: 'DRAFT' });
    await expect(c.service.simulateAnswers({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    [a, b, c].forEach((w) => expect(w.submitSimulatedAnswer).not.toHaveBeenCalled());
  });
});

describe('answerAs', () => {
  test('writes as the simulated player of the role and returns counts only', async () => {
    const { service, submitSimulatedAnswer, audit } = setupAnswering();
    const result = await service.answerAs({ roundId: 'r1', accountId: 'pm-1', role: 'QA', questionId: 'q1', text: 'secret text' });
    expect(result).toEqual({ written: 1, remainingPlayers: 2 });
    expect(JSON.stringify(result)).not.toContain('secret text');
    expect(submitSimulatedAnswer).toHaveBeenCalledWith({ roundId: 'r1', questionId: 'q1', text: 'secret text', playerId: 'r1:sim:QA:QA' });
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'SIMULATED_ANSWERS_WRITTEN',
      detail: { requestedBy: 'pm-1', simulated: true, written: 1 },
    });
    expect(JSON.stringify(audit.mock.calls)).not.toContain('secret text');
  });

  test('rejects unknown role, missing simulated player, bad question and bad text', async () => {
    const { service } = setupAnswering();
    await expect(service.answerAs({ roundId: 'r1', accountId: 'pm-1', role: 'PM', questionId: 'q1', text: 'x' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(service.answerAs({ roundId: 'r1', accountId: 'pm-1', role: 'AI', questionId: 'q1', text: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.answerAs({ roundId: 'r1', accountId: 'pm-1', role: 'DEV', questionId: 'zz', text: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.answerAs({ roundId: 'r1', accountId: 'pm-1', role: 'DEV', questionId: 'q1', text: ' ' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  test('rejects non-PM, JUDGE and non-OPEN rounds', async () => {
    const args = { roundId: 'r1', role: 'DEV', questionId: 'q1', text: 'x' };
    await expect(setupAnswering().service.answerAs({ ...args, accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(setupAnswering({ mode: 'JUDGE' }).service.answerAs({ ...args, accountId: 'pm-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(setupAnswering({ status: 'CLOSED' }).service.answerAs({ ...args, accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});

describe('resolveActiveLiveRoundId', () => {
  test('looks up the LIVE index and fails when there is none', async () => {
    const { service } = setupAnswering();
    await expect(service.resolveActiveLiveRoundId('KAN-1')).resolves.toBe('r1');
    await expect(service.resolveActiveLiveRoundId('KAN-2')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
