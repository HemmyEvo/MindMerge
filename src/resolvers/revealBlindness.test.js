/**
 * Resolver-level blindness and override checks (comparison-engine task 4.5,
 * R-CE-2.1, R-CE-3.5).
 *
 * Unlike the service tests, these call the REAL exported resolvers from
 * ./index (through `guarded`) with a stateful in-memory repository, and look
 * at the serialized response, which is exactly what a browser would receive.
 *
 * Every client-facing resolver that returns round-derived data is covered:
 * getRoundState, startRound (reuse path), getRiskPreview, approveQuestions,
 * regenerateQuestions, overrideVerdict and the dev-tools resolvers. The MCP
 * round tools live in src/mcp/*.js and have their own blindness tests in
 * src/mcp/blindness.test.js. The static check below only keeps the Rovo
 * handler file (symmetry-mcp-tools.js) a thin list of re-exports.
 */
import fs from 'fs';
import path from 'path';
import { setRepository } from '../storage/repository';
import {
  getRoundState,
  startRound,
  getRiskPreview,
  approveQuestions,
  regenerateQuestions,
  overrideVerdict,
  devAddSimulatedPlayers,
  devSimulateAnswers,
  devAnswerAs,
} from './index';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));
// No Jira calls: the context is a fixed fake with a distinctive story text.
jest.mock('../services/contextService', () => ({
  getContext: jest.fn(async () => ({ issueKey: 'KAN-1', summary: 'STORY-TEXT-SHOULD-NOT-LEAK', warnings: ['w1'] })),
}));
jest.mock('../services/riskService', () => ({
  computeRisk: jest.fn(() => ({ level: 'LOW', flags: [] })),
}));

const FAR_FUTURE = '2999-01-01T00:00:00.000Z';
const ALL_STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
const PRE_REVEAL = ['DRAFT', 'OPEN', 'CLOSED'];
const REVEALED_OR_LATER = ['REVEALED', 'RESOLVING', 'DONE'];

// Distinctive strings so a leak is obvious in the serialized response.
const SECRET = { pm: 'PM-SECRET-TEXT', dev: 'DEV-SECRET-TEXT', sim: 'SIM-SECRET-TEXT' };
const REASON = 'REASON-SHOULD-STAY-HIDDEN';

const QUESTION_TEXTS = [
  'What should happen when the customer submits an empty order form?',
  'What should happen when the payment provider times out mid-checkout?',
  'What should happen when the same coupon is applied twice in a row?',
];

/**
 * Stateful in-memory repository holding one round with three players and
 * stored answers AND a stored comparison, even in pre-reveal statuses. That
 * "worst case" data is what makes a leak visible.
 */
function makeRepo({ status, mode = 'LIVE' }) {
  let currentRound = {
    id: 'r1',
    issueKey: 'KAN-1',
    mode,
    status,
    pmAccountId: 'acct-pm',
    timerEndsAt: FAR_FUTURE,
    risk: { level: 'LOW', flags: [] },
    generation: { state: 'READY' },
    current_generation: 1,
    regeneration_count: 0,
  };
  let players = [
    { id: 'p-pm', accountId: 'acct-pm', role: 'PM', done: true, simulated: false },
    { id: 'p-dev', accountId: 'acct-dev', role: 'DEV', done: true, simulated: false },
    // A seat that has not answered: stops OPEN from auto-closing in getRoundState.
    { id: 'p-qa', accountId: 'acct-qa', role: 'QA', done: false, simulated: false },
  ];
  const questions = QUESTION_TEXTS.map((text, i) => ({ id: `q${i + 1}`, position: i + 1, text, why_asked: 'why' }));
  let answers = [];
  for (const q of questions) {
    answers.push({ id: `p-pm:${q.id}`, roundId: 'r1', questionId: q.id, playerId: 'p-pm', text: `${SECRET.pm}-${q.id}`, submittedAt: 't' });
    answers.push({ id: `p-dev:${q.id}`, roundId: 'r1', questionId: q.id, playerId: 'p-dev', text: `${SECRET.dev}-${q.id}`, submittedAt: 't' });
  }
  const comparisons = new Map([
    [
      'q1',
      {
        id: 'r1:q1', roundId: 'r1', questionId: 'q1', aiVerdict: 'DIFFERENT', verdict: 'DIFFERENT', reason: REASON,
        groups: [{ outcome: 'Reject', labels: ['A'] }, { outcome: 'Accept', labels: ['B'] }],
        labelMap: { A: 'p-pm', B: 'p-dev' }, overriddenBy: null, templateVersion: 'v1', fallback: false,
      },
    ],
  ]);

  return {
    getRound: jest.fn(async (id) => (id === 'r1' ? { ...currentRound } : null)),
    saveRound: jest.fn(async (r) => { currentRound = { ...r }; return r; }),
    getActiveRoundId: jest.fn(async (_mode, issueKey) => (issueKey === 'KAN-1' ? 'r1' : null)),
    setActiveRoundId: jest.fn(async () => {}),
    getPlayers: jest.fn(async () => players.map((p) => ({ ...p }))),
    savePlayers: jest.fn(async (_id, list) => { players = list; }),
    getQuestions: jest.fn(async () => questions.map((q) => ({ ...q }))),
    saveQuestions: jest.fn(async () => {}),
    getAnswers: jest.fn(async () => answers.map((a) => ({ ...a }))),
    saveAnswer: jest.fn(async (a) => { answers = answers.filter((x) => x.id !== a.id).concat(a); return a; }),
    listComparisons: jest.fn(async () => [...comparisons.values()].map((c) => ({ ...c }))),
    listExamples: jest.fn(async () => []),
    listDecisions: jest.fn(async () => []),
    getComparison: jest.fn(async (_r, q) => (comparisons.has(q) ? { ...comparisons.get(q) } : null)),
    saveComparison: jest.fn(async (c) => { comparisons.set(c.questionId, { ...c }); return c; }),
    appendAudit: jest.fn(async (e) => e),
  };
}

const ctx = (accountId, extra = {}) => ({
  accountId,
  cloudId: 'cloud-1',
  extension: { issue: { key: 'KAN-1' } },
  ...extra,
});

/** Values and keys that must never appear before the reveal. */
function expectNoRoundSecrets(response, { allowOwn = [] } = {}) {
  const json = JSON.stringify(response);
  for (const [who, token] of Object.entries(SECRET)) {
    if (!allowOwn.includes(who)) expect(json).not.toContain(token);
  }
  expect(json).not.toContain(REASON);
  expect(json).not.toContain('labelMap');
  expect(json).not.toContain('"comparisons"');
  expect(json).not.toContain('"reveal"');
  expect(json).not.toContain('STORY-TEXT-SHOULD-NOT-LEAK');
}

beforeEach(() => jest.clearAllMocks());

describe('getRoundState resolver (real resolver, in-memory repository)', () => {
  describe.each(['LIVE', 'JUDGE'])('%s rounds', (mode) => {
    describe.each([
      ['acct-pm', 'dev', 'pm'],
      ['acct-dev', 'pm', 'dev'],
    ])('viewer %s', (viewer, foreign, own) => {
      test.each(PRE_REVEAL)('%s: no comparisons, reveal, labelMap or foreign answers', async (status) => {
        const repo = makeRepo({ status, mode });
        setRepository(repo);
        const res = await getRoundState({ context: ctx(viewer), payload: { roundId: 'r1', mode } });

        expect(res.error).toBeUndefined();
        expect(res).not.toHaveProperty('comparisons');
        expect(res).not.toHaveProperty('reveal');
        expect(res.answersRevealed).toBe(false);
        // The viewer's own answers are fine; the other player's never are.
        expectNoRoundSecrets(res, { allowOwn: [own] });
        expect(JSON.stringify(res)).not.toContain(SECRET[foreign]);
        // Comparisons are not even read from storage.
        expect(repo.listComparisons).not.toHaveBeenCalled();
      });
    });

    test.each(REVEALED_OR_LATER)('%s: comparisons and reveal present, labelMap never', async (status) => {
      setRepository(makeRepo({ status, mode }));
      const res = await getRoundState({ context: ctx('acct-dev'), payload: { roundId: 'r1', mode } });
      expect(res.comparisons).toHaveLength(1);
      expect(res.reveal).toBeDefined();
      expect(JSON.stringify(res)).not.toContain('labelMap');
    });

    test.each(ALL_STATUSES)('%s: a non-invited user is FORBIDDEN and learns nothing', async (status) => {
      const repo = makeRepo({ status, mode });
      setRepository(repo);
      const res = await getRoundState({ context: ctx('outsider'), payload: { roundId: 'r1', mode } });
      expect(res).toEqual({ error: { code: 'FORBIDDEN', message: 'You are not part of this round.' } });
      expect(repo.listComparisons).not.toHaveBeenCalled();
    });
  });

  test('a forged payload viewer or status cannot unlock reveal data', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({
      context: ctx('acct-dev'),
      payload: { roundId: 'r1', accountId: 'acct-pm', status: 'REVEALED', viewer: 'acct-pm' },
    });
    expectNoRoundSecrets(res, { allowOwn: ['dev'] });
    expect(JSON.stringify(res)).not.toContain(SECRET.pm);
  });

  test('lookup by issue key (no round id) is just as blind', async () => {
    setRepository(makeRepo({ status: 'CLOSED' }));
    const res = await getRoundState({ context: ctx('acct-dev'), payload: {} });
    expect(res.round.id).toBe('r1');
    expectNoRoundSecrets(res, { allowOwn: ['dev'] });
  });
});

describe('other resolvers that return round-derived data', () => {
  describe.each(PRE_REVEAL)('round is %s', (status) => {
    test('startRound (reuse path) returns ids and risk only, even to a stranger', async () => {
      setRepository(makeRepo({ status }));
      for (const who of ['acct-pm', 'acct-dev', 'outsider']) {
        const res = await startRound({ context: ctx(who), payload: {} });
        expect(res.error).toBeUndefined();
        expect(res.reused).toBe(true);
        expectNoRoundSecrets(res);
        expect(Object.keys(res).sort()).toEqual(['generation', 'reused', 'risk', 'roundId', 'status']);
      }
    });

    test('getRiskPreview returns only risk and warnings', async () => {
      setRepository(makeRepo({ status }));
      const res = await getRiskPreview({ context: ctx('acct-dev'), payload: {} });
      expect(Object.keys(res).sort()).toEqual(['risk', 'warnings']);
      expectNoRoundSecrets(res);
    });

    test('overrideVerdict gives the same INVALID_STATE error whether or not a comparison exists', async () => {
      setRepository(makeRepo({ status }));
      const call = (questionId) =>
        overrideVerdict({ context: ctx('acct-dev'), payload: { roundId: 'r1', questionId, verdict: 'AGREED' } });
      const withComparison = await call('q1');
      const withoutComparison = await call('q2');
      const unknownQuestion = await call('does-not-exist');
      expect(withComparison.error.code).toBe('INVALID_STATE');
      // Status is checked before the comparison lookup, so nothing is revealed.
      expect(withoutComparison).toEqual(withComparison);
      expect(unknownQuestion).toEqual(withComparison);
      expectNoRoundSecrets(withComparison);
    });

    test('overrideVerdict changes nothing before the reveal, even for the PM', async () => {
      const repo = makeRepo({ status });
      setRepository(repo);
      const res = await overrideVerdict({
        context: ctx('acct-pm'),
        payload: { roundId: 'r1', questionId: 'q1', verdict: 'AGREED' },
      });
      expect(res.error.code).toBe('INVALID_STATE');
      expect(repo.saveComparison).not.toHaveBeenCalled();
    });
  });

  test('overrideVerdict: a stranger gets FORBIDDEN in every status and nothing is written', async () => {
    for (const status of ALL_STATUSES) {
      const repo = makeRepo({ status });
      setRepository(repo);
      const res = await overrideVerdict({
        context: ctx('outsider'),
        payload: { roundId: 'r1', questionId: 'q1', verdict: 'AGREED', accountId: 'acct-pm' },
      });
      expect(res).toEqual({ error: { code: 'FORBIDDEN', message: 'You are not a player in this round.' } });
      expect(repo.saveComparison).not.toHaveBeenCalled();
    }
  });

  test('overrideVerdict after reveal returns the client-safe view without labelMap', async () => {
    setRepository(makeRepo({ status: 'REVEALED' }));
    const res = await overrideVerdict({
      context: ctx('acct-dev'),
      payload: { roundId: 'r1', questionId: 'q1', verdict: 'AGREED' },
    });
    expect(res.error).toBeUndefined();
    expect(JSON.stringify(res)).not.toContain('labelMap');
    expect(JSON.stringify(res)).not.toContain('"labels"');
  });

  test('regenerateQuestions (DRAFT) returns only generation info', async () => {
    setRepository(makeRepo({ status: 'DRAFT' }));
    const res = await regenerateQuestions({ context: ctx('acct-pm'), payload: { roundId: 'r1' } });
    expect(res.error).toBeUndefined();
    expect(Object.keys(res).sort()).toEqual(['generation', 'regenerationsLeft', 'roundId', 'state']);
    expectNoRoundSecrets(res);
  });

  test('approveQuestions (DRAFT) returns only status and timer info', async () => {
    setRepository(makeRepo({ status: 'DRAFT' }));
    const res = await approveQuestions({ context: ctx('acct-pm'), payload: { roundId: 'r1', timeLimitMinutes: 60 } });
    expect(res.error).toBeUndefined();
    expect(Object.keys(res).sort()).toEqual(['questionCount', 'roundId', 'status', 'timeLimitMinutes', 'timerEndsAt']);
    expectNoRoundSecrets(res);
  });

  test.each(['OPEN', 'CLOSED', 'REVEALED'])('approve/regenerate on a %s round are rejected without leaking', async (status) => {
    setRepository(makeRepo({ status }));
    for (const fn of [approveQuestions, regenerateQuestions]) {
      const res = await fn({ context: ctx('acct-pm'), payload: { roundId: 'r1' } });
      expect(res.error.code).toBe('INVALID_STATE');
      expectNoRoundSecrets(res);
    }
  });
});

describe('dev-tools resolvers return counts only', () => {
  const original = process.env.SYMMETRY_DEV_TOOLS;
  beforeEach(() => { process.env.SYMMETRY_DEV_TOOLS = 'true'; });
  afterEach(() => {
    if (original === undefined) delete process.env.SYMMETRY_DEV_TOOLS;
    else process.env.SYMMETRY_DEV_TOOLS = original;
  });
  const devCtx = ctx('acct-pm', { environmentType: 'DEVELOPMENT' });

  test('devAddSimulatedPlayers', async () => {
    const repo = makeRepo({ status: 'DRAFT' });
    // Free a seat so the 5-player cap is not the reason for a failure.
    setRepository(repo);
    const res = await devAddSimulatedPlayers({ context: devCtx, payload: { roles: ['AI'] } });
    expect(res.error).toBeUndefined();
    expect(Object.keys(res).sort()).toEqual(['added', 'roles', 'roundId', 'total']);
    expectNoRoundSecrets(res);
  });

  test('devAnswerAs and devSimulateAnswers (OPEN round holding answers and a comparison)', async () => {
    const repo = makeRepo({ status: 'OPEN' });
    setRepository(repo);
    await devAddSimulatedPlayers({ context: devCtx, payload: { roles: ['AI'] } });

    const answered = await devAnswerAs({ context: devCtx, payload: { role: 'AI', questionId: 'q1', text: SECRET.sim } });
    expect(answered.error).toBeUndefined();
    expect(Object.keys(answered).sort()).toEqual(['remainingPlayers', 'written']);
    expectNoRoundSecrets(answered);

    const simulated = await devSimulateAnswers({ context: devCtx, payload: {} });
    expect(simulated.error).toBeUndefined();
    expect(Object.keys(simulated).sort()).toEqual(['remainingPlayers', 'written']);
    expectNoRoundSecrets(simulated);
  });
});

describe('MCP tools file', () => {
  test('stays a thin re-export file: round data and storage access live in src/mcp (see mcp/blindness.test.js)', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');
    expect(source).not.toMatch(/comparison|labelMap|getRepository|roundService/i);
  });
});
