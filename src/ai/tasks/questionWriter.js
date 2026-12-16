// Question Writer AI task definition (R-QW-2.4, R-QW-2.5, R-QW-2.6).
//
// This file is the "task layer" for the gateway. It owns three things:
//   1. QUESTION_SCHEMA          - the strict JSON shape the model must return.
//   2. buildQuestionWriterInput - normalises stored round context into prompt
//                                 input. The prompt template then wraps every
//                                 piece of customer text with wrapUntrusted().
//   3. applyGroundingCheck      - drops questions that cite a source_ref which
//                                 is not in the stored context.
//
// Why a grounding check: the schema only proves the model returned *strings*
// for source_refs. A model can invent a Jira key or page ID that looks real.
// Showing a PM a "source" that does not exist would destroy trust, so we
// discard any question whose citations we cannot verify (R-QW-2.6).
//
// What is NOT here: the deterministic checklist fallback (task 2.2) and the
// worker that saves questions (task 2.3). This file stays free of storage and
// Forge imports, so it is trivial to unit test.

import { questionWriterV2 } from '../prompts/questionWriter.v2.js';
import { wrapUntrusted } from '../untrusted.js';

// Number of questions a round may have. AI aims for 3 (AI_MIN_QUESTIONS),
// and the PM can remove down to 1 or add up to 5. Exported so the worker,
// services and UI share one source of truth.
export const AI_MIN_QUESTIONS = 3;
export const MIN_QUESTIONS = 1;
export const MAX_QUESTIONS = 5;

// Every generated question comes with exactly this many suggested answers.
// Players pick one of them, or choose "Write your own answer" in the UI.
export const OPTIONS_PER_QUESTION = 3;
export const MAX_OPTION_LENGTH = 200;

// The schema tolerates a few extra questions from the model (it sometimes
// over-delivers). The worker keeps only the first MAX_QUESTIONS that pass the
// grounding check, so extras are never shown. Being lenient here avoids
// throwing away an otherwise good answer and falling back to the checklist.
export const MODEL_MAX_QUESTIONS = 5;

// ---------------------------------------------------------------------------
// 1. Strict output schema
// ---------------------------------------------------------------------------
// Uses only keywords supported by src/ai/schemaValidator.js; anything else
// would make the validator throw. `additionalProperties: false` stops the
// model from inventing extra fields.
export const QUESTION_SCHEMA = {
  type: 'object',
  required: ['questions'],
  additionalProperties: false,
  properties: {
    questions: {
      type: 'array',
      minItems: AI_MIN_QUESTIONS,
      maxItems: MODEL_MAX_QUESTIONS,
      items: {
        type: 'object',
        required: ['text', 'why_asked', 'source_refs', 'options'],
        additionalProperties: false,
        properties: {
          text: { type: 'string', minLength: 10, maxLength: 300 },
          why_asked: { type: 'string', maxLength: 300 },
          // At least one citation is required (R-QW-2.5).
          source_refs: { type: 'array', minItems: 1, items: { type: 'string' } },
          // Exactly three short, distinct candidate answers. The UI adds a
          // fourth "Write your own answer" choice itself, so the model must
          // NOT return one.
          options: {
            type: 'array',
            minItems: OPTIONS_PER_QUESTION,
            maxItems: OPTIONS_PER_QUESTION,
            items: { type: 'string', minLength: 1, maxLength: MAX_OPTION_LENGTH },
          },
        },
      },
    },
  },
};

// ---------------------------------------------------------------------------
// 2. Input builder
// ---------------------------------------------------------------------------
/**
 * Build the task input from the context stored at startRound.
 *
 * The worker has no user session, so it must only use data saved earlier and
 * must not re-fetch Jira or Confluence (R-QW-2.3). Nothing is fetched here.
 *
 * Untrusted-text handling: the prompt template (questionWriter.v1.js) wraps
 * story, Confluence and bug text with wrapUntrusted() when it builds the user
 * message. This builder only normalises the shape, so the template never sees
 * undefined collections.
 *
 * @param {object} context  Stored context: { story, pages, pastBugs, items? }.
 * @param {object} [risk]   Stored risk result: { level, flags }.
 * @returns {{ context: object, risk: object }}
 */
export function buildQuestionWriterInput(context, risk) {
  const safeContext = context || {};
  return {
    context: {
      story: safeContext.story || {},
      pages: Array.isArray(safeContext.pages) ? safeContext.pages : [],
      pastBugs: Array.isArray(safeContext.pastBugs) ? safeContext.pastBugs : [],
      // Kept so the grounding check can honour an explicit `items` list.
      items: Array.isArray(safeContext.items) ? safeContext.items : [],
    },
    risk: risk || { level: 'UNKNOWN', flags: [] },
  };
}

/**
 * Wrap a raw string as an untrusted block. Exposed so callers that add extra
 * prompt text (for example a PM's regeneration hint) use the same helper and
 * never concatenate customer text into a prompt directly.
 */
export function wrapContextText(label, text) {
  return wrapUntrusted(label, text);
}

// ---------------------------------------------------------------------------
// 3. Grounding check
// ---------------------------------------------------------------------------
/**
 * Collect every source_ref the model is allowed to cite.
 *
 * The design says refs live in `context.items[*].source_ref`. The context that
 * contextService.buildContext() actually stores groups them as `story`,
 * `pages` and `pastBugs`, each with its own `source_ref`, so we accept both
 * layouts. These are exactly the refs the prompt shows the model.
 *
 * @param {object} context
 * @returns {Set<string>}
 */
export function collectSourceRefs(context) {
  const refs = new Set();
  const add = (value) => {
    if (typeof value === 'string' && value.trim() !== '') {
      refs.add(value.trim());
    }
  };
  const ctx = context || {};

  if (ctx.story) {
    // Same fallback the prompt uses: source_ref, then the issue key.
    add(ctx.story.source_ref || ctx.story.key);
  }
  (Array.isArray(ctx.pages) ? ctx.pages : []).forEach((page) => add(page && (page.source_ref || page.pageId)));
  (Array.isArray(ctx.pastBugs) ? ctx.pastBugs : []).forEach((bug) => add(bug && (bug.source_ref || bug.key)));
  (Array.isArray(ctx.items) ? ctx.items : []).forEach((item) => add(item && item.source_ref));
  // The context as a whole also carries the story key.
  add(ctx.source_ref);
  return refs;
}

/**
 * Drop every question that cites a source_ref missing from the context
 * (R-QW-2.6). A question is kept only when ALL of its refs are known: one
 * invented citation makes the whole question untrustworthy.
 *
 * Input is expected to be schema-valid already; we still guard against bad
 * shapes so this function never throws.
 *
 * @param {Array} questions  Model output `data.questions`.
 * @param {object} context   Stored context.
 * @returns {{ kept: Array, dropped: number }}  `dropped` is a count only, so
 *   it is safe to log (no customer text).
 */
export function applyGroundingCheck(questions, context) {
  const allowed = collectSourceRefs(context);
  const list = Array.isArray(questions) ? questions : [];

  const kept = list.filter((question) => {
    const refs = question && Array.isArray(question.source_refs) ? question.source_refs : [];
    return refs.length > 0 && refs.every((ref) => typeof ref === 'string' && allowed.has(ref.trim()));
  });

  return { kept, dropped: list.length - kept.length };
}

// ---------------------------------------------------------------------------
// Gateway task definition
// ---------------------------------------------------------------------------
/**
 * Task fallback used by the gateway when the model is unavailable or invalid.
 *
 * It returns an EMPTY list on purpose: the gateway reports `meta.fallback:
 * true`, and the worker then builds deterministic checklist questions
 * (task 2.2, R-QW-2.7). The empty list is deliberately not schema-valid
 * (fewer than 3 items), so callers must check `meta.fallback` first.
 */
function fallback() {
  return { questions: [] };
}

/** Definition passed to registerTask() in src/ai/gateway.js. */
export const questionWriterTask = {
  name: 'questionWriter',
  prompt: questionWriterV2,
  schema: QUESTION_SCHEMA,
  fallback,
};
