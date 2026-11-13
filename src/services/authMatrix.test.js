/**
 * Authorisation matrix for the round service (task 4.9; R-RE-4.8, R-RE-4.11).
 *
 * One table-driven test covers every combination of
 *   actor  x action x round status
 * and checks three things per cell:
 *   1) the outcome (allowed, FORBIDDEN or INVALID_STATE),
 *   2) a rejected submitAnswer / closeRound / invitePlayers writes exactly ONE
 *      audit row carrying the caller's account id (an unauthenticated caller
 *      has no account id, so nothing can be audited for it),
 *   3) a rejected call changes nothing: storage is identical and the queue
 *      is never touched.
 *
 * In-memory fakes only: no Forge runtime or network.
 */
import { createRoundService } from './roundService';
import { playerId } from '../storage/keys';

const NOW = '2024-01-01T12:00:00.000Z';

// ---- Actors ---------------------------------------------------------------
// `accountId` is what the Forge invocation context would give the service.
const ACTORS = {
  PM: { accountId: 'pm-1', isPm: true, invited: true },
  DEV: { accountId: 'dev-1', isPm: false, invited: true },
  QA: { accountId: 'qa-1', isPm: false, invited: true },
  AI: { accountId: 'ai-1', isPm: false, invited: true },
  OUTSIDER: { accountId: 'outsider-1', isPm: false, invited: false },
  UNAUTHENTICATED: { accountId: undefined, isPm: false, invited: false },
  // Spoof: a real caller claims the id of a simulated (dev helper) player.
  SIM_SPOOF: { accountId: 'sim:DEV', isPm: false, invited: false },
};

const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'DONE'];
const ACTIONS = ['startRound', 'invitePlayers', 'getRoundState', 'submitAnswer', 'closeRound'];

// ---- Fixture --------------------------------------------------------------
function setup(status) {
  const rounds = new Map([
    ['r1', { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1', timerEndsAt: null }],
  ]);
  const state = {
    // Five players = MAX_PLAYERS. The simulated one deliberately carries the
    // account id 'sim:DEV' so the spoof actor has something to try to hijack.
    players: [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM', done: false },
      // Real deterministic id, so re-inviting dev-1 as DEV is recognised as a duplicate.
      { id: playerId('r1', 'dev-1', 'DEV'), accountId: 'dev-1', role: 'DEV', done: false },
      { id: 'p-qa', accountId: 'qa-1', role: 'QA', done: false },
      { id: 'p-ai', accountId: 'ai-1', role: 'AI', done: false },
      { id: 'p-sim', accountId: 'sim:DEV', role: 'DEV', simulated: true, done: false },
    ],
    questions: [{ id: 'q1' }, { id: 'q2' }],
    // One private PM answer, so we can also prove viewers never see it early.
    answers: new Map([
      ['a-pm', { id: 'a-pm', roundId: 'r1', questionId: 'q1', playerId: 'p-pm', text: 'PM-SECRET', submittedAt: NOW }],
    ]),
    active: new Map([['LIVE:KAN-1', 'r1']]),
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
    listComparisons: async () => [],
    listExamples: async () => [],
    listDecisions: async () => [],
    getActiveRoundId: async (mode, issueKey) => state.active.get(`${mode}:${issueKey}`) || null,
    setActiveRoundId: async (mode, issueKey, id) => state.active.set(`${mode}:${issueKey}`, id),
  };
  const deps = {
    repo,
    enqueue: jest.fn(async () => 'job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'new-round',
    getContext: jest.fn(async () => ({})),
    computeRisk: jest.fn(() => ({ level: 'LOW', flags: [] })),
  };
  // Everything a rejected call must leave untouched.
  const snapshot = () =>
    JSON.stringify({
      rounds: [...rounds.entries()],
      players: state.players,
      answers: [...state.answers.entries()],
      active: [...state.active.entries()],
    });
  return { service: createRoundService(deps), deps, snapshot };
}

// ---- Calls ----------------------------------------------------------------
const CALLS = {
  startRound: (s, accountId) => s.startRound({ issueKey: 'KAN-1', accountId }),
  // Re-inviting an existing member is a valid, no-op invite (keeps the 5-player cap out of the way).
  invitePlayers: (s, accountId) =>
    s.invitePlayers({ roundId: 'r1', accountId, invitees: [{ accountId: 'dev-1', role: 'DEV' }] }),
  getRoundState: (s, accountId) => s.getRoundState({ roundId: 'r1', accountId }),
  submitAnswer: (s, accountId) => s.submitAnswer({ roundId: 'r1', questionId: 'q2', text: 'my answer', accountId }),
  closeRound: (s, accountId) => s.closeRound({ roundId: 'r1', accountId }),
};

// Audit action expected on a rejection (only for the three audited actions).
const REJECT_AUDIT = {
  invitePlayers: 'PLAYER_INVITE_REJECTED',
  submitAnswer: 'ANSWER_REJECTED',
  closeRound: 'ROUND_CLOSE_REJECTED',
};

// ---- Expected outcome per cell -------------------------------------------
// Returns 'ALLOWED', 'FORBIDDEN' or 'INVALID_STATE'.
function expectedOutcome(actor, action, status) {
  const a = ACTORS[actor];
  if (!a.accountId) return 'FORBIDDEN'; // every action needs a signed-in caller

  switch (action) {
    case 'startRound':
      // Any signed-in user may start or reuse; startRound exposes no answers.
      return 'ALLOWED';
    case 'getRoundState':
      return a.invited ? 'ALLOWED' : 'FORBIDDEN';
    case 'invitePlayers':
      if (!a.isPm) return 'FORBIDDEN';
      return status === 'DRAFT' || status === 'OPEN' ? 'ALLOWED' : 'INVALID_STATE';
    case 'submitAnswer':
      // The invitation check comes before the status check.
      if (!a.invited) return 'FORBIDDEN';
      return status === 'OPEN' ? 'ALLOWED' : 'INVALID_STATE';
    case 'closeRound':
      if (!a.isPm) return 'FORBIDDEN';
      // CLOSED is an idempotent success; OPEN closes; the rest are wrong-state.
      return status === 'OPEN' || status === 'CLOSED' ? 'ALLOWED' : 'INVALID_STATE';
    default:
      throw new Error(`unknown action ${action}`);
  }
}

const CELLS = [];
for (const actor of Object.keys(ACTORS)) {
  for (const action of ACTIONS) {
    for (const status of STATUSES) {
      CELLS.push([actor, action, status, expectedOutcome(actor, action, status)]);
    }
  }
}

describe('authorisation matrix', () => {
  test('matrix covers 7 actors x 5 actions x 5 statuses', () => {
    expect(CELLS).toHaveLength(7 * 5 * 5);
  });

  test.each(CELLS)('%s / %s / %s -> %s', async (actor, action, status, outcome) => {
    const { service, deps, snapshot } = setup(status);
    const { accountId } = ACTORS[actor];
    const before = snapshot();

    const promise = CALLS[action](service, accountId);

    if (outcome === 'ALLOWED') {
      const result = await promise;
      expect(result).toBeDefined();
      if (action === 'startRound') {
        // A DONE round no longer blocks a new one; otherwise the live round is reused.
        expect(result).toMatchObject(status === 'DONE' ? { reused: false } : { reused: true, roundId: 'r1', status });
      }
      if (action === 'getRoundState') {
        expect(result.round.status).toBe(status);
        // Blindness holds for every allowed viewer until REVEALED (R-RE-4.6).
        if (status !== 'REVEALED' && status !== 'DONE' && actor !== 'PM') {
          expect(JSON.stringify(result)).not.toContain('PM-SECRET');
        }
      }
      if (action === 'submitAnswer') expect(result).toMatchObject({ saved: true });
      if (action === 'closeRound') expect(result).toEqual({ status: 'CLOSED' });
      if (action === 'invitePlayers') expect(result).toMatchObject({ added: 0, total: 5 });
      return;
    }

    // ---- Rejected call ----
    await expect(promise).rejects.toMatchObject({ code: outcome });

    // Storage and queue untouched.
    expect(snapshot()).toBe(before);
    expect(deps.enqueue).not.toHaveBeenCalled();

    // Audit row with the caller's account id (R-RE-4.8, 4.11).
    if (REJECT_AUDIT[action] && accountId) {
      expect(deps.audit).toHaveBeenCalledTimes(1);
      expect(deps.audit.mock.calls[0][0]).toMatchObject({
        action: REJECT_AUDIT[action],
        actorType: 'HUMAN',
        actorAccountId: accountId,
        roundId: 'r1',
      });
    } else {
      // getRoundState/startRound rejections are not audited, and an
      // unauthenticated caller has no account id to record.
      expect(deps.audit).not.toHaveBeenCalled();
    }
  });
});
