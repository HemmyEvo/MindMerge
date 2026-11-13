/**
 * Resolver wiring for the PM question review (task 3.1): identity comes from
 * the Forge context only, and errors map to { error: { code, message } }.
 */
import { questionService } from '../services/questionService';
import { updateQuestion, addQuestion, removeQuestion, regenerateQuestions, approveQuestions } from './index';
import { AppError, ErrorCodes } from '../lib/errors';

jest.mock('../services/roundService', () => ({ roundService: {} }));
jest.mock('../services/riskPreview', () => ({ getRiskPreview: jest.fn() }));
jest.mock('../services/questionService', () => ({
  questionService: {
    updateQuestion: jest.fn(), addQuestion: jest.fn(), removeQuestion: jest.fn(), regenerateQuestions: jest.fn(), approveQuestions: jest.fn(),
  },
}));

const context = { accountId: 'ctx-user' };
const forged = { accountId: 'evil', pmAccountId: 'evil', actorAccountId: 'evil' };

beforeEach(() => jest.clearAllMocks());

test('updateQuestion uses the context account id, not the payload', async () => {
  questionService.updateQuestion.mockResolvedValue({ question: {} });
  await updateQuestion({ context, payload: { roundId: 'r1', questionId: 'q1', text: 'New text here?', ...forged } });
  expect(questionService.updateQuestion).toHaveBeenCalledWith({
    roundId: 'r1', questionId: 'q1', text: 'New text here?', accountId: 'ctx-user',
  });
});

test('addQuestion and removeQuestion pass the context account id', async () => {
  await addQuestion({ context, payload: { roundId: 'r1', text: 'Another one here?', ...forged } });
  expect(questionService.addQuestion).toHaveBeenCalledWith({
    roundId: 'r1', text: 'Another one here?', why_asked: undefined, accountId: 'ctx-user',
  });
  await removeQuestion({ context, payload: { roundId: 'r1', questionId: 'q1', ...forged } });
  expect(questionService.removeQuestion).toHaveBeenCalledWith({ roundId: 'r1', questionId: 'q1', accountId: 'ctx-user' });
});

test('regenerateQuestions uses the context account id and maps the limit error', async () => {
  questionService.regenerateQuestions.mockResolvedValueOnce({ generation: 2 });
  await regenerateQuestions({ context, payload: { roundId: 'r1', ...forged } });
  expect(questionService.regenerateQuestions).toHaveBeenCalledWith({ roundId: 'r1', accountId: 'ctx-user' });

  questionService.regenerateQuestions.mockRejectedValueOnce(new AppError(ErrorCodes.INVALID_STATE, 'Limit reached.'));
  await expect(regenerateQuestions({ context, payload: { roundId: 'r1' } })).resolves.toEqual({
    error: { code: 'INVALID_STATE', message: 'Limit reached.' },
  });
  expect((await regenerateQuestions({ context: {}, payload: { roundId: 'r1' } })).error.code).toBe('FORBIDDEN');
});

test('service errors become safe error objects; missing identity is FORBIDDEN', async () => {
  questionService.removeQuestion.mockRejectedValue(new AppError(ErrorCodes.INVALID_INPUT, 'A round needs at least 3 questions.'));
  await expect(removeQuestion({ context, payload: { roundId: 'r1', questionId: 'q1' } })).resolves.toEqual({
    error: { code: 'INVALID_INPUT', message: 'A round needs at least 3 questions.' },
  });
  const result = await addQuestion({ context: {}, payload: { roundId: 'r1' } });
  expect(result.error.code).toBe('FORBIDDEN');
});

test('approveQuestions uses the context account id and returns validation details as a list', async () => {
  questionService.approveQuestions.mockResolvedValueOnce({ status: 'OPEN' });
  await approveQuestions({ context, payload: { roundId: 'r1', timeLimitMinutes: 60, ...forged } });
  expect(questionService.approveQuestions).toHaveBeenCalledWith({ roundId: 'r1', timeLimitMinutes: 60, accountId: 'ctx-user' });

  const error = new AppError(ErrorCodes.INVALID_INPUT, 'The questions cannot be approved yet.');
  error.details = ['Invite at least one player besides yourself.'];
  questionService.approveQuestions.mockRejectedValueOnce(error);
  await expect(approveQuestions({ context, payload: { roundId: 'r1' } })).resolves.toEqual({
    error: {
      code: 'INVALID_INPUT',
      message: 'The questions cannot be approved yet.',
      details: ['Invite at least one player besides yourself.'],
    },
  });
  expect((await approveQuestions({ context: {}, payload: { roundId: 'r1' } })).error.code).toBe('FORBIDDEN');
});
