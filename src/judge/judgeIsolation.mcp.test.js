// Task 3.3: MCP and Rovo tools cannot see Judge sandbox rounds. (R-JM-6.4)
// A real Judge round is started through createJudgeService over an in-memory KVS,
// then each tool is pointed at the same repository.
jest.mock(
  '@forge/api',
  () => ({
    __esModule: true,
    default: { asUser: jest.fn(), asApp: jest.fn(), fetch: jest.fn() },
    asUser: jest.fn(),
    asApp: jest.fn(),
    fetch: jest.fn(),
    route: (s, ...v) => s.reduce((acc, part, i) => acc + part + (v[i] ?? ''), ''),
    storage: {},
  }),
  { virtual: true }
);

import { createJudgeService } from '../services/judgeService';
import { createKvsRepository } from '../storage/kvsRepository';
import { createGetOpenQuestionsTool } from '../mcp/getOpenQuestions';
import { createSubmitAnswerTool } from '../mcp/submitAnswer';
import { createGetAgreedExamplesTool } from '../mcp/getAgreedExamples';
import { createGetRoundResultTool } from '../rovo/getRoundResult';
import { createReportTestsTool } from '../mcp/reportTests';
import { createGetTestCheckTool } from '../mcp/getTestCheck';
import { createTestCheckService } from '../services/testCheckService';

const JUDGE_KEY = 'JUDGE-SAMPLE';
const LIVE_KEY = 'SHOP-1';
const ACCOUNT = 'u1';

function fakeKvs() {
  const store = new Map();
  return {
    kvs: { get: async (k) => store.get(k), set: async (k, v) => void store.set(k, v) },
    WhereConditions: {},
  };
}

async function setup() {
  const repo = createKvsRepository(fakeKvs());
  const judge = createJudgeService({ repo, audit: async () => ({}), now: () => '2025-01-01T00:00:00.000Z' });
  const { roundId } = await judge.startJudgeRound({ accountId: ACCOUNT });

  const getRepo = () => repo;
  const getRoundState = jest.fn(async ({ roundId: id }) => {
    const round = await repo.getRound(id);
    return { round, players: [] };
  });
  const roundService = { getRoundState, submitAnswer: jest.fn() };
  const readExamples = jest.fn(async () => ({ found: false }));
  const testCheckService = createTestCheckService({
    repo,
    readExamples,
    enqueue: jest.fn(async () => {}),
    audit: jest.fn(async () => {}),
    now: () => '2025-01-01T00:00:00.000Z',
    newId: () => 'tc-j1',
  });

  return {
    repo,
    roundId,
    roundService,
    getOpenQuestions: createGetOpenQuestionsTool({ getRepo, roundService }),
    submitAnswer: createSubmitAnswerTool({ getRepo, roundService }),
    getAgreedExamples: createGetAgreedExamplesTool({ getRepo, readExamples }),
    getRoundResult: createGetRoundResultTool({ getRepo, roundService }),
    reportTests: createReportTestsTool({ service: testCheckService }),
    getTestCheck: createGetTestCheckTool({ service: testCheckService }),
  };
}

const call = (tool, issueKey, extra = {}) =>
  tool({ accountId: ACCOUNT, input: { issueKey, ...extra }, auditInfo: {} });

describe('Judge round is invisible to MCP and Rovo tools (R-JM-6.4)', () => {
  test('the Judge round really exists in storage', async () => {
    const { repo, roundId } = await setup();
    expect((await repo.getRound(roundId)).mode).toBe('JUDGE');
  });

  test('findActiveLiveRound returns null for the Judge issue key', async () => {
    const { repo } = await setup();
    expect(await repo.findActiveLiveRound(JUDGE_KEY)).toBeNull();
  });

  test('every tool reports no round for the Judge issue key', async () => {
    const t = await setup();

    expect((await call(t.getOpenQuestions, JUDGE_KEY)).status).toBe('NONE');
    await expect(call(t.submitAnswer, JUDGE_KEY, { questionId: 'q1', answer: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await call(t.getAgreedExamples, JUDGE_KEY)).roundStatus).toBe('NONE');
    expect((await call(t.getRoundResult, JUDGE_KEY)).status).toBe('NONE');
    await expect(call(t.getTestCheck, JUDGE_KEY)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // Even if readExamples is somehow populated pointing to the Judge round, report_tests refuses JUDGE mode.
    const judgeExamples = { found: true, roundId: t.roundId, examples: [{ id: 'e1', given: 'g', when: 'w', then: 't' }] };
    const tcWithJudge = createTestCheckService({
      repo: t.repo,
      readExamples: async () => judgeExamples,
      enqueue: jest.fn(),
      audit: jest.fn(),
      now: () => '2025-01-01T00:00:00.000Z',
      newId: () => 'tc-j2',
    });
    const isolatedReportTests = createReportTestsTool({ service: tcWithJudge });
    await expect(
      call(isolatedReportTests, JUDGE_KEY, { tests: JSON.stringify([{ name: 't1', description: 'd1' }]) }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // No tool may have reached the round service for the sandbox round.
    expect(t.roundService.getRoundState).not.toHaveBeenCalled();
    expect(t.roundService.submitAnswer).not.toHaveBeenCalled();
  });

  test('still invisible if the Judge round is (wrongly) indexed under JUDGE or LIVE', async () => {
    const t = await setup();
    await t.repo.setActiveRoundId('JUDGE', JUDGE_KEY, t.roundId);
    await t.repo.setActiveRoundId('LIVE', JUDGE_KEY, t.roundId);

    expect(await t.repo.findActiveLiveRound(JUDGE_KEY)).toBeNull();
    expect((await call(t.getOpenQuestions, JUDGE_KEY)).status).toBe('NONE');
    expect((await call(t.getAgreedExamples, JUDGE_KEY)).roundStatus).toBe('NONE');
    expect((await call(t.getRoundResult, JUDGE_KEY)).status).toBe('NONE');
    await expect(call(t.submitAnswer, JUDGE_KEY, { questionId: 'q1', answer: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  test('a LIVE round for a real key still resolves while a Judge round exists', async () => {
    const t = await setup();
    await t.repo.saveRound({ id: 'live-1', issueKey: LIVE_KEY, mode: 'LIVE', status: 'OPEN', pmAccountId: ACCOUNT });
    await t.repo.setActiveRoundId('LIVE', LIVE_KEY, 'live-1');

    expect((await t.repo.findActiveLiveRound(LIVE_KEY)).id).toBe('live-1');
    expect((await call(t.getRoundResult, LIVE_KEY)).roundId).toBe('live-1');
    expect((await call(t.getAgreedExamples, LIVE_KEY)).roundId).toBe('live-1');

    // The Judge key is still hidden.
    expect(await t.repo.findActiveLiveRound(JUDGE_KEY)).toBeNull();
  });
});
