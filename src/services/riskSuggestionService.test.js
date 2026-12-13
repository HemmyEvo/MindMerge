import {
  getOrGenerateAiSuggestions,
  hashStoryText,
  visibleSuggestionsFromRecord,
} from './riskSuggestionService.js';

describe('riskSuggestionService', () => {
  const story = {
    summary: 'Pay by card at checkout',
    text: 'Customer pays with Visa or Mastercard.',
    acceptanceCriteria: 'Order is confirmed after bank check.',
  };

  test('JUDGE mode makes 0 AI calls and returns empty list', async () => {
    const runAiTask = jest.fn();
    const res = await getOrGenerateAiSuggestions(
      { issueKey: 'PAY-318', mode: 'JUDGE', story, reasons: [] },
      { runAiTask },
    );
    expect(res).toEqual([]);
    expect(runAiTask).not.toHaveBeenCalled();
  });

  test('caches by story-text hash so second call makes 0 AI calls', async () => {
    let stored = null;
    const repo = {
      getAiSuggestions: jest.fn(async () => stored),
      saveAiSuggestions: jest.fn(async (_k, rec) => {
        stored = rec;
        return rec;
      }),
    };
    const runAiTask = jest.fn().mockResolvedValue({
      data: {
        suggestions: [
          {
            label: 'Bank security pop-up closed',
            reason: 'Unclear what happens if the customer closes the bank 3DS pop-up mid-flow.',
          },
        ],
      },
      meta: { fallback: false },
    });

    const first = await getOrGenerateAiSuggestions(
      { issueKey: 'PAY-318', mode: 'LIVE', story, reasons: [], repo },
      { runAiTask },
    );
    expect(first).toEqual([
      {
        index: 0,
        label: 'Bank security pop-up closed',
        reason: 'Unclear what happens if the customer closes the bank 3DS pop-up mid-flow.',
      },
    ]);
    expect(runAiTask).toHaveBeenCalledTimes(1);

    const second = await getOrGenerateAiSuggestions(
      { issueKey: 'PAY-318', mode: 'LIVE', story, reasons: [], repo },
      { runAiTask },
    );
    expect(second).toEqual(first);
    expect(runAiTask).toHaveBeenCalledTimes(1);

    // Changing story text invalidates cache and triggers a fresh AI call.
    const changed = { ...story, text: 'Customer pays with Visa, Mastercard, or Amex.' };
    await getOrGenerateAiSuggestions(
      { issueKey: 'PAY-318', mode: 'LIVE', story: changed, reasons: [], repo },
      { runAiTask },
    );
    expect(runAiTask).toHaveBeenCalledTimes(2);
  });

  test('returns empty list on model failure', async () => {
    const runAiTask = jest.fn().mockRejectedValue(new Error('LLM down'));
    const res = await getOrGenerateAiSuggestions(
      { issueKey: 'PAY-318', mode: 'LIVE', story, reasons: [] },
      { runAiTask },
    );
    expect(res).toEqual([]);
  });

  test('visibleSuggestionsFromRecord filters dismissed items while preserving original index', () => {
    const hash = hashStoryText(story);
    const record = {
      hash,
      suggestions: [
        { label: 'First', reason: 'Reason 1' },
        { label: 'Second', reason: 'Reason 2' },
      ],
      dismissedIndices: [0],
    };
    expect(visibleSuggestionsFromRecord(record, hash)).toEqual([
      { index: 1, label: 'Second', reason: 'Reason 2' },
    ]);
  });
});
