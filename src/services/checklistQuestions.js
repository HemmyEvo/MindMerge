// Deterministic checklist question fallback (R-QW-2.7).
//
// Used by the question generation worker when the AI path cannot give us at
// least 3 valid questions: the gateway returned its fallback, the model's
// output was invalid, or the grounding check dropped too many questions.
//
// Why this exists: a PM must always be able to start a round, even when the
// LLM is disabled or misbehaving. These questions are plain on purpose, but
// they still probe the gaps that most often hide a silent assumption (empty
// data, permissions, limits, failures).
//
// Rules this file follows:
//   - Pure and deterministic: no randomness, no AI, no Date, no I/O. The same
//     (context, risk) always yields exactly the same questions in the same
//     order, so retries of the queue worker are safe (idempotent).
//   - Every question is "What happens if ..." and fits the same text and
//     why_asked limits as the AI schema (we read them from QUESTION_SCHEMA so
//     there is a single source of truth).
//   - Every question cites at least one source_ref that really exists in the
//     stored context (the story key first), so it also passes the grounding
//     check in src/ai/tasks/questionWriter.js.
//   - No Forge or storage imports, so it is trivial to unit test.

import {
  MIN_QUESTIONS,
  MAX_QUESTIONS,
  QUESTION_SCHEMA,
  collectSourceRefs,
} from '../ai/tasks/questionWriter.js';

// Length limits come straight from the schema the AI output must satisfy.
const itemProps = QUESTION_SCHEMA.properties.questions.items.properties;
const TEXT_MIN = itemProps.text.minLength;
const TEXT_MAX = itemProps.text.maxLength;
const WHY_MAX = itemProps.why_asked.maxLength;

// Marks where a question came from so the UI can show a fallback notice
// (R-QW-2.8, R-QW-3.5).
export const CHECKLIST_ORIGIN = 'CHECKLIST';

// Risk flag codes. Plain strings (instead of importing riskService) so this
// file stays dependency-light; they must match RiskFlag in riskService.js.
const FLAG_MISSING_AC = 'MISSING_ACCEPTANCE_CRITERIA';
const FLAG_PAST_BUGS = 'PAST_BUGS_IN_COMPONENT';
const FLAG_VAGUE = 'VAGUE_WORDS';

// How much acceptance-criteria text we quote inside a question. Kept short so
// the final text always stays under TEXT_MAX.
const AC_QUOTE_MAX = 120;

/** Collapse whitespace and cut to `max` characters, adding "..." only if cut. */
function truncate(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, max - 3).trimEnd()}...`;
}

/** First non-empty line of the acceptance criteria, or '' when there is none. */
function firstCriterion(story) {
  const lines = String(story.acceptanceCriteria || '')
    .split(/\r?\n/)
    // Remove list bullets / numbering such as "- ", "* ", "1. " from the start.
    .map((line) => line.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  return lines.length > 0 ? lines[0] : '';
}

/** Returns the risk flag with this code, or undefined. */
function findFlag(risk, code) {
  const flags = risk && Array.isArray(risk.flags) ? risk.flags : [];
  return flags.find((flag) => flag && flag.code === code);
}

/** Bug keys from the PAST_BUGS flag that actually exist in the stored context. */
function knownBugKeys(flag, allowedRefs) {
  const keys = flag && flag.detail && Array.isArray(flag.detail.bugKeys) ? flag.detail.bugKeys : [];
  // Only keep refs the grounding check will accept; never cite invented keys.
  return keys.filter((key) => typeof key === 'string' && allowedRefs.has(key));
}

/**
 * Build 3 to 5 deterministic checklist questions.
 *
 * Layout (always in this order):
 *   1. Empty state            - always
 *   2. Permission denied      - always
 *   3. Boundary value         - always
 *   4. Failure / retry        - always
 *   5. ONE risk-driven extra  - only when a risk flag or acceptance criterion
 *                               gives us something specific to ask. Chosen by
 *                               fixed priority: missing AC, past bugs, vague
 *                               wording, then the first acceptance criterion.
 *
 * Four fixed questions plus at most one extra stays inside the 3 to 5 range.
 *
 * @param {object} context  Stored context: { story, pages, pastBugs, items?, source_ref? }.
 * @param {object} [risk]   Stored risk result: { level, flags: [{ code, detail }] }.
 * @returns {Array<{ text: string, why_asked: string, source_refs: string[], origin: 'CHECKLIST' }>}
 *   Returns [] only when the context has no source_ref at all (we refuse to
 *   emit an uncited question); a real round always has the story key.
 */
export function checklistQuestions(context, risk) {
  const ctx = context || {};
  const story = ctx.story || {};
  const allowedRefs = collectSourceRefs(ctx);

  // The story key is the primary citation. Fall back to any known ref so a
  // slightly odd context still produces grounded questions.
  const storyRef = String(story.source_ref || story.key || ctx.source_ref || '').trim();
  const primaryRef = allowedRefs.has(storyRef) ? storyRef : [...allowedRefs][0];
  if (!primaryRef) return [];

  const questions = [];

  // Small helper so every question gets the same shape and origin.
  const add = (text, whyAsked, refs = [primaryRef]) => {
    questions.push({
      text: truncate(text, TEXT_MAX),
      why_asked: truncate(whyAsked, WHY_MAX),
      source_refs: refs,
      origin: CHECKLIST_ORIGIN,
    });
  };

  // --- Always-on questions ------------------------------------------------
  add(
    'What happens if the user opens this feature when there is no data yet (an empty state)?',
    'Stories rarely describe the empty case, so each role may picture something different.',
  );
  add(
    'What happens if a user without the required permission tries to use this feature?',
    'Permission failures are easy to forget and often handled differently by each role.',
  );
  add(
    'What happens if a value is exactly at, or just beyond, the allowed limit (for example 0, the maximum, or one more than the maximum)?',
    'Boundary values are a common source of off-by-one disagreements between dev and QA.',
  );
  add(
    'What happens if the action fails part way through (for example a timeout) and the user retries it?',
    'Failure and retry behavior is usually unspecified and decides whether data is duplicated or lost.',
  );

  // --- One risk-driven extra question (fixed priority) ---------------------
  const bugFlag = findFlag(risk, FLAG_PAST_BUGS);
  const bugKeys = knownBugKeys(bugFlag, allowedRefs);
  const criterion = firstCriterion(story);

  if (findFlag(risk, FLAG_MISSING_AC)) {
    add(
      'What happens if the user submits no valid input at all, given that this story has no acceptance criteria?',
      'The story has no acceptance criteria, so the expected behavior is not written down anywhere.',
    );
  } else if (bugKeys.length > 0) {
    // Cite the story AND the related bugs (only bugs present in the context).
    add(
      'What happens if the same situation that caused an earlier bug in this area happens again with this change?',
      'Related bugs were found in the same component, so past problems may repeat.',
      [primaryRef, ...bugKeys.filter((key) => key !== primaryRef)],
    );
  } else if (findFlag(risk, FLAG_VAGUE)) {
    add(
      'What happens if two people read the vague wording in this story differently and each builds what they understood?',
      'The story uses vague words that can hide different assumptions.',
    );
  } else if (criterion) {
    add(
      `What happens if the first acceptance criterion ("${truncate(criterion, AC_QUOTE_MAX)}") is only partly met?`,
      'Partial success of a stated criterion is rarely discussed and is often ambiguous.',
    );
  }

  // Safety net: the construction above already meets the schema, but this
  // guard makes sure a future edit cannot emit questions the rest of the
  // system would reject (too short, or more than the maximum).
  const valid = questions.filter((q) => q.text.length >= TEXT_MIN).slice(0, MAX_QUESTIONS);
  return valid.length >= MIN_QUESTIONS ? valid : [];
}
