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
  MAX_OPTION_LENGTH,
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
 * Build exactly 3 deterministic checklist questions, each with 3 suggested
 * answers (`options`), the same shape the AI must return.
 *
 * Candidate questions (in this order):
 *   - Empty state            - always
 *   - Permission denied      - always
 *   - Boundary value         - always
 *   - Failure / retry        - always
 *   - ONE risk-driven extra  - only when a risk flag or acceptance criterion
 *                              gives us something specific to ask. Chosen by
 *                              fixed priority: missing AC, past bugs, vague
 *                              wording, then the first acceptance criterion.
 *
 * Final pick: when a risk-driven extra exists it goes FIRST (it is the most
 * story-specific question), followed by the first two always-on questions.
 * Otherwise the first three always-on questions are used.
 *
 * @param {object} context  Stored context: { story, pages, pastBugs, items?, source_ref? }.
 * @param {object} [risk]   Stored risk result: { level, flags: [{ code, detail }] }.
 * @returns {Array<{ text: string, why_asked: string, source_refs: string[], options: string[], origin: 'CHECKLIST' }>}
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

  // Small helper so every question gets the same shape and origin.
  const make = (text, whyAsked, options, refs = [primaryRef]) => ({
    text: truncate(text, TEXT_MAX),
    why_asked: truncate(whyAsked, WHY_MAX),
    source_refs: refs,
    options: options.map((option) => truncate(option, MAX_OPTION_LENGTH)),
    origin: CHECKLIST_ORIGIN,
  });

  // --- Always-on questions ------------------------------------------------
  const fixed = [
    make(
      'What happens if the user opens this feature when there is no data yet (an empty state)?',
      'Stories rarely describe the empty case, so each role may picture something different.',
      [
        'Show a helpful empty-state message that explains what to do next.',
        'Show an empty screen or list with no message.',
        'Hide or disable the feature until there is data.',
      ],
    ),
    make(
      'What happens if a user without the required permission tries to use this feature?',
      'Permission failures are easy to forget and often handled differently by each role.',
      [
        'Hide the feature completely from users without permission.',
        'Show the feature but block the action with a clear permission error.',
        'Show the feature read-only, so they can view but not change anything.',
      ],
    ),
    make(
      'What happens if a value is exactly at, or just beyond, the allowed limit (for example 0, the maximum, or one more than the maximum)?',
      'Boundary values are a common source of off-by-one disagreements between dev and QA.',
      [
        'Accept the exact limit and reject anything beyond it with a clear message.',
        'Reject the exact limit too, because the limit is exclusive.',
        'Accept any value and silently cap it at the limit.',
      ],
    ),
    make(
      'What happens if the action fails part way through (for example a timeout) and the user retries it?',
      'Failure and retry behavior is usually unspecified and decides whether data is duplicated or lost.',
      [
        'Nothing is saved, so the retry starts again from scratch.',
        'Partial changes are kept and the retry completes the rest without duplicates.',
        'The system retries automatically and only tells the user if it keeps failing.',
      ],
    ),
  ];

  // --- One risk-driven extra question (fixed priority) ---------------------
  const bugFlag = findFlag(risk, FLAG_PAST_BUGS);
  const bugKeys = knownBugKeys(bugFlag, allowedRefs);
  const criterion = firstCriterion(story);
  let extra = null;

  if (findFlag(risk, FLAG_MISSING_AC)) {
    extra = make(
      'What happens if the user submits no valid input at all, given that this story has no acceptance criteria?',
      'The story has no acceptance criteria, so the expected behavior is not written down anywhere.',
      [
        'Block the submission and show which fields are invalid.',
        'Accept the submission and fill in default values.',
        'Ignore the submission without telling the user.',
      ],
    );
  } else if (bugKeys.length > 0) {
    // Cite the story AND the related bugs (only bugs present in the context).
    extra = make(
      'What happens if the same situation that caused an earlier bug in this area happens again with this change?',
      'Related bugs were found in the same component, so past problems may repeat.',
      [
        'The earlier fix already covers it, so behavior stays correct.',
        'The bug can come back, so this change needs a regression test for it.',
        'This change replaces the old code, so the earlier fix must be re-applied.',
      ],
      [primaryRef, ...bugKeys.filter((key) => key !== primaryRef)],
    );
  } else if (findFlag(risk, FLAG_VAGUE)) {
    extra = make(
      'What happens if two people read the vague wording in this story differently and each builds what they understood?',
      'The story uses vague words that can hide different assumptions.',
      [
        'The team agrees on one measurable definition before building starts.',
        "The developer's reading is used and QA tests against it.",
        'The PM decides which reading is right when reviewing the finished work.',
      ],
    );
  } else if (criterion) {
    extra = make(
      `What happens if the first acceptance criterion ("${truncate(criterion, AC_QUOTE_MAX)}") is only partly met?`,
      'Partial success of a stated criterion is rarely discussed and is often ambiguous.',
      [
        'The story is not done until the criterion is fully met.',
        'The story is accepted and the gap is logged as a follow-up.',
        'The story is accepted as long as the main path works.',
      ],
    );
  }

  const questions = extra ? [extra, ...fixed] : fixed;

  // Safety net: the construction above already meets the schema, but this
  // guard makes sure a future edit cannot emit questions the rest of the
  // system would reject (too short, or more than the maximum).
  const valid = questions.filter((q) => q.text.length >= TEXT_MIN).slice(0, MAX_QUESTIONS);
  return valid.length >= MIN_QUESTIONS ? valid : [];
}
