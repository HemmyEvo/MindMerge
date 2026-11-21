/**
 * The generic resolvers must always use LIVE, even when a caller sends
 * mode: 'JUDGE'. Judge Mode has its own resolvers.
 */
import { roundService } from '../services/roundService';
import { getRiskPreview as getRiskPreviewService } from '../services/riskPreview';
import { startRound, getRoundState, getRiskPreview } from './index';

jest.mock('../services/riskPreview', () => ({ getRiskPreview: jest.fn() }));

jest.mock('../services/roundService', () => ({
  roundService: { startRound: jest.fn(), getRoundState: jest.fn() },
}));

const context = { accountId: 'u1', cloudId: 'c1', extension: { issue: { key: 'KAN-7' } } };
const payload = { mode: 'JUDGE' };

beforeEach(() => jest.clearAllMocks());

test('startRound ignores payload mode JUDGE', async () => {
  roundService.startRound.mockResolvedValue({});
  await startRound({ context, payload });
  expect(roundService.startRound.mock.calls[0][0].mode).toBe('LIVE');
});

test('getRiskPreview ignores payload mode JUDGE', async () => {
  getRiskPreviewService.mockResolvedValue({});
  await getRiskPreview({ context, payload });
  expect(getRiskPreviewService.mock.calls[0][0].mode).toBe('LIVE');
});

test('getRoundState ignores payload mode JUDGE', async () => {
  roundService.getRoundState.mockResolvedValue({});
  await getRoundState({ context, payload });
  expect(roundService.getRoundState.mock.calls[0][0].mode).toBe('LIVE');
});
