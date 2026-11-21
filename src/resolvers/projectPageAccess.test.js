/**
 * Project-page access checks (comparison-engine task 4.10, R-CE-2.9).
 *
 * The full-page reveal view runs on a Jira PROJECT page, so Forge gives the
 * resolver `extension.project` and NO `extension.issue`. The page therefore
 * sends the issue key in the payload. These tests call the REAL resolvers
 * (getRoundState, listMyRounds) with an in-memory repository and prove that
 * nothing in the payload (issue key, round id, account id, status, mode,
 * project key) grants access: only the signed context decides.
 *
 * Complements revealBlindness.test.js (issue-panel context) and
 * services/listMyRounds.test.js (service only).
 */
import { setRepository } from '../storage/repository';
import { getRoundState, listMyRounds } from './index';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));
jest.mock('../services/contextService', () => ({
  getContext: jest.fn(async () => ({ issueKey: 'KAN-1', summary: 'STORY-TEXT-SHOULD-NOT-LEAK', warnings: [] })),
}));
jest.mock('../services/riskService', () => ({
  computeRisk: jest.fn(() => ({ level: 'LOW', flags: [] })),
}));

const FAR_FUTURE = '2999-01-01T00:00:00.000Z';
const ALL_STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
const PRE_REVEAL = ['DRAFT', 'OPEN', 'CLOSED'];

const SECRET = { pm: 'PM-SECRET-TEXT', dev: 'DEV-SECRET-TEXT', other: 'OTHER-SECRET-TEXT' };
const REASON = 'REASON-SHOULD-STAY-HIDDEN';
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You are not part of this round.' } };

/**
 * Two rounds in one in-memory store:
 *  - r1: KAN-1 (project KAN), PM acct-pm, DEV acct-dev, QA acct-qa (not done).
 *  - r2: OTH-5 (project OTH), PM acct-other-pm only. Callers below are NOT in it.
 */
function makeRepo({ status = 'OPEN' } = {}) {
  const rounds = {
    r1: {
      id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'acct-pm', timerEndsAt: FAR_FUTURE,
      risk: { level: 'LOW', flags: [] }, generation: { state: 'READY' }, current_generation: 1, regeneration_count: 0,
      updatedAt: '2024-01-02T00:00:00.000Z',
    },
    r2: {
      id: 'r2', issueKey: 'OTH-5', mode: 'LIVE', status: 'REVEALED', pmAccountId: 'acct-other-pm', timerEndsAt: FAR_FUTURE,
      risk: { level: 'LOW', flags: [] }, generation: { state: 'READY' }, current_generation: 1, regeneration_count: 0,
      updatedAt: '2024-01-03T00:00:00.000Z',
    },
  };
  const players = {
    r1: [
      { id: 'p-pm', accountId: 'acct-pm', role: 'PM', done: true, simulated: false },
      { id: 'p-dev', accountId: 'acct-dev', role: 'DEV', done: true, simulated: false },
      { id: 'p-qa', accountId: 'acct-qa', role: 'QA', done: false, simulated: false },
    ],
    r2: [{ id: 'p-o', accountId: 'acct-other-pm', role: 'PM', done: true, simulated: false }],
  };
  const questions = {
    r1: [{ id: 'q1', position: 1, text: 'What happens when the form is empty?', why_asked: 'why' }],
    r2: [{ id: 'oq1', position: 1, text: 'Other project question?', why_asked: 'why' }],
  };
  const answers = {
    r1: [
      { id: 'p-pm:q1', roundId: 'r1', questionId: 'q1', playerId: 'p-pm', text: `${SECRET.pm}-q1`, submittedAt: 't' },
      { id: 'p-dev:q1', roundId: 'r1', questionId: 'q1', playerId: 'p-dev', text: `${SECRET.dev}-q1`, submittedAt: 't' },
    ],
    r2: [{ id: 'p-o:oq1', roundId: 'r2', questionId: 'oq1', playerId: 'p-o', text: SECRET.other, submittedAt: 't' }],
  };
  const comparison = (roundId, questionId) => ({
    id: `${roundId}:${questionId}`, roundId, questionId, aiVerdict: 'DIFFERENT', verdict: 'DIFFERENT', reason: REASON,
    groups: [{ outcome: 'Reject', labels: ['A'] }, { outcome: 'Accept', labels: ['B'] }],
    labelMap: { A: 'p-pm', B: 'p-dev' }, overriddenBy: null, templateVersion: 'v1', fallback: false,
  });
  const comparisons = { r1: [comparison('r1', 'q1')], r2: [comparison('r2', 'oq1')] };
  const activeByKey = { 'LIVE:KAN-1': 'r1', 'LIVE:OTH-5': 'r2' };

  return {
    getRound: jest.fn(async (id) => (rounds[id] ? { ...rounds[id] } : null)),
    saveRound: jest.fn(async (r) => { rounds[r.id] = { ...r }; return r; }),
    // Keyed by mode too, so a forged payload mode cannot find a LIVE round.
    getActiveRoundId: jest.fn(async (mode, issueKey) => activeByKey[`${mode}:${issueKey}`] || null),
    setActiveRoundId: jest.fn(async () => {}),
    // Returns EVERY project's entries so the service's own prefix filter is what is tested.
    listActiveRounds: jest.fn(async () => [
      { issueKey: 'KAN-1', roundId: 'r1' },
      { issueKey: 'OTH-5', roundId: 'r2' },
    ]),
    getPlayers: jest.fn(async (id) => (players[id] || []).map((p) => ({ ...p }))),
    savePlayers: jest.fn(async () => {}),
    getQuestions: jest.fn(async (id) => (questions[id] || []).map((q) => ({ ...q }))),
    saveQuestions: jest.fn(async () => {}),
    getAnswers: jest.fn(async (id) => (answers[id] || []).map((a) => ({ ...a }))),
    saveAnswer: jest.fn(async (a) => a),
    listComparisons: jest.fn(async (id) => (comparisons[id] || []).map((c) => ({ ...c }))),
    listExamples: jest.fn(async () => []),
    listDecisions: jest.fn(async () => []),
    getComparison: jest.fn(async () => null),
    saveComparison: jest.fn(async (c) => c),
    appendAudit: jest.fn(async (e) => e),
  };
}

/** A project-page context: extension.project and location, and NO extension.issue. */
const pageCtx = (accountId, projectKey = 'KAN', extra = {}) => ({
  accountId,
  cloudId: 'cloud-1',
  extension: { type: 'jira:projectPage', project: { key: projectKey }, location: 'https://x.atlassian.net/jira/projects/KAN' },
  ...extra,
});

/** Anything that must never appear in a pre-reveal (or listing) response. */
function expectNoRoundSecrets(response, { allowOwn = [] } = {}) {
  const json = JSON.stringify(response);
  for (const [who, token] of Object.entries(SECRET)) {
    if (!allowOwn.includes(who)) expect(json).not.toContain(token);
  }
  expect(json).not.toContain(REASON);
  expect(json).not.toContain('labelMap');
  expect(json).not.toContain('STORY-TEXT-SHOULD-NOT-LEAK');
}

beforeEach(() => jest.clearAllMocks());

describe('getRoundState on a project page (payload issueKey, no context issue)', () => {
  test.each(ALL_STATUSES)('%s: a stranger is FORBIDDEN and nothing is read beyond membership', async (status) => {
    const repo = makeRepo({ status });
    setRepository(repo);
    const res = await getRoundState({ context: pageCtx('outsider'), payload: { issueKey: 'KAN-1' } });
    // DONE is treated as "no active round" by the issue-key lookup, so there is nothing to refuse.
    if (status === 'DONE') {
      expect(res.round).toBeNull();
    } else {
      expect(res).toEqual(FORBIDDEN);
    }
    expectNoRoundSecrets(res);
    expect(repo.listComparisons).not.toHaveBeenCalled();
    expect(repo.getAnswers).not.toHaveBeenCalled();
  });

  describe.each([
    ['acct-pm', 'dev', 'pm'],
    ['acct-dev', 'pm', 'dev'],
  ])('invited viewer %s', (viewer, foreign, own) => {
    test.each(PRE_REVEAL)('%s: no comparisons, reveal, labelMap or foreign answers', async (status) => {
      const repo = makeRepo({ status });
      setRepository(repo);
      const res = await getRoundState({ context: pageCtx(viewer), payload: { issueKey: 'KAN-1' } });
      expect(res.error).toBeUndefined();
      expect(res.round.id).toBe('r1');
      expect(res).not.toHaveProperty('comparisons');
      expect(res).not.toHaveProperty('reveal');
      expect(res.answersRevealed).toBe(false);
      expectNoRoundSecrets(res, { allowOwn: [own] });
      expect(JSON.stringify(res)).not.toContain(SECRET[foreign]);
      expect(repo.listComparisons).not.toHaveBeenCalled();
    });
  });

  test.each(['REVEALED', 'RESOLVING'])('%s: the revealed view never includes labelMap', async (status) => {
    setRepository(makeRepo({ status }));
    const res = await getRoundState({ context: pageCtx('acct-dev'), payload: { issueKey: 'KAN-1' } });
    expect(res.error).toBeUndefined();
    expect(res.comparisons).toHaveLength(1);
    expect(res.reveal).toBeDefined();
    expect(JSON.stringify(res)).not.toContain('labelMap');
  });
});

describe('payload tricks grant nothing', () => {
  test("the issue key of another project's round the caller is not in is FORBIDDEN", async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    // Caller is a member of KAN-1 (project KAN) but asks for OTH-5 from the KAN page.
    const res = await getRoundState({ context: pageCtx('acct-dev', 'KAN'), payload: { issueKey: 'OTH-5' } });
    expect(res).toEqual(FORBIDDEN);
    expectNoRoundSecrets(res);
  });

  test('a round id the caller is not in is FORBIDDEN, even with a matching own issue key', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({ context: pageCtx('acct-dev'), payload: { roundId: 'r2', issueKey: 'KAN-1' } });
    expect(res).toEqual(FORBIDDEN);
    expectNoRoundSecrets(res);
  });

  test('a guessed round id that does not exist is NOT_FOUND with no content', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({ context: pageCtx('outsider'), payload: { roundId: 'nope' } });
    expect(res).toEqual({ error: { code: 'NOT_FOUND', message: 'Round not found.' } });
  });

  test('forged accountId / pmAccountId / status / viewer cannot make a stranger a member', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({
      context: pageCtx('outsider'),
      payload: {
        issueKey: 'KAN-1', accountId: 'acct-pm', pmAccountId: 'outsider', actorAccountId: 'acct-pm',
        userId: 'acct-pm', status: 'REVEALED', viewer: 'acct-pm',
      },
    });
    expect(res).toEqual(FORBIDDEN);
  });

  test('forged identity and status do not unlock reveal data for a real player', async () => {
    const repo = makeRepo({ status: 'OPEN' });
    setRepository(repo);
    const res = await getRoundState({
      context: pageCtx('acct-dev'),
      payload: { issueKey: 'KAN-1', accountId: 'acct-pm', status: 'REVEALED' },
    });
    expect(res.round.status).toBe('OPEN');
    expect(res.isPm).toBe(false);
    expectNoRoundSecrets(res, { allowOwn: ['dev'] });
    expect(JSON.stringify(res)).not.toContain(SECRET.pm);
    expect(repo.listComparisons).not.toHaveBeenCalled();
  });

  test('a forged mode is ignored: the outsider is judged against the LIVE round', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({ context: pageCtx('outsider'), payload: { issueKey: 'KAN-1', mode: 'JUDGE' } });
    expect(res).toEqual(FORBIDDEN);
    expectNoRoundSecrets(res);
  });

  test('a context issue key wins over a payload issue key', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    // Context says OTH-5 (caller is a stranger there); payload tries to point at KAN-1 (caller is a member).
    const res = await getRoundState({
      context: { accountId: 'acct-dev', cloudId: 'cloud-1', extension: { issue: { key: 'OTH-5' }, project: { key: 'OTH' } } },
      payload: { issueKey: 'KAN-1' },
    });
    expect(res).toEqual(FORBIDDEN);
    // And the reverse: context KAN-1 wins over a payload pointing at a round the caller is not in.
    const ok = await getRoundState({
      context: { accountId: 'acct-dev', cloudId: 'cloud-1', extension: { issue: { key: 'KAN-1' } } },
      payload: { issueKey: 'OTH-5' },
    });
    expect(ok.round.id).toBe('r1');
  });

  test('a missing signed accountId is FORBIDDEN', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await getRoundState({
      context: { cloudId: 'c', extension: { project: { key: 'KAN' } } },
      payload: { issueKey: 'KAN-1', accountId: 'acct-pm' },
    });
    expect(res.error.code).toBe('FORBIDDEN');
  });
});

describe('invalid issue keys in the payload are handled without throwing', () => {
  const BAD_KEYS = [
    ['undefined', undefined], ['null', null], ['empty', ''], ['space', ' '], ['number', 123], ['boolean', true],
    ['object', {}], ['array', []], ['array of key', ['KAN-1']], ['lowercase', 'kan-1'],
    ['sql-ish', 'KAN-1; DROP TABLE'], ['path', '../../etc'], ['500 chars', 'A'.repeat(500)], ['html', '<script>x</script>'],
  ];

  test.each(BAD_KEYS)('issueKey (%s) resolves to an error or an empty state, never a leak', async (_label, issueKey) => {
    setRepository(makeRepo({ status: 'REVEALED' }));
    const res = await getRoundState({ context: pageCtx('outsider'), payload: { issueKey } });
    const isError = Boolean(res.error && typeof res.error.code === 'string');
    const isEmpty = res.round === null;
    expect(isError || isEmpty).toBe(true);
    expectNoRoundSecrets(res);
  });

  test('a non-object payload does not throw', async () => {
    setRepository(makeRepo());
    for (const payload of [undefined, null, 'KAN-1', 42, []]) {
      const res = await getRoundState({ context: pageCtx('acct-dev'), payload });
      expect(res.error && res.error.code).toBe('INVALID_INPUT');
    }
  });
});

describe('listMyRounds on a project page', () => {
  const CONTENT_KEYS = ['answers', 'questions', 'comparisons', 'reveal', 'players', 'labelMap'];

  test("lists only the caller's rounds, as summaries", async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await listMyRounds({ context: pageCtx('acct-dev'), payload: {} });
    expect(res).toEqual({ rounds: [{ issueKey: 'KAN-1', status: 'OPEN', mode: 'LIVE', updatedAt: '2024-01-02T00:00:00.000Z' }] });
    const stranger = await listMyRounds({ context: pageCtx('outsider'), payload: {} });
    expect(stranger).toEqual({ rounds: [] });
  });

  test('the signed context project key wins over a payload projectKey', async () => {
    const repo = makeRepo({ status: 'OPEN' });
    setRepository(repo);
    // Caller is only in KAN-1, but asks for project OTH via the payload: the context (KAN) wins.
    const res = await listMyRounds({ context: pageCtx('acct-dev', 'KAN'), payload: { projectKey: 'OTH' } });
    expect(repo.listActiveRounds).toHaveBeenCalledWith('LIVE', 'KAN');
    expect(res.rounds.map((r) => r.issueKey)).toEqual(['KAN-1']);
    // The other project's PM, on the KAN page, is not in any KAN round and cannot pull OTH-5 in by payload.
    const other = await listMyRounds({ context: pageCtx('acct-other-pm', 'KAN'), payload: { projectKey: 'OTH' } });
    expect(other).toEqual({ rounds: [] });
  });

  test("a payload projectKey cannot list another project's rounds the caller is not in", async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    // No project in context (fallback path): membership is still checked per round.
    const res = await listMyRounds({
      context: { accountId: 'acct-dev', cloudId: 'c', extension: {} },
      payload: { projectKey: 'OTH' },
    });
    expect(res).toEqual({ rounds: [] });
  });

  test('forged accountId in the payload is ignored', async () => {
    setRepository(makeRepo({ status: 'OPEN' }));
    const res = await listMyRounds({ context: pageCtx('outsider'), payload: { accountId: 'acct-pm', pmAccountId: 'acct-pm' } });
    expect(res).toEqual({ rounds: [] });
  });

  test.each(ALL_STATUSES)('%s: the response has no round content keys or secrets', async (status) => {
    setRepository(makeRepo({ status }));
    const res = await listMyRounds({ context: pageCtx('acct-pm'), payload: {} });
    const json = JSON.stringify(res);
    for (const key of CONTENT_KEYS) expect(json).not.toContain(`"${key}"`);
    expectNoRoundSecrets(res);
    for (const round of res.rounds) {
      expect(Object.keys(round).sort()).toEqual(['issueKey', 'mode', 'status', 'updatedAt']);
    }
  });

  test('an invalid project key or a missing signed account is an error, not a throw', async () => {
    setRepository(makeRepo());
    for (const projectKey of [undefined, '', 'kan', 'KAN-1', 'K', 'A'.repeat(40), 123, {}, "KAN'; DROP"]) {
      const res = await listMyRounds({ context: { accountId: 'acct-dev', extension: {} }, payload: { projectKey } });
      expect(res.error.code).toBe('INVALID_INPUT');
    }
    const anon = await listMyRounds({ context: { extension: { project: { key: 'KAN' } } }, payload: {} });
    expect(anon.error.code).toBe('FORBIDDEN');
  });
});
