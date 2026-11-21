// Bug Comparer AI task definition (R-TB-6.1, R-TB-6.2, R-TB-6.3).
//
// Owns:
//   1. COMPARE_SCHEMA    - strict JSON shape the comparer must return.
//   2. validateVerdict   - every cited example id must be one we sent.
//   3. fallback          - safe default verdict (UNCLEAR).
//   4. bugComparerTask   - definition for registerTask() in gateway.js.
//
// Input shape: { reading, qaReport: { summary, description, steps }, examples: [{ id, given, when, then }] }
//
// This file stays free of storage and Forge imports so it is easy to test.

import { bugComparerV1 } from '../prompts/bugComparer.v1.js';

export const VERDICTS = ['SAME', 'DIFFERENT', 'UNCLEAR'];
export const MAX_VERDICT_REASON_LENGTH = 200;
export const FALLBACK_VERDICT_REASON = 'Automatic comparison unavailable';

// Uses only keywords supported by src/ai/schemaValidator.js.
export const COMPARE_SCHEMA = {
  type: 'object',
  required: ['verdict', 'reason', 'exampleIds'],
  additionalProperties: false,
  properties: {
    verdict: { enum: VERDICTS },
    reason: { type: 'string', maxLength: MAX_VERDICT_REASON_LENGTH },
    exampleIds: { type: 'array', items: { type: 'string' } },
  },
};

// Keep error text free of customer content: ids only, reduced to safe chars.
function safeId(id) {
  return String(id).replace(/[^A-Za-z0-9_:-]/g, '_').slice(0, 60);
}

/**
 * Check that every cited example id was one of the ids sent to the model.
 * Never throws. Error strings name ids only.
 *
 * @param {object} result  Schema-valid model output.
 * @param {string[]} exampleIds
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateVerdict(result, exampleIds) {
  const allowed = Array.isArray(exampleIds) ? exampleIds : [];
  const cited = result && Array.isArray(result.exampleIds) ? result.exampleIds : [];
  const errors = [];
  cited.forEach((id) => {
    const message = `unknown example id ${safeId(id)}`;
    if (!allowed.includes(id) && !errors.includes(message)) errors.push(message);
  });
  return { valid: errors.length === 0, errors };
}

/** Safe default: UNCLEAR, which tells the team to clarify with QA. */
export function fallback() {
  return { verdict: 'UNCLEAR', reason: FALLBACK_VERDICT_REASON, exampleIds: [] };
}

/** Definition passed to registerTask() in src/ai/gateway.js. */
export const bugComparerTask = {
  name: 'bugComparer',
  prompt: bugComparerV1,
  schema: COMPARE_SCHEMA,
  fallback,
  // Gateway hook: id errors get the single repair retry, then the fallback.
  validate(data, input) {
    const ids = Array.isArray(input && input.examples) ? input.examples.map((e) => e.id) : [];
    return validateVerdict(data, ids);
  },
};
