// Example Drafter AI task definition (R-CE-4.4, R-CE-4.5).
//
// Owns:
//   1. EXAMPLES_SCHEMA     - strict JSON shape the drafter must return.
//   2. validateQuestionIds - every input question covered, no unknown ids.
//   3. templateExamples    - deterministic fallback examples (origin TEMPLATE).
//   4. exampleDrafterTask  - definition for registerTask() in gateway.js.
//
// Input shape: { storySummary?, questions: [{ id, text, agreedText }] }
//
// This file stays free of storage and Forge imports so it is easy to test.

import { exampleDrafterV1 } from '../prompts/exampleDrafter.v1.js';

export const MAX_QUESTION_ID_LENGTH = 100;
export const MAX_GIVEN_LENGTH = 300;
export const MAX_WHEN_LENGTH = 300;
export const MAX_THEN_LENGTH = 500;
export const MAX_EXAMPLES = 15; // up to 5 questions x 3 examples

export const TEMPLATE_GIVEN = 'a user of this story';
const TEMPLATE_WHEN_DEFAULT = 'the scenario in the question occurs';
const TEMPLATE_THEN_DEFAULT = 'the behaviour agreed by the PM applies';

// Uses only keywords supported by src/ai/schemaValidator.js.
export const EXAMPLES_SCHEMA = {
  type: 'object',
  required: ['examples'],
  additionalProperties: false,
  properties: {
    examples: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_EXAMPLES,
      items: {
        type: 'object',
        required: ['question_id', 'given', 'when', 'then'],
        additionalProperties: false,
        properties: {
          question_id: { type: 'string', minLength: 1, maxLength: MAX_QUESTION_ID_LENGTH },
          given: { type: 'string', minLength: 1, maxLength: MAX_GIVEN_LENGTH },
          when: { type: 'string', minLength: 1, maxLength: MAX_WHEN_LENGTH },
          then: { type: 'string', minLength: 1, maxLength: MAX_THEN_LENGTH },
        },
      },
    },
  },
};

// Keep error text free of customer content: ids only, reduced to safe chars.
function safeId(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
}

/**
 * Check the examples against the questions that were sent: no unknown
 * question_id, and at least one example for EVERY question.
 *
 * Never throws. Error strings name ids only, so they are safe to log and to
 * include in the gateway's repair note.
 *
 * @param {object} result  Schema-valid model output.
 * @param {string[]} ids   The question ids that were sent to the model.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateQuestionIds(result, ids) {
  const expected = Array.isArray(ids) ? ids : [];
  const examples = result && Array.isArray(result.examples) ? result.examples : [];
  const errors = [];
  const seen = new Set();

  examples.forEach((example) => {
    const id = example ? example.question_id : undefined;
    if (!expected.includes(id)) {
      const message = `unknown question_id ${safeId(id)}`;
      if (!errors.includes(message)) errors.push(message);
    } else {
      seen.add(id);
    }
  });

  expected.forEach((id) => {
    if (!seen.has(id)) errors.push(`missing examples for question_id ${safeId(id)}`);
  });

  return { valid: errors.length === 0, errors };
}

// Shorten to `max` characters, ending with an ellipsis when something was cut.
function truncate(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

// Collapse whitespace so multi-line Jira text becomes one tidy line.
function clean(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

// "What happens if X?" / "What should happen when X?" -> X
const LEADING_PHRASE = /^what\s+(?:happens|should\s+happen|will\s+happen)\s+(?:if|when)\s+(.+)$/i;

/**
 * Derive the `when` part from a question, deterministically.
 * - "What happens if the card is declined?" -> "the card is declined"
 * - any other phrasing -> the question itself without its trailing "?"
 */
function deriveWhen(questionText) {
  const text = clean(questionText).replace(/[?.!\s]+$/, '');
  const match = LEADING_PHRASE.exec(text);
  return (match ? match[1] : text) || TEMPLATE_WHEN_DEFAULT;
}

/**
 * Build one template example per question (R-CE-4.5). Used when the model
 * fails twice. `given` and `when` come from the question, `then` is the PM's
 * chosen behaviour text. Output always passes EXAMPLES_SCHEMA (lengths are cut
 * safely) as long as at least one question has an id.
 *
 * @param {{ questions: Array<{ id: string, text: string, agreedText: string }> }} input
 * @returns {{ examples: Array<{ question_id: string, given: string, when: string,
 *   then: string, origin: 'TEMPLATE' }> }}
 */
export function templateExamples(input) {
  const questions = input && Array.isArray(input.questions) ? input.questions : [];
  const examples = questions
    .filter((q) => q && typeof q.id === 'string' && q.id !== '')
    .map((q) => ({
      question_id: q.id.slice(0, MAX_QUESTION_ID_LENGTH),
      given: TEMPLATE_GIVEN,
      when: truncate(deriveWhen(q.text), MAX_WHEN_LENGTH),
      then: truncate(clean(q.agreedText) || TEMPLATE_THEN_DEFAULT, MAX_THEN_LENGTH),
      origin: 'TEMPLATE',
    }));
  return { examples };
}

/** Gateway fallback: the template set. Callers check `meta.fallback`. */
function fallback(input) {
  const { examples } = templateExamples(input);
  // The schema has no `origin` field (additionalProperties is false), so the
  // fallback omits it to stay schema-valid. Callers that see
  // meta.fallback === true store these with origin 'TEMPLATE'.
  return {
    examples: examples.map(({ question_id, given, when, then }) => ({ question_id, given, when, then })),
  };
}

/** Definition passed to registerTask() in src/ai/gateway.js. */
export const exampleDrafterTask = {
  name: 'exampleDrafter',
  prompt: exampleDrafterV1,
  schema: EXAMPLES_SCHEMA,
  fallback,
  // Gateway hook: a missing or unknown question gets the single repair retry.
  validate(data, input) {
    const ids = Array.isArray(input && input.questions) ? input.questions.map((q) => q.id) : [];
    return validateQuestionIds(data, ids);
  },
};
