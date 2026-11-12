import { getRiskPreview } from './riskPreview';

describe('getRiskPreview', () => {
  test('returns only risk (and warnings when present), never story text', async () => {
    const context = { story: { text: 'secret story' }, warnings: ['w1'] };
    const risk = { level: 'MEDIUM', flags: [] };
    const getContext = jest.fn().mockResolvedValue(context);
    const computeRisk = jest.fn().mockReturnValue(risk);

    const result = await getRiskPreview({ issueKey: 'KAN-1', cloudId: 'c1' }, { getContext, computeRisk });

    expect(getContext).toHaveBeenCalledWith('KAN-1', { mode: 'LIVE', cloudId: 'c1' });
    expect(result).toEqual({ risk, warnings: ['w1'] });
    expect(JSON.stringify(result)).not.toContain('secret story');
  });

  test('omits warnings when there are none', async () => {
    const result = await getRiskPreview(
      { issueKey: 'KAN-1' },
      { getContext: async () => ({ warnings: [] }), computeRisk: () => ({ level: 'LOW', flags: [] }) }
    );
    expect(result).toEqual({ risk: { level: 'LOW', flags: [] } });
  });
});
