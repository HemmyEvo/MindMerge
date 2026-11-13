/**
 * retryComparison resolver (comparison-engine task 8.2): identity comes from
 * the Forge context, never from the payload, and errors are mapped safely.
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { roundService } from '../services/roundService';
import { retryComparison } from './index';

jest.mock('../services/roundService', () => ({
  roundService: { retryComparison: jest.fn() },
}));

const context = { accountId: 'ctx-user', cloudId: 'cloud-1', extension: { issue: { key: 'KAN-2' } } };

beforeEach(() => jest.clearAllMocks());

test('passes the context account id and ignores forged payload identity', async () => {
  roundService.retryComparison.mockResolvedValue({ status: 'CLOSED', requestedAt: 't' });

  const result = await retryComparison({
    context,
    payload: { roundId: 'r1', accountId: 'evil', pmAccountId: 'evil' },
  });

  expect(roundService.retryComparison).toHaveBeenCalledWith({ roundId: 'r1', accountId: 'ctx-user' });
  expect(result).toEqual({ status: 'CLOSED', requestedAt: 't' });
});

test('a service AppError becomes a safe { error } response', async () => {
  roundService.retryComparison.mockRejectedValue(new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can retry the comparison.'));

  const result = await retryComparison({ context, payload: { roundId: 'r1' } });

  expect(result).toEqual({ error: { code: ErrorCodes.FORBIDDEN, message: 'Only the PM can retry the comparison.' } });
});
