// Answer Comparison AI task definition (R-CE-1.6, R-CE-1.7, R-CE-1.9).
//
// Owns:
//   1. COMPARISON_SCHEMA   - strict JSON shape the judge must return.
//   2. validateLabels      - checks the labels in the result match the input.
//   3. validateComparison  - schema check + label check in one call.
//   4. answerComparisonTask - definition for registerTask() in gateway.js.
//
// Label validation and the gateway:
// The task's `validate` hook makes the gateway run validateLabels after the
// schema check, so label errors (R-CE-1.9) get the single repair retry and then
// the fallback. The worker still runs validateComparison as defense in depth.
//
// This file stays free of storage and Forge imports so it is easy to test.

import { answerComparisonV2 } from '../prompts/answerComparison.v2.js';
import { validateAgainstSchema } from '../schemaValidator.js';

export const VERDICTS = ['AGREED', 'DIFFERENT', 'UNCLEAR'];
export const IMPACT_LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NEEDS_REVIEW'];
export const ANSWER_LABELS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
export const MAX_REASON_LENGTH = 200;
export const MAX_CITATIONS = 10;
export const FALLBACK_REASON = 'Automatic comparison unavailable';
export const UNVERIFIED_IMPACT_REASON = 'Serious impact claimed without a supporting context source; needs human review.';

// Uses only keywords supported by src/ai/schemaValidator.js.
export const COMPARISON_SCHEMA = {
  type: 'object',
  required: ['verdict', 'groups', 'reason'],
  additionalProperties: false,
  properties: {
    verdict: { enum: VERDICTS },
    groups: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['outcome', 'labels'],
        additionalProperties: false,
        properties: {
          outcome: { type: 'string', maxLength: MAX_REASON_LENGTH },
          labels: { type: 'array', items: { enum: ANSWER_LABELS } },
        },
      },
    },
    reason: { type: 'string', maxLength: MAX_REASON_LENGTH },
    impact: { enum: IMPACT_LEVELS },
    impactReason: { type: 'string', maxLength: MAX_REASON_LENGTH },
    impactCitations: {
      type: 'array',
      maxItems: MAX_CITATIONS,
      items: { type: 'string', minLength: 1, maxLength: 60 },
    },
  },
};

/**
 * Check that the labels used across all groups match the input labels exactly:
 * none missing, none unknown, none repeated (also across two groups).
 *
 * Never throws. Error strings name labels only, never customer text, so they
 * are safe to log.
 *
 * @param {object} result  Schema-valid model output.
 * @param {string[]} labels  The labels that were sent to the model.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLabels(result, labels) {
  const expected = Array.isArray(labels) ? labels : [];
  const groups = result && Array.isArray(result.groups) ? result.groups : [];
  const errors = [];
  const seen = new Set();

  groups.forEach((group) => {
    const groupLabels = group && Array.isArray(group.labels) ? group.labels : [];
    groupLabels.forEach((label) => {
      if (!expected.includes(label)) {
        errors.push(`unknown label ${label}`);
      } else if (seen.has(label)) {
        errors.push(`label ${label} appears more than once`);
      }
      seen.add(label);
    });
  });

  expected.forEach((label) => {
    if (!seen.has(label)) {
      errors.push(`missing label ${label}`);
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Schema check followed by label check. Use this on `runAiTask(...).data`.
 * Skip it when `meta.fallback` is true (the fallback is not meant to pass).
 *
 * @param {object} data  Gateway output.
 * @param {string[]} labels  Labels sent to the model.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateComparison(data, labels) {
  const schemaResult = validateAgainstSchema(COMPARISON_SCHEMA, data);
  if (!schemaResult.valid) {
    return { valid: false, errors: schemaResult.errors };
  }
  return validateLabels(data, labels);
}

/**
 * Gateway fallback: UNCLEAR with a safe reason. `groups` is empty on purpose
 * (we do not know the grouping), so this is not schema-valid. Callers check
 * `meta.fallback` first; the worker decides how to store it.
 */
function fallback() {
  return { verdict: 'UNCLEAR', groups: [], reason: FALLBACK_REASON };
}

/** Definition passed to registerTask() in src/ai/gateway.js. */
/**
 * Collects the set of citable source keys present in `context` (past bug keys,
 * Confluence page IDs/refs, and the story ref). Matched case-insensitively.
 */
export function collectValidContextRefs(context) {
  const refs = new Map();
  if (!context || typeof context !== 'object') return refs;

  const add = (raw) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed) refs.set(trimmed.toUpperCase(), trimmed);
  };

  if (context.story && typeof context.story === 'object') {
    add('STORY');
    add(context.story.source_ref);
    add(context.story.issueKey);
  }
  if (Array.isArray(context.pastBugs)) {
    context.pastBugs.forEach((b) => add(b && b.key));
  }
  if (Array.isArray(context.pages)) {
    context.pages.forEach((p) => {
      if (!p || typeof p !== 'object') return;
      add(p.id);
      add(p.pageId);
      add(p.source_ref);
    });
  }
  return refs;
}

/**
 * Enforces the Task 3.4 evidence rule: HIGH or CRITICAL impact is allowed only
 * when at least one valid source from `context` is cited. Otherwise the rating
 * is deterministically downgraded to NEEDS_REVIEW so ungrounded severity claims
 * never look authoritative on the reveal screen.
 */
export function enforceImpactEvidence(result, context) {
  const verdict = result && result.verdict;
  const rawImpact = result && IMPACT_LEVELS.includes(result.impact)
    ? result.impact
    : (verdict === 'AGREED' ? 'LOW' : 'NEEDS_REVIEW');

  const validRefs = collectValidContextRefs(context);
  const rawCitations = Array.isArray(result && result.impactCitations) ? result.impactCitations : [];
  const citations = [];
  const seen = new Set();

  rawCitations.forEach((entry) => {
    if (typeof entry !== 'string') return;
    const canonical = validRefs.get(entry.trim().toUpperCase());
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      citations.push(canonical);
    }
  });

  const needsCitation = rawImpact === 'HIGH' || rawImpact === 'CRITICAL';
  if (needsCitation && citations.length === 0) {
    const rawReason = typeof (result && result.impactReason) === 'string' ? result.impactReason.trim() : '';
    return {
      impact: 'NEEDS_REVIEW',
      impactReason: (rawReason || UNVERIFIED_IMPACT_REASON).slice(0, MAX_REASON_LENGTH),
      impactCitations: [],
      downgradedFrom: rawImpact,
    };
  }

  return {
    impact: rawImpact,
    impactReason: typeof (result && result.impactReason) === 'string'
      ? result.impactReason.trim().slice(0, MAX_REASON_LENGTH)
      : '',
    impactCitations: citations,
    downgradedFrom: null,
  };
}

export const answerComparisonTask = {
  name: 'answerComparison',
  prompt: answerComparisonV2,
  schema: COMPARISON_SCHEMA,
  fallback,
  // Gateway hook: label errors (R-CE-1.9) get the same single repair retry as
  // schema errors. Errors name labels only, so they are safe in repair notes.
  validate(data, input) {
    const labels = Array.isArray(input && input.answers) ? input.answers.map((a) => a.label) : [];
    return validateLabels(data, labels);
  },
};
