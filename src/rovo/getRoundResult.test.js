/**
 * Tests for the get_round_result Rovo action (mcp-tools spec, task 6.3).
 * Covers R-MCP-7.3, R-MCP-7.4, R-MCP-2.4, R-MCP-2.6, R-MCP-2.7 and R-MCP-7.6.
 *
 * The tool is wired to the REAL round service over an in-memory fake
 * repository, so the real invitation check, `redactRoundForViewer` and
 * `buildRevealView` run. Only storage, queue and audit are fakes.
 */
import fs from 'fs';
import path from 'path';
import { createRoundService } from '../services/roundService';
import { createGetRoundResultTool, getRoundResultSchema, NO_ROUND_STATUS } from './getRoundResult';
import { withToolGuard } from '../mcp/withToolGuard';

const ROUND_ID = 'r1';
const ISSUE = 'KAN-1';
const NOW = '2024-01-01T12:00:00.000Z';
const PM = 'pm-1';
const DEV = 'dev-1';
const OUTSIDER = 'outsider-1';

const SECRET_PM = 'SECRET-PM-7d1e';
const SECRET_DEV = 'SECRET-DEV-52b9';
const SECRET_QA = 'SECRET-QA-c04a';
const SECRETS = [SECRET_PM, SECRET_DEV, SECRET_QA];

const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
const NOT_REVEALED = ['DRAFT', 'OPEN', 'CLOSED'];
const REVEALED = ['REVEALED', 'RESOLVING', 'DONE'];

const P_PM = `${ROUND_ID}:${PM}:PM`;
const P_DEV = `${ROUND_ID}:${DEV}:DEV`;
const P_QA = `${ROUND_ID}:qa-1:QA`;

/** Builds the fake repo, the real round service and the tool for one round status. */
function setup(status, { activeId = ROUND_ID } = {}) {
  const round = { id: ROUND_ID, issueKey: ISSUE, mode: 'LIVE', status, pmAccountId: PM };
  const players = [
    // QA has not answered q2, so an OPEN round stays OPEN (no auto close).
    { id: P_PM, accountId: PM, role: 'PM', done: true },
    { id: P_DEV, accountId: DEV, role: 'DEV', done: true },
    { id: P_QA, accountId: 'qa-1', role: 'QA', done: false },
  ];
  const questions = [
    { id: 'q1', position: 1, text: 'What if the wallet is empty?', why_asked: 'AC gap', source_refs: [] },
    { id: 'q2', position: 2, text: 'What if the card is expired?', why_asked: 'Edge', source_refs: [] },
  ];
  const answers = [];
  const add = (playerId, text, questionId) =>
    answers.push({
      id: `${ROUND_ID}:${questionId}:${playerId}`,
      roundId: ROUND_ID,
      questionId,
      playerId,
      text: `${text} (${questionId})`,
      submittedAt: NOW,
    });
  for (const q of ['q1', 'q2']) {
    add(P_PM, SECRET_PM, q);
    add(P_DEV, SECRET_DEV, q);
  }
  add(P_QA, SECRET_QA, 'q1');

  const comparison = (questionId, verdict) => ({
    id: `c-${questionId}`,
    roundId: ROUND_ID,
    questionId,
    aiVerdict: verdict,
    verdict,
    reason: `Reason for ${questionId}`,
    groups: [{ outcome: 'Declined', labels: ['A', 'B'] }],
    labelMap: { A: P_PM, B: P_DEV },
    fallback: false,
  });
  const comparisons = [comparison('q1', 'AGREED'), comparison('q2', 'DIFFERENT')];
  const examples = [
    {
      id: 'ex1',
      roundId: ROUND_ID,
      questionId: 'q1',
      position: 1,
      given: 'No funds',
      when: 'User pays',
      then: 'Declined',
      origin: 'AI',
      sandbox: 'HIDDEN-EXTRA',
    },
  ];

  const repo = {
    getRound: jest.fn(async (id) => (id === ROUND_ID ? { ...round } : null)),
    saveRound: jest.fn(async () => {}),
    getActiveRoundId: jest.fn(async (mode, key) => (mode === 'LIVE' && key === ISSUE ? activeId : null)),
    getPlayers: async () => players.map((p) => ({ ...p })),
    savePlayers: async () => {},
    getQuestions: async () => questions,
    getAnswers: async () => answers.map((a) => ({ ...a })),
    listComparisons: async () => comparisons,
    listExamples: async () => examples,
    listDecisions: async () => [],
  };
  const roundService = createRoundService({
    repo,
    getContext: jest.fn(),
    computeRisk: jest.fn(),
    enqueue: jest.fn(async () => 'job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'x',
  });
  const tool = createGetRoundResultTool({ getRepo: () => repo, roundService });
  return { tool, repo, roundService };
}

async function run(tool, accountId = PM) {
  const auditInfo = {};
  const result = await tool({ accountId, input: { issueKey: ISSUE }, auditInfo });
  return { result, auditInfo };
}

function guardDeps() {
  return {
    jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
    writeAudit: jest.fn().mockResolvedValue({}),
  };
}

describe('get_round_result before reveal (R-MCP-7.4)', () => {
  test.each(NOT_REVEALED)('status %s returns only status and player counts', async (status) => {
    const { result } = await run(setup(status).tool);
    expect(result).toEqual({ issueKey: ISSUE, roundId: ROUND_ID, status, playersDone: 2, playersTotal: 3 });
  });
});

describe('get_round_result after reveal (R-MCP-7.3)', () => {
  test.each(REVEALED)('status %s returns verdicts, reasons and examples field by field', async (status) => {
    const { result } = await run(setup(status).tool);
    expect(result.status).toBe(status);
    expect(Object.keys(result).sort()).toEqual(['examples', 'issueKey', 'questions', 'roundId', 'status']);
    // The reveal view sorts DIFFERENT before AGREED.
    expect(result.questions).toEqual([
      { questionId: 'q2', position: 2, text: 'What if the card is expired?', verdict: 'DIFFERENT', reason: 'Reason for q2' },
      { questionId: 'q1', position: 1, text: 'What if the wallet is empty?', verdict: 'AGREED', reason: 'Reason for q1' },
    ]);
    // Examples only exist in the round state while RESOLVING or DONE.
    const expected = status === 'REVEALED' ? [] : [{ questionId: 'q1', given: 'No funds', when: 'User pays', then: 'Declined' }];
    expect(result.examples).toEqual(expected);
  });

  test('a DONE round is reported, not treated as missing', async () => {
    const { result } = await run(setup('DONE').tool);
    expect(result.status).toBe('DONE');
    expect(result.questions).toHaveLength(2);
  });
});

describe('blindness: no answer text or extras at any status (R-MCP-2.6)', () => {
  test.each(STATUSES)('status %s leaks no SECRET marker, account id, group or hidden field', async (status) => {
    const text = JSON.stringify((await run(setup(status).tool)).result);
    for (const secret of SECRETS) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/HIDDEN-EXTRA|labelMap|groups|accountId|pm-1|dev-1|qa-1/);
  });

  test.each(NOT_REVEALED)('status %s has no verdict, reason, question or example data', async (status) => {
    const text = JSON.stringify((await run(setup(status).tool)).result);
    expect(text).not.toMatch(/verdict|reason|questions|examples|AGREED|DIFFERENT|wallet/);
  });
});

describe('access and mode rules', () => {
  test('an uninvited caller gets FORBIDDEN from the round service (R-MCP-2.4)', async () => {
    await expect(run(setup('REVEALED').tool, OUTSIDER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('an invited non-PM player may read the result', async () => {
    const { result } = await run(setup('REVEALED').tool, DEV);
    expect(result.status).toBe('REVEALED');
  });

  test('no LIVE round index entry returns status NONE', async () => {
    const { result, auditInfo } = await run(setup('OPEN', { activeId: null }).tool);
    expect(result).toEqual({ issueKey: ISSUE, roundId: null, status: NO_ROUND_STATUS });
    expect(auditInfo).toEqual({});
  });

  test('a JUDGE round found under the LIVE index is never reported (R-MCP-2.7)', async () => {
    const { roundService } = setup('REVEALED');
    const judgeRepo = {
      getActiveRoundId: async () => ROUND_ID,
      getRound: async () => ({ id: ROUND_ID, issueKey: ISSUE, mode: 'JUDGE', status: 'REVEALED', pmAccountId: PM }),
    };
    const spy = jest.spyOn(roundService, 'getRoundState');
    const tool = createGetRoundResultTool({ getRepo: () => judgeRepo, roundService });
    const { result } = await run(tool);
    expect(result).toEqual({ issueKey: ISSUE, roundId: null, status: 'NONE' });
    expect(spy).not.toHaveBeenCalled();
  });

  test('looks up the LIVE index, calls getRoundState by round id, and links the audit', async () => {
    const { tool, repo, roundService } = setup('OPEN');
    const spy = jest.spyOn(roundService, 'getRoundState');
    const { auditInfo } = await run(tool);
    expect(repo.getActiveRoundId).toHaveBeenCalledWith('LIVE', ISSUE);
    expect(spy).toHaveBeenCalledWith({ roundId: ROUND_ID, accountId: PM });
    expect(auditInfo).toEqual({ roundId: ROUND_ID, mode: 'LIVE' });
  });
});

describe('through withToolGuard', () => {
  test('uses the context identity, audits as AI, and rejects bad input', async () => {
    const deps = guardDeps();
    const handler = withToolGuard('get_round_result', getRoundResultSchema, setup('OPEN').tool, deps);

    const ok = await handler({ issueKey: 'kan-1', accountId: 'attacker' }, { accountId: PM });
    expect(ok.status).toBe('OPEN');
    expect(deps.writeAudit.mock.calls[0][0]).toMatchObject({
      actorType: 'AI',
      actorAccountId: PM,
      roundId: ROUND_ID,
      mode: 'LIVE',
      detail: { tool: 'get_round_result', outcome: 'OK' },
    });

    expect((await handler({ issueKey: 'nope' }, { accountId: PM })).error.code).toBe('INVALID_INPUT');
    expect((await handler({ issueKey: ISSUE }, {})).error.code).toBe('FORBIDDEN');
  });

  test('an outsider gets a structured FORBIDDEN error', async () => {
    const handler = withToolGuard('get_round_result', getRoundResultSchema, setup('REVEALED').tool, guardDeps());
    const out = await handler({ issueKey: ISSUE }, { accountId: OUTSIDER });
    expect(out).toEqual({ error: { code: 'FORBIDDEN', message: expect.any(String) } });
  });
});

describe('wiring and static checks', () => {
  const agentSource = fs.readFileSync(path.join(__dirname, '..', 'rovo-agent.js'), 'utf8');
  const toolSource = fs.readFileSync(path.join(__dirname, 'getRoundResult.js'), 'utf8');

  test('rovo-agent.js re-exports both handlers and holds no stub code', () => {
    expect(agentSource).toMatch(/export \{ getRoundResultHandler \} from '\.\/rovo\/getRoundResult'/);
    expect(agentSource).toMatch(/export \{ startRoundHandler \} from '\.\/rovo\/startRound'/);
    expect(agentSource).not.toMatch(/createStubHandler|NOT_IMPLEMENTED|export const/);
    expect(agentSource).not.toMatch(/from\s+'\.\/(dev|resolvers)/);
  });

  test('getRoundResult.js is read only, never JUDGE, never spreads raw state or reads answer text', () => {
    expect(toolSource).not.toMatch(/asApp|requestJira|labelMap|listComparisons|JUDGE/);
    expect(toolSource).not.toMatch(/from\s+'\.\.\/(dev|resolvers)/);
    expect(toolSource).not.toMatch(/\.\.\.\s*(state|answers|players|round|found|reveal|input)\b/);
    expect(toolSource).not.toMatch(/return\s+(state|answers|players|round|reveal)\s*;/);
    expect(toolSource).not.toMatch(/state\.answers|\ba\.text\b|\.groups\b/);
  });
});
