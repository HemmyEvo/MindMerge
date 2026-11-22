/**
 * Resolver tests: call the exported resolver functions with fake Forge
 * requests and a mocked round service.
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { roundService } from '../services/roundService';
import { getRiskPreview as getRiskPreviewService } from '../services/riskPreview';
import { mcpConnectionService } from '../services/mcpConnectionService';
import { startRound, invitePlayers, getRoundState, submitAnswer, closeRound, getRiskPreview, getMcpStatus } from './index';

jest.mock('../services/riskPreview', () => ({ getRiskPreview: jest.fn() }));

jest.mock('../services/mcpConnectionService', () => ({
  mcpConnectionService: { getStatus: jest.fn() },
}));

jest.mock('../services/roundService', () => ({
  roundService: {
    startRound: jest.fn(),
    invitePlayers: jest.fn(),
    getRoundState: jest.fn(),
    submitAnswer: jest.fn(),
    closeRound: jest.fn(),
  },
}));

const baseContext = {
  accountId: 'ctx-user',
  cloudId: 'cloud-1',
  extension: { issue: { key: 'KAN-7' } },
};

beforeEach(() => jest.clearAllMocks());

describe('identity', () => {
  test('uses the context account id and ignores forged payload identity', async () => {
    roundService.closeRound.mockResolvedValue({ status: 'CLOSED' });
    await closeRound({
      context: baseContext,
      payload: { roundId: 'r1', accountId: 'evil', pmAccountId: 'evil', actorAccountId: 'evil' },
    });
    expect(roundService.closeRound).toHaveBeenCalledWith({ roundId: 'r1', accountId: 'ctx-user' });
  });

  test('getMcpStatus reads only the caller from context, never a payload account id (R-8.7)', async () => {
    const status = { connected: true, firstCallAt: 't1', lastCallAt: 't2' };
    mcpConnectionService.getStatus.mockResolvedValue(status);
    const result = await getMcpStatus({ context: baseContext, payload: { accountId: 'evil' } });
    expect(mcpConnectionService.getStatus).toHaveBeenCalledWith({ accountId: 'ctx-user' });
    expect(result).toEqual(status);
  });

  test('submitAnswer never passes a payload account id', async () => {
    roundService.submitAnswer.mockResolvedValue({ saved: true });
    await submitAnswer({
      context: baseContext,
      payload: { roundId: 'r1', questionId: 'q1', text: 'hi', accountId: 'evil' },
    });
    const args = roundService.submitAnswer.mock.calls[0][0];
    expect(args.accountId).toBe('ctx-user');
    expect(args).toMatchObject({ roundId: 'r1', questionId: 'q1', text: 'hi' });
  });

  test('invitePlayers uses context identity', async () => {
    roundService.invitePlayers.mockResolvedValue({ added: 1 });
    const invitees = [{ accountId: 'dev-1', role: 'DEV' }];
    await invitePlayers({ context: baseContext, payload: { roundId: 'r1', invitees, accountId: 'evil' } });
    expect(roundService.invitePlayers).toHaveBeenCalledWith({ roundId: 'r1', accountId: 'ctx-user', invitees });
  });

  test('a missing context account id returns FORBIDDEN without calling the service', async () => {
    const result = await startRound({ context: { cloudId: 'c' }, payload: { accountId: 'evil' } });
    expect(result.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(roundService.startRound).not.toHaveBeenCalled();
  });
});

describe('issueKey and mode', () => {
  test('issueKey from context wins over the payload', async () => {
    roundService.startRound.mockResolvedValue({ roundId: 'r1' });
    await startRound({ context: baseContext, payload: { issueKey: 'OTHER-1' } });
    expect(roundService.startRound).toHaveBeenCalledWith({
      issueKey: 'KAN-7',
      mode: 'LIVE',
      accountId: 'ctx-user',
      cloudId: 'cloud-1',
    });
  });

  test('payload issueKey is the fallback when the context has none', async () => {
    roundService.getRoundState.mockResolvedValue({});
    await getRoundState({ context: { accountId: 'u' }, payload: { issueKey: 'KAN-9' } });
    expect(roundService.getRoundState.mock.calls[0][0].issueKey).toBe('KAN-9');
  });

  test('mode is always LIVE; a payload JUDGE is ignored', async () => {
    roundService.getRoundState.mockResolvedValue({});
    await getRoundState({ context: baseContext, payload: { mode: 'live' } });
    await getRoundState({ context: baseContext, payload: { mode: 'JUDGE' } });
    expect(roundService.getRoundState.mock.calls[0][0].mode).toBe('LIVE');
    expect(roundService.getRoundState.mock.calls[1][0].mode).toBe('LIVE');
  });
});

describe('error mapping', () => {
  test('AppError keeps its code and message', async () => {
    roundService.closeRound.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can close the round.'));
    const result = await closeRound({ context: baseContext, payload: { roundId: 'r1' } });
    expect(result).toEqual({ error: { code: ErrorCodes.FORBIDDEN, message: 'Only the PM can close the round.' } });
  });

  test('unexpected errors become a generic error with no internal detail', async () => {
    roundService.startRound.mockRejectedValue(new Error('secret db detail'));
    const result = await startRound({ context: baseContext, payload: {} });
    expect(result.error).toBeDefined();
    expect(JSON.stringify(result)).not.toContain('secret db detail');
  });

  test('success returns the service result unchanged', async () => {
    roundService.startRound.mockResolvedValue({ roundId: 'r1', status: 'DRAFT' });
    await expect(startRound({ context: baseContext, payload: {} })).resolves.toEqual({ roundId: 'r1', status: 'DRAFT' });
  });
});

describe('getRiskPreview', () => {
  test('uses the context issue key and cloud id, and returns only the service result', async () => {
    const preview = { risk: { level: 'LOW', flags: [] } };
    getRiskPreviewService.mockResolvedValue(preview);
    const result = await getRiskPreview({ context: baseContext, payload: { issueKey: 'OTHER-1' } });
    expect(getRiskPreviewService).toHaveBeenCalledWith({ issueKey: 'KAN-7', mode: 'LIVE', cloudId: 'cloud-1' });
    expect(result).toEqual(preview);
  });

  test('maps service errors to { error } and requires a signed-in caller', async () => {
    getRiskPreviewService.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'No access.'));
    const failed = await getRiskPreview({ context: baseContext, payload: {} });
    expect(failed).toEqual({ error: { code: ErrorCodes.FORBIDDEN, message: 'No access.' } });

    getRiskPreviewService.mockClear();
    const anon = await getRiskPreview({ context: { cloudId: 'c' }, payload: {} });
    expect(anon.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(getRiskPreviewService).not.toHaveBeenCalled();
  });
});
