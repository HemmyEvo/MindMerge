/**
 * Tests for the four Judge Mode resolvers (judge-mode task 4.1).
 *
 * judgeService is mocked: these tests only prove the resolver layer takes the
 * identity from the signed context, ignores identity fields in the payload,
 * cleans the answers at the trust boundary, and maps errors to { error }.
 */
import fs from 'fs';
import path from 'path';
import { AppError, ErrorCodes } from '../lib/errors';
import { judgeService } from '../services/judgeService';
import { startJudgeRound, getJudgeRoundState, submitJudgeAnswers, resetJudgeRound } from './index';

jest.mock('../services/judgeService', () => ({
  judgeService: {
    startJudgeRound: jest.fn(),
    getJudgeRoundState: jest.fn(),
    submitJudgeAnswers: jest.fn(),
    resetJudgeRound: jest.fn(),
  },
}));

const ctx = { accountId: 'ctx-user', cloudId: 'cloud-1' };
const evil = { accountId: 'evil', pmAccountId: 'evil', actorAccountId: 'evil', userId: 'evil' };

beforeEach(() => jest.clearAllMocks());

describe.each([
  ['startJudgeRound', startJudgeRound],
  ['getJudgeRoundState', getJudgeRoundState],
  ['resetJudgeRound', resetJudgeRound],
])('%s', (name, resolverFn) => {
  test('uses the context accountId and ignores payload identity fields', async () => {
    judgeService[name].mockResolvedValue({ ok: true });
    const res = await resolverFn({ context: ctx, payload: evil });
    expect(judgeService[name]).toHaveBeenCalledWith({ accountId: 'ctx-user' });
    expect(res).toEqual({ ok: true });
  });

  test('a service error maps to { error: { code, message } }', async () => {
    judgeService[name].mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'nope'));
    expect(await resolverFn({ context: ctx, payload: {} })).toEqual({
      error: { code: 'FORBIDDEN', message: 'nope' },
    });
  });

  test('a missing context accountId is FORBIDDEN and the service is not called', async () => {
    const res = await resolverFn({ context: {}, payload: evil });
    expect(res.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(judgeService[name]).not.toHaveBeenCalled();
  });
});

test('logs safe diagnostics for an unexpected Judge Mode start failure', async () => {
  const logger = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const error = Object.assign(new Error('sensitive storage details'), {
      code: 'STORAGE_FAILURE',
      responseDetails: {
        status: 429,
        traceId: 'trace-123',
        httpPath: '/private/key',
      },
    });
    judgeService.startJudgeRound.mockRejectedValue(error);

    const result = await startJudgeRound({ context: ctx, payload: {} });

    expect(result.error.code).toBe(ErrorCodes.INTERNAL);
    expect(logger).toHaveBeenCalledWith(
      '[Mindmerge] Judge Mode start failed unexpectedly',
      expect.objectContaining({
        name: 'Error',
        code: 'STORAGE_FAILURE',
        status: 429,
        traceId: 'trace-123',
      })
    );
    const logged = JSON.stringify(logger.mock.calls);
    expect(logged).not.toContain('sensitive storage details');
    expect(logged).not.toContain('/private/key');
  } finally {
    logger.mockRestore();
  }
});

describe('submitJudgeAnswers', () => {
  test('passes the context accountId and only the known answer fields', async () => {
    judgeService.submitJudgeAnswers.mockResolvedValue({ saved: true, status: 'CLOSED' });
    const res = await submitJudgeAnswers({
      context: ctx,
      payload: {
        ...evil,
        roundId: 'judge:ctx-user',
        answers: [
          { questionId: 'q1', pickKey: 'a', extra: 'dropped' },
          { questionId: 'q2', text: 'my answer', accountId: 'evil' },
        ],
      },
    });
    expect(judgeService.submitJudgeAnswers).toHaveBeenCalledWith({
      roundId: 'judge:ctx-user',
      accountId: 'ctx-user',
      answers: [
        { questionId: 'q1', pickKey: 'a' },
        { questionId: 'q2', text: 'my answer' },
      ],
    });
    expect(res).toEqual({ saved: true, status: 'CLOSED' });
  });

  test.each([
    ['missing roundId', { answers: [{ questionId: 'q1', pickKey: 'a' }] }],
    ['non-string roundId', { roundId: 5, answers: [{ questionId: 'q1', pickKey: 'a' }] }],
    ['answers not an array', { roundId: 'r', answers: 'x' }],
    ['empty answers', { roundId: 'r', answers: [] }],
    ['more than 10 answers', { roundId: 'r', answers: Array.from({ length: 11 }, (_, i) => ({ questionId: `q${i}`, pickKey: 'a' })) }],
    ['answer is not an object', { roundId: 'r', answers: ['q1'] }],
    ['missing questionId', { roundId: 'r', answers: [{ pickKey: 'a' }] }],
    ['non-string pickKey', { roundId: 'r', answers: [{ questionId: 'q1', pickKey: 3 }] }],
    ['non-string text', { roundId: 'r', answers: [{ questionId: 'q1', text: { a: 1 } }] }],
    ['text too long', { roundId: 'r', answers: [{ questionId: 'q1', text: 'x'.repeat(2001) }] }],
  ])('rejects %s with INVALID_INPUT and does not call the service', async (_label, payload) => {
    const res = await submitJudgeAnswers({ context: ctx, payload });
    expect(res.error.code).toBe(ErrorCodes.INVALID_INPUT);
    expect(judgeService.submitJudgeAnswers).not.toHaveBeenCalled();
  });

  test('a service error maps to { error }', async () => {
    judgeService.submitJudgeAnswers.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'not yours'));
    const res = await submitJudgeAnswers({
      context: ctx,
      payload: { roundId: 'r', answers: [{ questionId: 'q1', pickKey: 'a' }] },
    });
    expect(res).toEqual({ error: { code: 'FORBIDDEN', message: 'not yours' } });
  });
});

describe('registration', () => {
  test('all four names are registered with resolver.define', () => {
    const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
    for (const name of ['startJudgeRound', 'getJudgeRoundState', 'submitJudgeAnswers', 'resetJudgeRound']) {
      expect(source).toContain(`resolver.define('${name}', ${name});`);
    }
  });
});
