/**
 * Authorisation and validation tests for the PM question review
 * (task 3.6; R-QW-3.3, R-QW-3.9).
 *
 * Three parts, adding only what questionService.test.js and
 * resolvers/pmOnly.test.js do not already cover:
 *  1) A matrix: 6 PM review actions x 5 round statuses x 7 actors.
 *     Only the PM on a DRAFT round is ALLOWED (invitePlayers also on OPEN,
 *     following roundService). Rejected calls change nothing, enqueue nothing
 *     and write exactly one audit row naming the caller.
 *  2) The 3 to 5 question and text length boundaries, end to end.
 *  3) JUDGE rounds follow the same rules and never touch Jira.
 *
 * In-memory fakes only: no Forge runtime or network.
 */
import { createQuestionService, MIN_TEXT_LENGTH, MAX_TEXT_LENGTH } from './questionService';
import { createRoundService } from './roundService';

// If any code path tried to call Jira through @forge/api, these would be hit.
const mockJiraCall = jest.fn();
jest.mock(
  '@forge/api',
  () => ({
    __esModule: true,
    default: { asUser: () => ({ requestJira: mockJiraCall }), asApp: () => ({ requestJira: mockJiraCall }) },
    asUser: () => ({ requestJira: mockJiraCall }),
    asApp: () => ({ requestJira: mockJiraCall }),
    route: (strings, ...values) => String.raw(strings, ...values),
  }),
  { virtual: true }
);

const NOW = '2024-01-01T12:00:00.000Z';
const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'DONE'];

function makeQuestions(n, text = (i) => `Original question number ${i + 1}?`) {
  return Array.from({ length: n }, (_, i) => ({
    id: `r1:g1:q${i + 1}`,
    position: i + 1,
    text: text(i),
    why_asked: 'because',
    source_refs: ['KAN-1'],
    origin: 'AI',
    generation: 1,
  }));
}

/** Stateful in-memory fixture wiring the real questionService and roundService. */
function setup({ status = 'DRAFT', mode = 'LIVE', count = 3, texts } = {}) {
  const state = {
    round: {
      id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1',
      current_generation: 1, regeneration_count: 0, generation: { state: 'READY' },
    },
    questions: makeQuestions(count, texts),
    players: [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
      { id: 'dev-1:DEV', accountId: 'dev-1', role: 'DEV', done: false },
      { id: 'qa-1:QA', accountId: 'qa-1', role: 'QA', done: false },
      { id: 'ai-1:AI', accountId: 'ai-1', role: 'AI', done: false },
    ],
  };
  const repo = {
    getRound: async (id) => (id === 'r1' ? { ...state.round } : null),
    saveRound: jest.fn(async (r) => {
      state.round = { ...r };
    }),
    getQuestions: async () => state.questions.map((q) => ({ ...q })),
    saveQuestions: jest.fn(async (_id, list) => {
      state.questions = list.map((q) => ({ ...q }));
    }),
    getPlayers: async () => state.players.map((p) => ({ ...p })),
    savePlayers: jest.fn(async (_id, list) => {
      state.players = list.map((p) => ({ ...p }));
    }),
  };
  const audit = jest.fn(async () => ({}));
  const enqueue = jest.fn(async () => 'job');
  const roundSvc = createRoundService({
    repo, audit, enqueue, now: () => NOW, newId: () => 'x',
    getContext: jest.fn(), computeRisk: jest.fn(),
  });
  let n = 0;
  const service = createQuestionService({
    repo, audit, enqueue, now: () => NOW, newId: () => `n${++n}`,
    invite: (args) => roundSvc.invitePlayers(args),
  });
  const snapshot = () => JSON.stringify({ round: state.round, questions: state.questions, players: state.players });
  return { service, repo, audit, enqueue, state, snapshot };
}

// ---------------------------------------------------------------------------
// 1) Matrix
// ---------------------------------------------------------------------------
const ACTORS = {
  PM: 'pm-1',
  DEV: 'dev-1',
  QA: 'qa-1',
  AI: 'ai-1',
  OUTSIDER: 'outsider-1',
  UNAUTHENTICATED: undefined,
  // A real caller claiming the id of a simulated (dev helper) player.
  SIM_SPOOF: 'sim:DEV',
};

const CALLS = {
  updateQuestion: (s, accountId) => s.updateQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', text: 'Reworded question text?', accountId }),
  addQuestion: (s, accountId) => s.addQuestion({ roundId: 'r1', text: 'A fresh question here?', accountId }),
  removeQuestion: (s, accountId) => s.removeQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', accountId }),
  regenerateQuestions: (s, accountId) => s.regenerateQuestions({ roundId: 'r1', accountId }),
  // Re-inviting an existing member is a valid no-op invite.
  invitePlayers: (s, accountId) => s.invitePlayers({ roundId: 'r1', accountId, invitees: [{ accountId: 'dev-1', role: 'DEV' }] }),
  approveQuestions: (s, accountId) => s.approveQuestions({ roundId: 'r1', accountId, timeLimitMinutes: 60 }),
};

const REJECT_AUDIT = {
  updateQuestion: 'QUESTION_EDIT_REJECTED',
  addQuestion: 'QUESTION_EDIT_REJECTED',
  removeQuestion: 'QUESTION_EDIT_REJECTED',
  regenerateQuestions: 'QUESTION_EDIT_REJECTED',
  approveQuestions: 'QUESTION_EDIT_REJECTED',
  invitePlayers: 'PLAYER_INVITE_REJECTED',
};

function expectedOutcome(actor, action, status) {
  if (actor !== 'PM') return 'FORBIDDEN'; // the PM check comes before the status check
  if (action === 'invitePlayers') return status === 'DRAFT' || status === 'OPEN' ? 'ALLOWED' : 'INVALID_STATE';
  return status === 'DRAFT' ? 'ALLOWED' : 'INVALID_STATE';
}

const CELLS = [];
for (const actor of Object.keys(ACTORS)) {
  for (const action of Object.keys(CALLS)) {
    for (const status of STATUSES) CELLS.push([actor, action, status, expectedOutcome(actor, action, status)]);
  }
}

describe('PM review authorisation matrix (R-QW-3.9)', () => {
  test('covers 7 actors x 6 actions x 5 statuses', () => {
    expect(CELLS).toHaveLength(7 * 6 * 5);
  });

  test.each(CELLS)('%s / %s / %s -> %s', async (actor, action, status, outcome) => {
    // Rounds are fixed at 3 questions, so give add/remove room to succeed when testing auth.
    const count = action === 'addQuestion' ? 2 : action === 'removeQuestion' ? 4 : 3;
    const { service, audit, enqueue, snapshot } = setup({ status, count });
    const accountId = ACTORS[actor];
    const before = snapshot();

    const promise = CALLS[action](service, accountId);

    if (outcome === 'ALLOWED') {
      await expect(promise).resolves.toBeDefined();
      return;
    }

    await expect(promise).rejects.toMatchObject({ code: outcome });
    expect(snapshot()).toBe(before);
    expect(enqueue).not.toHaveBeenCalled();

    if (accountId) {
      expect(audit).toHaveBeenCalledTimes(1);
      expect(audit.mock.calls[0][0]).toMatchObject({
        action: REJECT_AUDIT[action], actorType: 'HUMAN', actorAccountId: accountId, roundId: 'r1',
      });
    } else {
      expect(audit).not.toHaveBeenCalled();
    }
  });
});

// ---------------------------------------------------------------------------
// 2) Boundaries, end to end (R-QW-3.3)
// ---------------------------------------------------------------------------
describe('question count and text length boundaries (R-QW-3.3)', () => {
  const PM = 'pm-1';
  const minText = 'x'.repeat(MIN_TEXT_LENGTH);
  const maxText = 'y'.repeat(MAX_TEXT_LENGTH);
  const tooShort = 'x'.repeat(MIN_TEXT_LENGTH - 1);
  const tooLong = 'y'.repeat(MAX_TEXT_LENGTH + 1);

  test('question count boundaries: remove blocked at 1, add blocked at 5, text limits on update, approve opens at 3', async () => {
    const { service, state } = setup({ count: 3 });
    const update = (text) => service.updateQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', text, accountId: PM });

    // Remove is blocked at the 1 question minimum.
    const one = setup({ count: 1 });
    await expect(one.service.removeQuestion({ roundId: 'r1', questionId: 'r1:g1:q1', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(one.state.questions).toHaveLength(1);

    // Add is blocked at the 5 question maximum.
    const five = setup({ count: 5 });
    await expect(five.service.addQuestion({ roundId: 'r1', text: 'A perfectly fine sixth question?', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(five.state.questions).toHaveLength(5);

    // Update: exactly min / max length OK, one outside rejected.
    await expect(update(minText)).resolves.toBeDefined();
    await expect(update(maxText)).resolves.toBeDefined();
    await expect(update(tooShort)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(update(tooLong)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(state.questions[0].text).toBe(maxText);

    // Add from 4: rejected texts do not count towards the limit, valid text reaches 5.
    const four = setup({ count: 4 });
    await expect(four.service.addQuestion({ roundId: 'r1', text: tooShort, accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(four.service.addQuestion({ roundId: 'r1', text: tooLong, accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(four.state.questions).toHaveLength(4);
    await expect(four.service.addQuestion({ roundId: 'r1', text: minText, accountId: PM })).resolves.toMatchObject({ count: 5 });

    // Approve with 3 questions opens the round.
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).resolves.toMatchObject({ status: 'OPEN', questionCount: 3 });
    expect(state.round.status).toBe('OPEN');
  });

  test('approve with exactly 3 questions opens the round', async () => {
    const { service } = setup({ count: 3 });
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).resolves.toMatchObject({ status: 'OPEN', questionCount: 3 });
  });

  test('approve accepts text at exactly min and max length', async () => {
    const { service } = setup({ count: 3, texts: (i) => (i === 0 ? minText : i === 1 ? maxText : 'A normal question?') });
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).resolves.toMatchObject({ status: 'OPEN' });
  });

  test.each([
    ['min - 1', tooShort],
    ['max + 1', tooLong],
  ])('approve rejects a stored question at %s characters and names it', async (_label, bad) => {
    const { service, state, repo } = setup({ count: 3, texts: (i) => (i === 2 ? bad : 'A normal question?') });
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({
      code: 'INVALID_INPUT', details: [expect.stringContaining('Question 3')],
    });
    expect(state.round.status).toBe('DRAFT');
    expect(repo.saveRound).not.toHaveBeenCalled();
  });

  test.each([[0], [6]])('approve rejects %i questions', async (count) => {
    const { service, state } = setup({ count });
    await expect(service.approveQuestions({ roundId: 'r1', accountId: PM })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(state.round.status).toBe('DRAFT');
  });
});

// ---------------------------------------------------------------------------
// 3) JUDGE rounds
// The design has no JUDGE-specific rule for PM review: the same guards apply,
// and the audit rows are tagged with mode JUDGE. No Jira call may happen.
// ---------------------------------------------------------------------------
describe('JUDGE rounds (sandbox)', () => {
  beforeEach(() => mockJiraCall.mockClear());

  test.each(Object.keys(CALLS))('%s by the PM works on a DRAFT JUDGE round without any Jira call', async (action) => {
    const count = action === 'addQuestion' ? 2 : action === 'removeQuestion' ? 4 : 3;
    const { service, audit } = setup({ mode: 'JUDGE', count });
    await expect(CALLS[action](service, 'pm-1')).resolves.toBeDefined();
    expect(mockJiraCall).not.toHaveBeenCalled();
    audit.mock.calls.forEach(([entry]) => expect(entry.mode).toBe('JUDGE'));
  });

  test.each(Object.keys(CALLS))('%s by a non-PM is FORBIDDEN on a JUDGE round and audited as JUDGE', async (action) => {
    const { service, audit, snapshot } = setup({ mode: 'JUDGE' });
    const before = snapshot();
    await expect(CALLS[action](service, 'dev-1')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(snapshot()).toBe(before);
    expect(audit.mock.calls[0][0]).toMatchObject({ mode: 'JUDGE', actorAccountId: 'dev-1' });
    expect(mockJiraCall).not.toHaveBeenCalled();
  });
});
