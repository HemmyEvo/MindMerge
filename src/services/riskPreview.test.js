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

  test('attaches aiSuggestions without changing risk score, threshold, or reasons', async () => {
    const risk = { level: 'HIGH', score: 10, threshold: 6, reasons: [{ code: 'MONEY', label: 'Money', points: 3 }], flags: [] };
    const fakeRepo = {
      findActiveLiveRound: jest.fn().mockResolvedValue(null),
      getRoundSkip: jest.fn().mockResolvedValue(null),
      getAiSuggestions: jest.fn().mockResolvedValue(null),
      saveAiSuggestions: jest.fn().mockResolvedValue({}),
    };
    const fakeClient = {
      getMyPermissions: jest.fn().mockResolvedValue({
        ok: true,
        data: { permissions: { EDIT_ISSUES: { havePermission: true } } },
      }),
    };
    const runAiTask = jest.fn().mockResolvedValue({
      data: { suggestions: [{ label: '3DS pop-up closed', reason: 'Unclear what happens if closed.' }] },
      meta: { fallback: false },
    });

    const result = await getRiskPreview(
      { issueKey: 'PAY-318', mode: 'LIVE' },
      {
        getContext: async () => ({ story: { summary: 'Pay by card', text: 'Checkout', acceptanceCriteria: 'Paid' }, warnings: [] }),
        computeRisk: () => risk,
        getRepo: () => fakeRepo,
        getJiraClient: () => fakeClient,
        runAiTask,
      },
    );

    expect(result.risk.score).toBe(10);
    expect(result.risk.reasons).toEqual(risk.reasons);
    expect(result.aiSuggestions).toEqual([
      { index: 0, label: '3DS pop-up closed', reason: 'Unclear what happens if closed.' },
    ]);
    expect(result.canDismiss).toBe(true);
  });
});
