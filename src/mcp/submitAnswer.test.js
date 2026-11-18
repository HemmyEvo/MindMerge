/**
 * Unit tests for the submit_answer tool (mcp-tools spec, task 4.3).
 * Covers R-MCP-4.1 to R-MCP-4.5, R-MCP-2.2 and R-MCP-2.7.
 *
 * Repository, round service, Jira client and audit writer are fakes, so no
 * Forge runtime is needed.
 */
import fs from 'fs';
import path from 'path';
import { createSubmitAnswerTool, submitAnswerSchema } from './submitAnswer';
import { withToolGuard } from './withToolGuard';
import { MAX_ANSWER_LENGTH } from '../services/roundService';
import { AppError, ErrorCodes } from '../lib/errors';

function setup({ round = { id: 'r1' }, result = { saved: true, done: false, status: 'OPEN' }, serviceError } = {}) {
  const repo = { findActiveLiveRound: jest.fn().mockResolvedValue(round) };
  const roundService = {
    submitAnswer: serviceError ? jest.fn().mockRejectedValue(serviceError) : jest.fn().mockResolvedValue(result),
  };
  const tool = createSubmitAnswerTool({ getRepo: () => repo, roundService });
  const auditInfo = {};
  const input = { issueKey: 'SHOP-1', questionId: 'q1', answer: 'I would reject the order' };
  const run = (override = {}) => tool({ accountId: 'acct-1', input: { ...input, ...override }, auditInfo });
  return { repo, roundService, tool, run, auditInfo };
}

function guardDeps() {
  return {
    jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
    writeAudit: jest.fn().mockResolvedValue({}),
  };
}

describe('submit_answer', () => {
  test("saves through the round service with role 'AI' and the caller's account (R-MCP-4.1)", async () => {
    const { run, roundService, auditInfo } = setup();
    await run();

    expect(roundService.submitAnswer).toHaveBeenCalledWith({
      roundId: 'r1',
      questionId: 'q1',
      text: 'I would reject the order',
      accountId: 'acct-1',
      playerRole: 'AI',
    });
    expect(auditInfo).toEqual({ roundId: 'r1', mode: 'LIVE' });
  });

  test('returns only saved, done and status, even if the service returns more (R-MCP-4.4)', async () => {
    const leaky = { saved: true, done: true, status: 'CLOSED', answers: [{ text: 'SECRET' }], players: ['x'] };
    const result = await setup({ result: leaky }).run();
    expect(result).toEqual({ saved: true, done: true, status: 'CLOSED' });
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });

  test('reports the CLOSED status when the submission completes the round (R-MCP-4.5)', async () => {
    const result = await setup({ result: { saved: true, done: true, status: 'CLOSED' } }).run();
    expect(result.status).toBe('CLOSED');
  });

  test.each([
    ['INVALID_STATE', 'round not OPEN (R-MCP-4.2)'],
    ['FORBIDDEN', 'caller not invited as AI (R-MCP-4.3)'],
    ['INVALID_INPUT', 'service rejects the text'],
  ])('passes through %s from the service: %s', async (code) => {
    const serviceError = new AppError(ErrorCodes[code], 'nope');
    await expect(setup({ serviceError }).run()).rejects.toMatchObject({ code: ErrorCodes[code] });
  });

  test('returns NOT_FOUND when there is no active LIVE round, without calling the service (R-MCP-2.7)', async () => {
    const { run, roundService } = setup({ round: null });
    await expect(run()).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    expect(roundService.submitAnswer).not.toHaveBeenCalled();
  });
});

describe('submit_answer through withToolGuard', () => {
  test('ignores an accountId in the payload and uses the context identity (R-MCP-2.1)', async () => {
    const { tool, roundService } = setup();
    const deps = guardDeps();
    const handler = withToolGuard('submit_answer', submitAnswerSchema, tool, deps);

    const result = await handler(
      { issueKey: 'shop-1', questionId: 'q1', answer: 'text', accountId: 'attacker' },
      { accountId: 'acct-1' },
    );

    expect(result).toEqual({ saved: true, done: false, status: 'OPEN' });
    expect(roundService.submitAnswer.mock.calls[0][0].accountId).toBe('acct-1');
    expect(deps.writeAudit).toHaveBeenCalledTimes(1);
  });

  test('an answer over the limit is INVALID_INPUT and never reaches the service', async () => {
    const { tool, roundService } = setup();
    const handler = withToolGuard('submit_answer', submitAnswerSchema, tool, guardDeps());

    const result = await handler(
      { issueKey: 'SHOP-1', questionId: 'q1', answer: 'x'.repeat(MAX_ANSWER_LENGTH + 1) },
      { accountId: 'acct-1' },
    );

    expect(result.error.code).toBe('INVALID_INPUT');
    expect(roundService.submitAnswer).not.toHaveBeenCalled();
  });

  test.each([
    ['answer', { issueKey: 'SHOP-1', questionId: 'q1' }],
    ['questionId', { issueKey: 'SHOP-1', answer: 'text' }],
    ['issueKey', { questionId: 'q1', answer: 'text' }],
  ])('missing %s is INVALID_INPUT', async (_name, payload) => {
    const { tool } = setup();
    const handler = withToolGuard('submit_answer', submitAnswerSchema, tool, guardDeps());
    const result = await handler(payload, { accountId: 'acct-1' });
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  test('a service error becomes a structured error and an audit entry (R-MCP-2.8)', async () => {
    const serviceError = new AppError(ErrorCodes.FORBIDDEN, 'You are not invited with that role.');
    const { tool } = setup({ serviceError });
    const deps = guardDeps();
    const handler = withToolGuard('submit_answer', submitAnswerSchema, tool, deps);

    const result = await handler({ issueKey: 'SHOP-1', questionId: 'q1', answer: 'text' }, { accountId: 'acct-1' });

    expect(result).toEqual({ error: { code: 'FORBIDDEN', message: expect.any(String) } });
    expect(deps.writeAudit.mock.calls[0][0].roundId).toBe('r1');
  });
});

describe('symmetry-mcp-tools.js wiring', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');

  test('exports submitAnswerHandler from the mcp module, not the stub', () => {
    expect(source).toMatch(/export \{ submitAnswerHandler \} from '\.\/mcp\/submitAnswer'/);
    expect(source).not.toMatch(/submitAnswerHandler = createStubHandler/);
  });
});
