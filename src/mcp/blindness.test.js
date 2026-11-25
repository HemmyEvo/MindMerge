/**
 * Blindness tests for the MCP round tools (mcp-tools spec, task 4.5, R-MCP-2.6).
 *
 * Rule under test: no tool may return another player's answer text before the
 * round is REVEALED. The round tools are wired to the REAL round service
 * (`createRoundService`) over an in-memory fake repository, so the real
 * invitation checks and the real `redactRoundForViewer` run. Only storage,
 * queue and audit are fakes.
 *
 * Seed data: the PM, a DEV, a QA and the agent's own human DEV row all answer
 * with unique SECRET markers. The agent's own AI row uses a different marker
 * (AI_OWN), which is the only text a tool may ever return.
 *
 * Note on `get_agreed_examples`: it never loads answers at all. It is still
 * wired to a repository that holds secret answers, so a future change that
 * starts reading them would be caught here.
 */
import fs from 'fs';
import path from 'path';
import { createRoundService } from '../services/roundService';
import { createGetOpenQuestionsTool } from './getOpenQuestions';
import { createSubmitAnswerTool } from './submitAnswer';
import { createGetAgreedExamplesTool } from './getAgreedExamples';
import { createReportTestsTool } from './reportTests';
import { createGetTestCheckTool } from './getTestCheck';
import { createTestCheckService } from '../services/testCheckService';

const AGENT = 'agent-1';
const ROUND_ID = 'r1';
const ISSUE = 'KAN-1';
const NOW = '2024-01-01T12:00:00.000Z';

const SECRET_PM = 'SECRET-PM-7d1e';
const SECRET_DEV = 'SECRET-DEV-52b9';
const SECRET_QA = 'SECRET-QA-c04a';
const SECRET_HUMAN_ROW = 'SECRET-AGENT-HUMAN-ROW-91fe';
const AI_OWN = 'AI-OWN-ANSWER-3377';
const SECRETS = [SECRET_PM, SECRET_DEV, SECRET_QA, SECRET_HUMAN_ROW];

const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING'];

const P_PM = `${ROUND_ID}:pm-1:PM`;
const P_DEV = `${ROUND_ID}:dev-1:DEV`;
const P_QA = `${ROUND_ID}:qa-1:QA`;
const P_AGENT_HUMAN = `${ROUND_ID}:${AGENT}:DEV`; // same account as the agent, human role
const P_AI = `${ROUND_ID}:${AGENT}:AI`;

/** Builds the repo, the real round service and the three tools for one status. */
function setup(status) {
  const rounds = new Map([[ROUND_ID, { id: ROUND_ID, issueKey: ISSUE, mode: 'LIVE', status, pmAccountId: 'pm-1' }]]);
  const state = {
    players: [
      { id: P_PM, accountId: 'pm-1', role: 'PM', done: true },
      { id: P_DEV, accountId: 'dev-1', role: 'DEV', done: true },
      { id: P_QA, accountId: 'qa-1', role: 'QA', done: true },
      { id: P_AGENT_HUMAN, accountId: AGENT, role: 'DEV', done: true },
      { id: P_AI, accountId: AGENT, role: 'AI', done: false },
    ],
    questions: [
      { id: 'q1', position: 1, text: 'What if the wallet is empty?', why_asked: 'AC gap', source_refs: ['AC-1'] },
      { id: 'q2', position: 2, text: 'What if the card is expired?', why_asked: 'Edge case', source_refs: [] },
    ],
    answers: new Map(),
  };

  // Everyone except the AI row has answered both questions, with secrets.
  const seed = (playerId, text) => {
    for (const questionId of ['q1', 'q2']) {
      const id = `${ROUND_ID}:${questionId}:${playerId}`;
      state.answers.set(id, { id, roundId: ROUND_ID, questionId, playerId, text: `${text} (${questionId})`, submittedAt: NOW });
    }
  };
  seed(P_PM, SECRET_PM);
  seed(P_DEV, SECRET_DEV);
  seed(P_QA, SECRET_QA);
  seed(P_AGENT_HUMAN, SECRET_HUMAN_ROW);
  // The agent's own AI row has answered q1 only, so a q1 overwrite keeps the round OPEN.
  const aiId = `${ROUND_ID}:q1:${P_AI}`;
  state.answers.set(aiId, { id: aiId, roundId: ROUND_ID, questionId: 'q1', playerId: P_AI, text: AI_OWN, submittedAt: NOW });

  const repo = {
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
    saveRound: async (r) => rounds.set(r.id, { ...r }),
    getActiveRoundId: async (mode, key) => (mode === 'LIVE' && key === ISSUE ? ROUND_ID : null),
    setActiveRoundId: async () => {},
    // Same contract as the real repository: LIVE and not DONE.
    findActiveLiveRound: async (key) => {
      const round = rounds.get(ROUND_ID);
      return key === ISSUE && round.status !== 'DONE' ? { ...round } : null;
    },
    getPlayers: async () => state.players.map((p) => ({ ...p })),
    savePlayers: async (_id, list) => {
      state.players = list.map((p) => ({ ...p }));
    },
    getQuestions: async () => state.questions,
    getAnswers: async () => [...state.answers.values()].map((a) => ({ ...a })),
    saveAnswer: async (a) => state.answers.set(a.id, { ...a }),
    listComparisons: async () => [],
    listExamples: async () => [],
    listDecisions: async () => [],
    checks: new Map(),
    checkTests: new Map(),
    latestCheck: new Map(),
    checkHistory: new Map(),
    waitingChecks: new Map(),
    saveTestCheck: async (c) => repo.checks.set(c.id, { ...c }),
    getTestCheck: async (id) => repo.checks.get(id) || null,
    saveReportedTests: async (id, ts) => repo.checkTests.set(id, ts),
    getReportedTests: async (id) => repo.checkTests.get(id) || [],
    setLatestTestCheckId: async (k, id) => repo.latestCheck.set(k, id),
    getLatestTestCheckId: async (k) => repo.latestCheck.get(k) || null,
    addTestCheckHistory: async () => {},
    listTestCheckHistory: async () => [],
    getWaitingTestChecks: async (k) => repo.waitingChecks.get(k) || [],
    setWaitingTestChecks: async (k, ids) => repo.waitingChecks.set(k, ids),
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

  const readExamples = jest.fn(async () => ({
    found: true,
    roundId: ROUND_ID,
    approvedBy: 'pm-1',
    approvedAt: NOW,
    schemaVersion: 1,
    examples: [{ id: 'ex1', given: 'A wallet with no funds', when: 'The user pays', then: 'Payment is declined' }],
  }));

  const getRepo = () => repo;
  const testCheckService = createTestCheckService({
    repo,
    readExamples,
    enqueue: jest.fn(async () => 'tc-job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'tc-1',
  });
  return {
    getOpenQuestions: createGetOpenQuestionsTool({ getRepo, roundService }),
    submitAnswer: createSubmitAnswerTool({ getRepo, roundService }),
    getAgreedExamples: createGetAgreedExamplesTool({ getRepo, readExamples }),
    reportTests: createReportTestsTool({ service: testCheckService }),
    getTestCheck: createGetTestCheckTool({ service: testCheckService }),
  };
}

/** Runs a tool; returns its result, or the error as a plain object (what the guard would map). */
async function run(tool, input) {
  try {
    return await tool({ accountId: AGENT, input, auditInfo: {} });
  } catch (error) {
    return { error: { code: error.code, message: error.message } };
  }
}

function expectNoSecrets(output) {
  const text = JSON.stringify(output);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

describe("MCP round tools never return another player's answer (R-MCP-2.6)", () => {
  describe.each(STATUSES)('round status %s', (status) => {
    test('get_open_questions returns no other player answer, and no human-row answer of the agent', async () => {
      const tools = setup(status);
      const out = await run(tools.getOpenQuestions, { issueKey: ISSUE });
      expect(out.error).toBeUndefined();
      expectNoSecrets(out);

      if (status === 'OPEN') {
        // Only the AI row's own answer comes back.
        expect(out.myAnswers.map((a) => a.text)).toEqual([AI_OWN]);
        expect(out.questions).toHaveLength(2);
      } else {
        expect(out.myAnswers).toEqual([]);
        expect(JSON.stringify(out)).not.toContain(AI_OWN);
      }
    });

    test('submit_answer returns no answer text at all', async () => {
      const tools = setup(status);
      const out = await run(tools.submitAnswer, { issueKey: ISSUE, questionId: 'q1', answer: 'my new reading' });
      expectNoSecrets(out);
      expect(JSON.stringify(out)).not.toContain(AI_OWN);

      if (status === 'OPEN') {
        expect(Object.keys(out).sort()).toEqual(['done', 'saved', 'status']);
      } else {
        // Not OPEN: rejected, and the error text does not carry round content.
        expect(out.error.code).toBe('INVALID_STATE');
      }
    });

    test('get_agreed_examples returns no answers', async () => {
      const tools = setup(status);
      const out = await run(tools.getAgreedExamples, { issueKey: ISSUE });
      expectNoSecrets(out);
      expect(JSON.stringify(out)).not.toContain(AI_OWN);
      expect(out.roundStatus).toBe(status);
      expect(Object.keys(out)).not.toContain('answers');
    });

    test('report_tests and get_test_check never leak player answers', async () => {
      const tools = setup(status);
      const reported = await run(tools.reportTests, {
        issueKey: ISSUE,
        tests: JSON.stringify([{ name: 'declines empty', description: 'Declines empty wallet', expected: 'Error' }]),
        example_version: 1,
      });
      expectNoSecrets(reported);
      expect(JSON.stringify(reported)).not.toContain(AI_OWN);
      const check = await run(tools.getTestCheck, { issueKey: ISSUE });
      expectNoSecrets(check);
      expect(JSON.stringify(check)).not.toContain(AI_OWN);
      expect(check.tests).toBeUndefined();
    });
  });

  test('the answer that completes the round closes it and still returns flags only', async () => {
    const tools = setup('OPEN');
    const out = await run(tools.submitAnswer, { issueKey: ISSUE, questionId: 'q2', answer: 'last one' });
    expect(out).toEqual({ saved: true, done: true, status: 'CLOSED' });
  });
});

describe('src/mcp tool files only return whitelisted fields (static check)', () => {
  // Tool files = every non-test file that defines a round tool factory.
  const dir = __dirname;
  const toolFiles = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .filter((f) => /export function create\w+Tool\(/.test(fs.readFileSync(path.join(dir, f), 'utf8')));

  // The test check tools (test-and-bug-check task 2.4) hold no answers, but they
  // are held to the same static rules so nothing raw can slip out later.
  test('the round and test check tool files are found', () => {
    expect([...toolFiles].sort()).toEqual([
      'getAgreedExamples.js',
      'getOpenQuestions.js',
      'getTestCheck.js',
      'reportTests.js',
      'submitAnswer.js',
    ]);
  });

  test.each(toolFiles)('%s never spreads or returns raw round state, answers or players', (file) => {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    // Spreading a stored/service object would copy fields nobody whitelisted.
    expect(source).not.toMatch(/\.\.\.\s*(state|answers|players|round|result|property|input|comparisons?)\b/);
    // Returning those objects whole is just as bad.
    expect(source).not.toMatch(/return\s+(state|answers|players|round|property|comparisons?)\s*;/);
    // No access to comparisons or the server-only label map, and no dev/resolver code.
    expect(source).not.toMatch(/labelMap|listComparisons|getComparison/);
    expect(source).not.toMatch(/from\s+['"][^'"]*(\/dev\/|\/resolvers\/)/);
  });

  test('answer-bearing return values are copied field by field', () => {
    const open = fs.readFileSync(path.join(dir, 'getOpenQuestions.js'), 'utf8');
    expect(open).toMatch(/const base = \{ issueKey, roundId: state\.round\.id/);
    expect(open).toMatch(/\.map\(\(a\) => \(\{ questionId: a\.questionId, text: a\.text, submittedAt: a\.submittedAt \}\)\)/);
    const submit = fs.readFileSync(path.join(dir, 'submitAnswer.js'), 'utf8');
    expect(submit).toMatch(/return \{ saved: result\.saved === true, done: result\.done === true, status: result\.status \};/);
  });
});
