// Test Matcher AI task definition (R-TB-2.3, R-TB-2.4, R-TB-2.5).
//
// Owns:
//   1. MATCH_SCHEMA     - strict JSON shape the matcher must return.
//   2. validateMatches  - every example once, every test referenced or unmatched,
//                         no unknown ids.
//   3. fallbackMatches  - safe default (all MISSING / UNMATCHED).
//   4. testMatcherTask  - definition for registerTask() in gateway.js.
//
// Input shape: { examples: [{ id, given, when, then }], tests: [{ id, name, ... }] }
//
// This file stays free of storage and Forge imports so it is easy to test.

import { testMatcherV1 } from '../prompts/testMatcher.v1.js';

export const MATCH_LABELS = ['COVERED', 'MISSING', 'CONTRADICTS'];
export const MAX_MATCH_REASON_LENGTH = 200;
export const FALLBACK_MATCH_REASON = 'not matched: automatic check unavailable';

// Uses only keywords supported by src/ai/schemaValidator.js.
export const MATCH_SCHEMA = {
  type: 'object',
  required: ['examples', 'unmatchedTests'],
  additionalProperties: false,
  properties: {
    examples: {
      type: 'array',
      items: {
        type: 'object',
        required: ['exampleId', 'label', 'testIds', 'reason'],
        additionalProperties: false,
        properties: {
          exampleId: { type: 'string' },
          label: { enum: MATCH_LABELS },
          testIds: { type: 'array', items: { type: 'string' } },
          reason: { type: 'string', maxLength: MAX_MATCH_REASON_LENGTH },
        },
      },
    },
    unmatchedTests: { type: 'array', items: { type: 'string' } },
  },
};

// Keep error text free of customer content: ids only, reduced to safe chars.
function safeId(id) {
  return String(id).replace(/[^A-Za-z0-9_:-]/g, '_').slice(0, 60);
}

/**
 * Check the result against the ids that were sent to the model.
 *  - every example id appears exactly once, none unknown
 *  - every test id is referenced by an example or listed in unmatchedTests
 *  - no unknown test id anywhere
 *
 * Never throws. Error strings name ids only, so they are safe to log and to
 * include in the gateway's repair note.
 *
 * @param {object} result  Schema-valid model output.
 * @param {string[]} exampleIds
 * @param {string[]} testIds
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateMatches(result, exampleIds, testIds) {
  const expectedExamples = Array.isArray(exampleIds) ? exampleIds : [];
  const expectedTests = Array.isArray(testIds) ? testIds : [];
  const examples = result && Array.isArray(result.examples) ? result.examples : [];
  const unmatched = result && Array.isArray(result.unmatchedTests) ? result.unmatchedTests : [];
  const errors = [];
  const add = (message) => {
    if (!errors.includes(message)) errors.push(message);
  };

  const seenExamples = new Set();
  const seenTests = new Set();

  examples.forEach((entry) => {
    const id = entry ? entry.exampleId : undefined;
    if (!expectedExamples.includes(id)) {
      add(`unknown example id ${safeId(id)}`);
    } else if (seenExamples.has(id)) {
      add(`example id ${safeId(id)} appears more than once`);
    }
    seenExamples.add(id);

    const refs = entry && Array.isArray(entry.testIds) ? entry.testIds : [];
    refs.forEach((testId) => {
      if (!expectedTests.includes(testId)) add(`unknown test id ${safeId(testId)}`);
      else seenTests.add(testId);
    });
  });

  unmatched.forEach((testId) => {
    if (!expectedTests.includes(testId)) add(`unknown test id ${safeId(testId)}`);
    else seenTests.add(testId);
  });

  expectedExamples.forEach((id) => {
    if (!seenExamples.has(id)) add(`missing example id ${safeId(id)}`);
  });
  expectedTests.forEach((id) => {
    if (!seenTests.has(id)) add(`test id ${safeId(id)} is not referenced`);
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Safe default: every example MISSING, every test UNMATCHED. Passes
 * MATCH_SCHEMA. The gateway needs a fallback to register the task; task 3.2
 * covers it with its own tests.
 */
export function fallbackMatches(input) {
  const examples = input && Array.isArray(input.examples) ? input.examples : [];
  const tests = input && Array.isArray(input.tests) ? input.tests : [];
  return {
    examples: examples
      .filter((e) => e && typeof e.id === 'string')
      .map((e) => ({
        exampleId: e.id,
        label: 'MISSING',
        testIds: [],
        reason: FALLBACK_MATCH_REASON,
      })),
    unmatchedTests: tests.filter((t) => t && typeof t.id === 'string').map((t) => t.id),
  };
}

/** Definition passed to registerTask() in src/ai/gateway.js. */
export const testMatcherTask = {
  name: 'testMatcher',
  prompt: testMatcherV1,
  schema: MATCH_SCHEMA,
  fallback: fallbackMatches,
  // Gateway hook: id errors get the single repair retry, then the fallback.
  validate(data, input) {
    const exampleIds = Array.isArray(input && input.examples) ? input.examples.map((e) => e.id) : [];
    const testIds = Array.isArray(input && input.tests) ? input.tests.map((t) => t.id) : [];
    return validateMatches(data, exampleIds, testIds);
  },
};
