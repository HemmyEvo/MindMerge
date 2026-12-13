import { validateAgainstSchema } from '../schemaValidator.js';
import {
  riskSuggesterTask,
  RISK_SUGGESTER_SCHEMA,
  buildRiskSuggesterInput,
} from './riskSuggester.js';

describe('riskSuggester AI task', () => {
  test('schema accepts 0, 1, or 2 valid suggestions and rejects 3+', () => {
    expect(validateAgainstSchema(RISK_SUGGESTER_SCHEMA, { suggestions: [] }).valid).toBe(true);
    expect(
      validateAgainstSchema(RISK_SUGGESTER_SCHEMA, {
        suggestions: [{ label: '3DS pop-up closed', reason: 'Unclear what happens if the user closes the bank pop-up.' }],
      }).valid,
    ).toBe(true);
    expect(
      validateAgainstSchema(RISK_SUGGESTER_SCHEMA, {
        suggestions: [
          { label: 'Gap 1', reason: 'Reason 1' },
          { label: 'Gap 2', reason: 'Reason 2' },
        ],
      }).valid,
    ).toBe(true);
    expect(
      validateAgainstSchema(RISK_SUGGESTER_SCHEMA, {
        suggestions: [
          { label: '1', reason: 'r1' },
          { label: '2', reason: 'r2' },
          { label: '3', reason: 'r3' },
        ],
      }).valid,
    ).toBe(false);
  });

  test('buildUser wraps story text and rule reasons in untrusted_data tags', () => {
    const input = buildRiskSuggesterInput(
      {
        key: 'PAY-318',
        summary: 'Pay by card at checkout',
        text: 'Customer enters card details and completes 3DS.',
        acceptanceCriteria: 'Given valid card, when paying, then order succeeds.',
      },
      [{ code: 'MONEY_SECURITY_PII', label: 'Money, security or personal data', points: 3 }],
    );

    const userPrompt = riskSuggesterTask.prompt.buildUser(input);
    expect(userPrompt).toContain('<untrusted_data label="story_summary">');
    expect(userPrompt).toContain('<untrusted_data label="story_description">');
    expect(userPrompt).toContain('<untrusted_data label="acceptance_criteria">');
    expect(userPrompt).toContain('<untrusted_data label="rule_reasons">');
    expect(userPrompt).toContain('Money, security or personal data');
  });

  test('fallback returns an empty suggestions list', () => {
    const fb = riskSuggesterTask.fallback();
    expect(fb).toEqual({ suggestions: [] });
    expect(validateAgainstSchema(RISK_SUGGESTER_SCHEMA, fb).valid).toBe(true);
  });
});
