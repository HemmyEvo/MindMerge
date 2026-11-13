/**
 * PM-only check on every question-review resolver (task 3.5; R-QW-3.9).
 *
 * Calls the REAL resolvers and the REAL services (questionService and
 * roundService) against an in-memory repository fake. For each of the six PM
 * resolvers, a non-PM must get FORBIDDEN, nothing may be written except one
 * audit row naming the caller, and no job may be queued. A forged payload
 * identity (accountId / pmAccountId) must not change the outcome, and a
 * missing caller is FORBIDDEN too.
 */
import { setRepository } from '../storage/repository';
import {
  updateQuestion,
  addQuestion,
  removeQuestion,
  regenerateQuestions,
  invitePlayers,
  approveQuestions,
} from './index';

// Spy on the queue: a rejected PM action must never enqueue anything.
const mockPush = jest.fn();
jest.mock('@forge/events', () => ({
  Queue: jest.fn().mockImplementation(() => ({ push: mockPush })),
}));

const QUESTIONS = [1, 2, 3].map((n) => ({ id: `q${n}`, position: n, text: `Question number ${n} is long enough?`, origin: 'AI' }));

function makeRepo() {
  const round = {
    id: 'r1',
    issueKey: 'KAN-1',
    mode: 'LIVE',
    status: 'DRAFT',
    pmAccountId: 'pm-1',
    regeneration_count: 0,
    current_generation: 1,
    generation: { state: 'READY' },
  };
  const players = [
    { id: 'p-pm', accountId: 'pm-1', role: 'PM' },
    { id: 'p-dev', accountId: 'dev-1', role: 'DEV' },
  ];
  return {
    getRound: jest.fn(async () => ({ ...round })),
    getPlayers: jest.fn(async () => players.map((p) => ({ ...p }))),
    getQuestions: jest.fn(async () => QUESTIONS.map((q) => ({ ...q }))),
    saveRound: jest.fn(),
    savePlayers: jest.fn(),
    saveQuestions: jest.fn(),
    setActiveRoundId: jest.fn(),
    appendAudit: jest.fn(async (entry) => entry),
  };
}

// One row per resolver, with a valid payload so only the PM check can reject it.
const CASES = [
  ['updateQuestion', updateQuestion, { roundId: 'r1', questionId: 'q1', text: 'A brand new question text?' }, 'QUESTION_EDIT_REJECTED'],
  ['addQuestion', addQuestion, { roundId: 'r1', text: 'A brand new question text?' }, 'QUESTION_EDIT_REJECTED'],
  ['removeQuestion', removeQuestion, { roundId: 'r1', questionId: 'q1' }, 'QUESTION_EDIT_REJECTED'],
  ['regenerateQuestions', regenerateQuestions, { roundId: 'r1' }, 'QUESTION_EDIT_REJECTED'],
  ['invitePlayers', invitePlayers, { roundId: 'r1', invitees: [{ accountId: 'qa-1', role: 'QA' }] }, 'PLAYER_INVITE_REJECTED'],
  ['approveQuestions', approveQuestions, { roundId: 'r1', timeLimitMinutes: 60 }, 'QUESTION_EDIT_REJECTED'],
];

// Everything that would change storage. appendAudit is checked separately.
const WRITES = ['saveRound', 'savePlayers', 'saveQuestions', 'setActiveRoundId'];

describe.each(CASES)('%s is PM-only', (_name, resolve, payload, auditAction) => {
  let repo;
  beforeEach(() => {
    repo = makeRepo();
    setRepository(repo);
    mockPush.mockClear();
  });
  afterAll(() => setRepository(null));

  test('a non-PM gets FORBIDDEN, writes nothing, enqueues nothing, and is audited', async () => {
    // The payload tries to claim the PM identity; only req.context counts.
    const forged = { ...payload, accountId: 'pm-1', pmAccountId: 'pm-1', actorAccountId: 'pm-1' };
    const result = await resolve({ context: { accountId: 'intruder' }, payload: forged });

    expect(result.error.code).toBe('FORBIDDEN');
    WRITES.forEach((method) => expect(repo[method]).not.toHaveBeenCalled());
    expect(mockPush).not.toHaveBeenCalled();

    expect(repo.appendAudit).toHaveBeenCalledTimes(1);
    expect(repo.appendAudit.mock.calls[0][0]).toMatchObject({
      action: auditAction,
      actorAccountId: 'intruder',
      roundId: 'r1',
    });
  });

  test('a missing caller gets FORBIDDEN and touches nothing', async () => {
    const result = await resolve({ context: {}, payload: { ...payload, accountId: 'pm-1' } });

    expect(result.error.code).toBe('FORBIDDEN');
    expect(repo.getRound).not.toHaveBeenCalled();
    WRITES.forEach((method) => expect(repo[method]).not.toHaveBeenCalled());
    expect(repo.appendAudit).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
