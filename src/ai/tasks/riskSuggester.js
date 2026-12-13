// Risk Suggester AI task definition (CR-1).
//
// Suggests up to 2 hidden gaps in a Jira story that the deterministic 9-rule
// risk scorer did not catch. Never changes the risk score or threshold.
//
// This file stays free of storage and Forge imports so it is trivial to unit
// test. Callers invoke `runAiTask('riskSuggester', input)` through gateway.js.

import { riskSuggesterV1 } from '../prompts/riskSuggester.v1.js';

export const MAX_AI_SUGGESTIONS = 2;
export const MAX_LABEL_LENGTH = 100;
export const MAX_REASON_LENGTH = 240;

// Strict output schema using only keywords supported by src/ai/schemaValidator.js.
export const RISK_SUGGESTER_SCHEMA = {
  type: 'object',
  required: ['suggestions'],
  additionalProperties: false,
  properties: {
    suggestions: {
      type: 'array',
      minItems: 0,
      maxItems: MAX_AI_SUGGESTIONS,
      items: {
        type: 'object',
        required: ['label', 'reason'],
        additionalProperties: false,
        properties: {
          label: { type: 'string', minLength: 1, maxLength: MAX_LABEL_LENGTH },
          reason: { type: 'string', minLength: 1, maxLength: MAX_REASON_LENGTH },
        },
      },
    },
  },
};

/**
 * Normalize story + rule reasons into the task input shape.
 *
 * @param {object} story   { key?, summary?, text?, acceptanceCriteria? }
 * @param {Array}  [reasons]
 * @returns {{ story: object, reasons: Array }}
 */
export function buildRiskSuggesterInput(story, reasons) {
  const safeStory = story || {};
  return {
    story: {
      key: safeStory.key || '',
      summary: safeStory.summary || '',
      text: safeStory.text || '',
      acceptanceCriteria: safeStory.acceptanceCriteria || '',
    },
    reasons: Array.isArray(reasons) ? reasons : [],
  };
}

/**
 * Task definition registered in src/ai/gateway.js.
 * On any model failure, fallback returns an empty suggestions list so the UI
 * shows nothing and never blocks the PM.
 */
export const riskSuggesterTask = {
  name: 'riskSuggester',
  prompt: riskSuggesterV1,
  schema: RISK_SUGGESTER_SCHEMA,
  fallback: () => ({ suggestions: [] }),
};
