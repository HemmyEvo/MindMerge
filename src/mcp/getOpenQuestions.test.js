/**
 * Unit tests for the get_open_questions tool (mcp-tools spec, task 4.1).
 * Covers R-MCP-3.1 to R-MCP-3.4, R-MCP-2.4, R-MCP-2.6 and R-MCP-2.7.
 *
 * The repository, round service, Jira client and audit writer are fakes, so no
 * Forge runtime is needed.
 */
import fs from 'fs';
import path from 'path';
import { createGetOpenQuestionsTool } from './getOpenQuestions';
import { withToolGuard } from './withToolGuard';
import { issueKeySchema } from './schemas';
import { AppError, ErrorCodes } from '../lib/errors';

const ME_AI = 'p-ai';
const OTHER = 'p-other';

function makeState({ status = 'OPEN', players, answers } = {}) {
  return {
    round: { id: 'r1', status, timerEndsAt: '2030-01-01T00:00:00.000Z' },
    questions: [
      { id: 'q1', position: 1, text: 'What if X?', why_asked: 'Because', source_refs: ['AC-1'], origin: 'AI', edited_by_pm: false },
      { id: 'q2', position: 2, text: 'What if Y?', why_asked: 'Because 2', source_refs: undefined },
    ],
    answers: answers || [
      { id: 'a1', playerId: ME_AI, questionId: 'q1', text: 'my agent answer', submittedAt: 't1' },
      // Must never be returned, even if the service handed it over.
      { id: 'a2', playerId: OTHER, questionId: 'q1', text: 'SECRET other answer', submittedAt: 't2' },
    ],
    players: players || [
      { playerId: ME_AI, role: 'AI', done: false, isYou: true },
      { playerId: OTHER, role: 'DEV', done: true, isYou: false },
    ],
  };
}

function setup({ round = { id: 'r1' }, state = makeState(), stateError } = {}) {
  const repo = { findActiveLiveRound: jest.fn().mockResolvedValue(round) };
  const roundService = {
    getRoundState: stateError ? jest.fn().mockRejectedValue(stateError) : jest.fn().mockResolvedValue(state),
  };
  const tool = createGetOpenQuestionsTool({ getRepo: () => repo, roundService });
  const auditInfo = {};
  const run = () => tool({ accountId: 'acct-1', input: { issueKey: 'SHOP-1' }, auditInfo });
  return { repo, roundService, tool, run, auditInfo };
}

function guardDeps() {
  return {
    jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
    writeAudit: jest.fn().mockResolvedValue({}),
  };
}

describe('get_open_questions', () => {
  test("returns the open questions and the caller's own AI answers (R-MCP-3.1, 3.2)", async () => {
    const { run, roundService, auditInfo } = setup();
    const result = await run();

    expect(roundService.getRoundState).toHaveBeenCalledWith({ roundId: 'r1', accountId: 'acct-1' });
    expect(result).toEqual({
      issueKey: 'SHOP-1',
      roundId: 'r1',
      status: 'OPEN',
      timerEndsAt: '2030-01-01T00:00:00.000Z',
      questions: [
        { id: 'q1', text: 'What if X?', why_asked: 'Because', source_refs: ['AC-1'], options: [] },
        { id: 'q2', text: 'What if Y?', why_asked: 'Because 2', source_refs: [], options: [] },
      ],
      myAnswers: [{ questionId: 'q1', text: 'my agent answer', submittedAt: 't1' }],
    });
    expect(auditInfo).toEqual({ roundId: 'r1', mode: 'LIVE' });
  });

  test("never contains another player's answer text (R-MCP-2.6)", async () => {
    const { run } = setup();
    expect(JSON.stringify(await run())).not.toContain('SECRET');
  });

  test("does not return the caller's human-role answers, only the AI row", async () => {
    const state = makeState({
      players: [
        { playerId: 'p-human', role: 'DEV', done: true, isYou: true },
        { playerId: ME_AI, role: 'AI', done: false, isYou: true },
      ],
      answers: [{ id: 'a9', playerId: 'p-human', questionId: 'q1', text: 'HUMAN reading', submittedAt: 't' }],
    });
    const result = await setup({ state }).run();
    expect(result.myAnswers).toEqual([]);
  });

  test('returns FORBIDDEN when the caller is not invited with role AI (R-MCP-3.3)', async () => {
    const state = makeState({
      players: [
        { playerId: 'p-dev', role: 'DEV', done: false, isYou: true },
        { playerId: ME_AI, role: 'AI', done: false, isYou: false }, // someone else's AI seat
      ],
    });
    await expect(setup({ state }).run()).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
  });

  test('passes through the FORBIDDEN from the panel invitation check (R-MCP-2.4)', async () => {
    const stateError = new AppError(ErrorCodes.FORBIDDEN, 'You are not part of this round.');
    await expect(setup({ stateError }).run()).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
  });

  test.each(['DRAFT', 'CLOSED', 'REVEALED', 'RESOLVING'])(
    'returns no questions and the status when the round is %s (R-MCP-3.4)',
    async (status) => {
      const result = await setup({ state: makeState({ status }) }).run();
      expect(result.status).toBe(status);
      expect(result.questions).toEqual([]);
      expect(result.myAnswers).toEqual([]);
      expect(JSON.stringify(result)).not.toContain('SECRET');
    },
  );

  test('returns an empty list with status NONE when there is no active LIVE round (R-MCP-3.4, 2.7)', async () => {
    const { run, roundService } = setup({ round: null });
    const result = await run();
    expect(result).toMatchObject({ roundId: null, status: 'NONE', questions: [], myAnswers: [] });
    expect(roundService.getRoundState).not.toHaveBeenCalled();
  });
});

describe('get_open_questions through withToolGuard', () => {
  test('a Judge round is invisible: the lookup returns null, so the result is NONE (R-MCP-2.7)', async () => {
    const { repo, tool } = setup({ round: null });
    const deps = guardDeps();
    const handler = withToolGuard('get_open_questions', issueKeySchema, tool, deps);

    const result = await handler({ issueKey: 'shop-1', accountId: 'attacker' }, { accountId: 'acct-1' });

    expect(repo.findActiveLiveRound).toHaveBeenCalledWith('SHOP-1');
    expect(result.status).toBe('NONE');
    expect(deps.writeAudit).toHaveBeenCalledTimes(1);
  });

  test('a non-AI caller gets the structured FORBIDDEN error and an audit entry (R-MCP-2.8)', async () => {
    const state = makeState({ players: [{ playerId: 'p-dev', role: 'DEV', done: false, isYou: true }] });
    const { tool } = setup({ state });
    const deps = guardDeps();
    const handler = withToolGuard('get_open_questions', issueKeySchema, tool, deps);

    const result = await handler({ issueKey: 'SHOP-1' }, { accountId: 'acct-1' });

    expect(result).toEqual({ error: { code: 'FORBIDDEN', message: expect.any(String) } });
    expect(deps.writeAudit.mock.calls[0][0].roundId).toBe('r1');
  });
});

describe('symmetry-mcp-tools.js wiring', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');

  test('exports getOpenQuestionsHandler from the mcp module, not the stub', () => {
    expect(source).toMatch(/export \{ getOpenQuestionsHandler \} from '\.\/mcp\/getOpenQuestions'/);
    expect(source).not.toMatch(/getOpenQuestionsHandler = createStubHandler/);
  });
});
