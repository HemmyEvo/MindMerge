/**
 * Unit tests for questionService update/add/remove (R-QW-3.2, 3.3, 3.10).
 * In-memory fakes only: no Forge runtime or network.
 */
import {
  createQuestionService, MIN_TEXT_LENGTH, MAX_TEXT_LENGTH,
  MIN_TIME_LIMIT_MINUTES, MAX_TIME_LIMIT_MINUTES, isValidTimeLimitMinutes,
} from './questionService';
import * as clientConstants from '../frontend/constants';

describe('isValidTimeLimitMinutes', () => {
  test.each([5, 15, 60, 1440, 43200])('accepts %p', (v) => expect(isValidTimeLimitMinutes(v)).toBe(true));
  test.each([4, 43201, 0, -5, 7.5, NaN, '60', null, undefined])('rejects %p', (v) =>
    expect(isValidTimeLimitMinutes(v)).toBe(false));
  test('frontend constants mirror the server range', () => {
    expect(clientConstants.MIN_TIME_LIMIT_MINUTES).toBe(MIN_TIME_LIMIT_MINUTES);
    expect(clientConstants.MAX_TIME_LIMIT_MINUTES).toBe(MAX_TIME_LIMIT_MINUTES);
  });
});

const NOW = '2024-01-01T12:00:00.000Z';

function makeQuestions(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `r1:g1:q${i + 1}`,
    position: i + 1,
    text: `Original question number ${i + 1}?`,
    why_asked: 'because',
    source_refs: ['KAN-1'],
    origin: i === 0 ? 'CHECKLIST' : 'AI',
    generation: 1,
  }));
}

function setup({ status = 'DRAFT', count = 4 } = {}) {
  const state = {
    round: { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1' },
    questions: makeQuestions(count),
  };
  const repo = {
    getRound: async (id) => (id === 'r1' ? { ...state.round } : null),
    getQuestions: async () => state.questions.map((q) => ({ ...q })),
    saveQuestions: jest.fn(async (_id, list) => {
      state.questions = list.map((q) => ({ ...q }));
    }),
  };
  const audit = jest.fn(async () => ({}));
  let counter = 0;
  const service = createQuestionService({ repo, audit, now: () => NOW, newId: () => `n${++counter}` });
  return { service, repo, audit, state };
}

const PM = 'pm-1';

describe('updateQuestion', () => {
  test('edits text, flags edited_by_pm, keeps origin, audits the original text', async () => {
    const { service, audit, state } = setup();
    const { question } = await service.updateQuestion({
      roundId: 'r1', questionId: 'r1:g1:q1', text: '  A brand new wording of it?  ', accountId: PM,
    });
    expect(question).toMatchObject({ text: 'A brand new wording of it?', edited_by_pm: true, origin: 'CHECKLIST' });
    expect(state.questions[0].text).toBe('A brand new wording of it?');
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'QUESTION_EDITED',
      actorType: 'HUMAN',
      actorAccountId: PM,
      detail: { questionId: 'r1:g1:q1', originalText: 'Original question number 1?', newText: 'A brand new wording of it?' },
    });
  });

  test('unchanged text writes nothing', async () => {
    const { service, audit, repo } = setup();
    await service.updateQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', text: 'Original question number 1?', accountId: PM });
    expect(audit).not.toHaveBeenCalled();
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('rejects text outside the schema length limits and unknown ids', async () => {
    const { service, repo } = setup();
    const call = (text, questionId = 'r1:g1:q1') => service.updateQuestion({ roundId: 'r1', questionId, text, accountId: PM });
    await expect(call('x'.repeat(MIN_TEXT_LENGTH - 1))).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(call('x'.repeat(MAX_TEXT_LENGTH + 1))).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(call(42)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(call('A valid question text?', 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('updates answer choices when options are provided', async () => {
    const { service, state } = setup();
    const { question } = await service.updateQuestion({
      roundId: 'r1',
      questionId: 'r1:g1:q1',
      text: 'Original question number 1?',
      options: ['  Choice A  ', '', 'Choice B'],
      accountId: PM,
    });
    expect(question.options).toEqual(['Choice A', 'Choice B']);
    expect(question.edited_by_pm).toBe(true);
    expect(state.questions[0].options).toEqual(['Choice A', 'Choice B']);
  });
});

describe('addQuestion', () => {
  test('adds a PM-origin question at the end and audits it when below 5', async () => {
    const { service, audit, state } = setup({ count: 3 });
    const { question, count } = await service.addQuestion({
      roundId: 'r1',
      text: 'What if the user is offline?',
      options: ['Queue locally', 'Show offline error'],
      accountId: PM,
    });
    expect(count).toBe(4);
    expect(question).toMatchObject({
      origin: 'PM',
      position: 4,
      source_refs: ['KAN-1'],
      generation: 1,
      options: ['Queue locally', 'Show offline error'],
    });
    expect(state.questions).toHaveLength(4);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'QUESTION_ADDED', actorAccountId: PM });
  });

  test('refuses a 6th question', async () => {
    const { service, repo } = setup({ count: 5 });
    await expect(
      service.addQuestion({ roundId: 'r1', text: 'One question too many?', accountId: PM })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('validates text length', async () => {
    const { service } = setup({ count: 3 });
    await expect(service.addQuestion({ roundId: 'r1', text: 'short', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('removeQuestion', () => {
  test('removes, renumbers positions and audits the removed text', async () => {
    const { service, audit, state } = setup({ count: 4 });
    await expect(service.removeQuestion({ roundId: 'r1', questionId: 'r1:g1:q2', accountId: PM })).resolves.toEqual({
      removed: 'r1:g1:q2',
      count: 3,
    });
    expect(state.questions.map((q) => [q.id, q.position])).toEqual([['r1:g1:q1', 1], ['r1:g1:q3', 2], ['r1:g1:q4', 3]]);
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'QUESTION_REMOVED',
      detail: { originalText: 'Original question number 2?', count: 3 },
    });
  });

  test('refuses to go below 1 question', async () => {
    const { service, repo } = setup({ count: 1 });
    await expect(service.removeQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', accountId: PM })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('unknown question is NOT_FOUND', async () => {
    const { service } = setup();
    await expect(service.removeQuestion({ roundId: 'r1', questionId: 'zzz', accountId: PM })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('regenerateQuestions', () => {
  // Own setup: needs saveRound and an enqueue fake.
  function setupRegen({ status = 'DRAFT', roundExtra = {}, enqueueError = null } = {}) {
    const state = {
      round: { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1', ...roundExtra },
      questions: makeQuestions(4),
    };
    const repo = {
      getRound: async () => ({ ...state.round }),
      getQuestions: async () => state.questions.map((q) => ({ ...q })),
      saveQuestions: jest.fn(),
      saveRound: jest.fn(async (r) => {
        state.round = { ...r };
      }),
    };
    const audit = jest.fn(async () => ({}));
    const enqueue = jest.fn(async () => {
      if (enqueueError) throw enqueueError;
    });
    const service = createQuestionService({ repo, audit, now: () => NOW, newId: () => 'n1', enqueue });
    return { service, repo, audit, enqueue, state };
  }

  test('bumps generation, counts it, enqueues { roundId, generation } and audits', async () => {
    const { service, enqueue, audit, state, repo } = setupRegen();
    await expect(service.regenerateQuestions({ roundId: 'r1', accountId: PM })).resolves.toEqual({
      roundId: 'r1', generation: 2, state: 'QUEUED', regenerationsLeft: 2,
    });
    expect(state.round).toMatchObject({ current_generation: 2, regeneration_count: 1, generation: { state: 'QUEUED' } });
    expect(enqueue).toHaveBeenCalledWith('question-generation', { roundId: 'r1', generation: 2 });
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'QUESTIONS_REGENERATION_REQUESTED', actorType: 'HUMAN', actorAccountId: PM,
      detail: { generation: 2, regenerationCount: 1, retry: false },
    });
    // The old questions stay until the worker replaces them.
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('the 4th request is refused and audited; nothing is enqueued', async () => {
    const { service, enqueue, audit } = setupRegen();
    for (let i = 0; i < 3; i += 1) await service.regenerateQuestions({ roundId: 'r1', accountId: PM });
    expect(enqueue).toHaveBeenCalledTimes(3);
    audit.mockClear();
    await expect(service.regenerateQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(enqueue).toHaveBeenCalledTimes(3);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'QUESTION_EDIT_REJECTED', detail: { reason: 'REGENERATION_LIMIT' } });
  });

  test('non-PM is FORBIDDEN and non-DRAFT is INVALID_STATE, with no enqueue', async () => {
    const a = setupRegen();
    await expect(a.service.regenerateQuestions({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const b = setupRegen({ status: 'OPEN' });
    await expect(b.service.regenerateQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(a.enqueue).not.toHaveBeenCalled();
    expect(b.enqueue).not.toHaveBeenCalled();
    expect(a.repo.saveRound).not.toHaveBeenCalled();
  });

  test('enqueue failure is recorded as ENQUEUE_FAILED, not thrown; a retry reuses the generation and the count', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failing = setupRegen({ enqueueError: new Error('queue down') });
    await expect(failing.service.regenerateQuestions({ roundId: 'r1', accountId: PM })).resolves.toMatchObject({
      generation: 2, state: 'ENQUEUE_FAILED',
    });
    expect(failing.state.round).toMatchObject({ current_generation: 2, regeneration_count: 1, generation: { state: 'ENQUEUE_FAILED' } });

    // Retry from the saved ENQUEUE_FAILED state, with a working queue.
    const retry = setupRegen({ roundExtra: failing.state.round });
    await expect(retry.service.regenerateQuestions({ roundId: 'r1', accountId: PM })).resolves.toMatchObject({
      generation: 2, state: 'QUEUED', regenerationsLeft: 2,
    });
    expect(retry.enqueue).toHaveBeenCalledWith('question-generation', { roundId: 'r1', generation: 2 });
    expect(retry.state.round.regeneration_count).toBe(1);
    spy.mockRestore();
  });
});

describe('invitePlayers (delegates to roundService, R-QW-3.6)', () => {
  test('passes only roundId, accountId and invitees through and returns the result unchanged', async () => {
    const invite = jest.fn(async () => ({ roundId: 'r1', added: 2, total: 3, roles: ['PM', 'DEV', 'AI'] }));
    const repo = { getRound: jest.fn(), getQuestions: jest.fn(), saveQuestions: jest.fn() };
    const service = createQuestionService({ repo, audit: jest.fn(), now: () => NOW, newId: () => 'n1', invite });
    const invitees = [{ accountId: 'dev-1', role: 'DEV' }, { accountId: 'agent-1', role: 'AI' }];

    const result = await service.invitePlayers({ roundId: 'r1', accountId: PM, invitees, extra: 'ignored' });

    expect(invite).toHaveBeenCalledWith({ roundId: 'r1', accountId: PM, invitees });
    expect(result).toMatchObject({ added: 2, total: 3 });
  });

  test('rule errors from roundService propagate (non-PM, bad role)', async () => {
    const invite = jest.fn(async () => {
      throw Object.assign(new Error('nope'), { code: 'FORBIDDEN' });
    });
    const service = createQuestionService({ repo: {}, audit: jest.fn(), now: () => NOW, newId: () => 'n1', invite });
    await expect(service.invitePlayers({ roundId: 'r1', accountId: 'dev-1', invitees: [] })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('shared PM + DRAFT guard', () => {
  const calls = {
    updateQuestion: (s, accountId) => s.updateQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', text: 'Reworded question text?', accountId }),
    addQuestion: (s, accountId) => s.addQuestion({ roundId: 'r1', text: 'A fresh question here?', accountId }),
    removeQuestion: (s, accountId) => s.removeQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', accountId }),
  };

  test.each(Object.keys(calls))('%s: non-PM is FORBIDDEN, audited, nothing saved', async (name) => {
    const { service, audit, repo } = setup();
    await expect(calls[name](service, 'dev-1')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.saveQuestions).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'QUESTION_EDIT_REJECTED', actorAccountId: 'dev-1', detail: { reason: 'NOT_PM' } });
  });

  test.each(Object.keys(calls))('%s: non-DRAFT round is INVALID_STATE', async (name) => {
    const { service, repo } = setup({ status: 'OPEN' });
    await expect(calls[name](service, PM)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(repo.saveQuestions).not.toHaveBeenCalled();
  });

  test('missing caller and missing round', async () => {
    const { service } = setup();
    await expect(calls.addQuestion(service, undefined)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.addQuestion({ roundId: 'nope', text: 'A fresh question here?', accountId: PM })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('approveQuestions (R-QW-3.3, 3.6, 3.7, 3.8)', () => {
  const PM_PLAYER = { id: 'p-pm', accountId: PM, role: 'PM' };
  const DEV_PLAYER = { id: 'p-dev', accountId: 'dev-1', role: 'DEV' };

  function setupApprove({ status = 'DRAFT', count = 3, players = [PM_PLAYER, DEV_PLAYER], roundExtra = {}, questions } = {}) {
    const state = {
      round: { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: PM, timerEndsAt: null, generation: { state: 'READY' }, ...roundExtra },
      questions: questions || makeQuestions(count),
    };
    const repo = {
      getRound: async () => ({ ...state.round }),
      getQuestions: async () => state.questions.map((q) => ({ ...q })),
      getPlayers: async () => players.map((p) => ({ ...p })),
      saveQuestions: jest.fn(),
      saveRound: jest.fn(async (r) => {
        state.round = { ...r };
      }),
    };
    const audit = jest.fn(async () => ({}));
    const service = createQuestionService({ repo, audit, now: () => NOW, newId: () => 'n1', enqueue: jest.fn() });
    return { service, repo, audit, state };
  }

  test('opens the round, sets timerEndsAt with the 24h default and audits ids + limit', async () => {
    const { service, state, audit } = setupApprove();
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).resolves.toEqual({
      roundId: 'r1', status: 'OPEN', timerEndsAt: '2024-01-02T12:00:00.000Z', timeLimitMinutes: 1440, questionCount: 3,
    });
    expect(state.round).toMatchObject({ status: 'OPEN', timerEndsAt: '2024-01-02T12:00:00.000Z', timeLimitMinutes: 1440 });
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'QUESTIONS_APPROVED', actorType: 'HUMAN', actorAccountId: PM,
      detail: { questionCount: 3, questionIds: ['r1:g1:q1', 'r1:g1:q2', 'r1:g1:q3'], timeLimitMinutes: 1440 },
    });
  });

  test.each([[15, '2024-01-01T12:15:00.000Z'], [60, '2024-01-01T13:00:00.000Z'], [1440, '2024-01-02T12:00:00.000Z']])(
    'time limit %i minutes sets the deadline', async (minutes, expected) => {
      const { service, state } = setupApprove();
      await service.approveQuestions({ roundId: 'r1', accountId: PM, timeLimitMinutes: minutes });
      expect(state.round.timerEndsAt).toBe(expected);
    }
  );

  test('collects every validation problem into one INVALID_INPUT with details; nothing saved', async () => {
    const { service, repo, audit } = setupApprove({
      count: 0, players: [PM_PLAYER], roundExtra: { generation: { state: 'QUEUED' } },
    });
    let error;
    try {
      await service.approveQuestions({ roundId: 'r1', accountId: PM, timeLimitMinutes: 4 });
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: 'INVALID_INPUT' });
    expect(error.details).toHaveLength(4); // time limit, generating, count, players
    expect(error.details).toContain('The time limit must be a whole number of minutes from 5 to 43200 (30 days).');
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'QUESTIONS_APPROVAL_REJECTED', detail: { reasonCount: 4 } });
  });

  test('rejects 6 questions and a question with invalid text length', async () => {
    const six = setupApprove({ count: 6 });
    await expect(six.service.approveQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const bad = makeQuestions(3);
    bad[1].text = 'x'.repeat(MAX_TEXT_LENGTH + 1);
    const long = setupApprove({ questions: bad });
    await expect(long.service.approveQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({
      code: 'INVALID_INPUT', details: [expect.stringContaining('Question 2')],
    });
    expect(long.repo.saveRound).not.toHaveBeenCalled();
  });

  test('double click: the second call on the now OPEN round is INVALID_STATE and changes nothing', async () => {
    const { service, state, repo } = setupApprove();
    await service.approveQuestions({ roundId: 'r1', accountId: PM, timeLimitMinutes: 60 });
    const opened = { ...state.round };
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM, timeLimitMinutes: 15 })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(repo.saveRound).toHaveBeenCalledTimes(1);
    expect(state.round).toEqual(opened);
  });

  test('non-PM is FORBIDDEN and audited; round stays DRAFT', async () => {
    const { service, state, audit } = setupApprove();
    await expect(service.approveQuestions({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(state.round.status).toBe('DRAFT');
    expect(audit.mock.calls[0][0]).toMatchObject({ action: 'QUESTION_EDIT_REJECTED', detail: { reason: 'NOT_PM' } });
  });
});
