/**
 * Deterministic persona answers for the dev-only simulated teammates
 * (R-RE-7.5, R-RE-7.6).
 *
 * Why: the PM needs repeatable DIFFERENT outcomes to test the reveal and
 * override flow without real teammates and without any AI call. This module
 * is pure: no I/O, no clock, no randomness. A stable hash of
 * `${question.id}|${role}` picks one fixed template, so reruns give the same
 * answers.
 *
 * Each role has several template variants, but every variant of a role stays
 * in the same outcome class, so DEV and QA always disagree:
 *   DEV -> LITERAL (do the minimal literal behaviour)
 *   QA  -> BLOCK   (strict error handling, change nothing)
 *   AI  -> PARTIAL (common convention: partially apply and notify)
 * Question text is only woven in as a short safe snippet; it never affects
 * which template (or outcome class) is chosen.
 */
import { AppError, ErrorCodes } from '../lib/errors';

export const PERSONA_ROLES = Object.freeze(['DEV', 'QA', 'AI']);

/** Max answer length accepted by the round engine. */
const MAX_ANSWER_LENGTH = 2000;
/** How much of the question text we quote. */
const SNIPPET_LENGTH = 60;

// `{q}` is replaced with the sanitised snippet. Templates are fixed strings.
const TEMPLATES = Object.freeze({
  DEV: [
    'Do the minimal literal behaviour: for "{q}" the action succeeds and nothing else changes.',
    'Do the minimal literal behaviour: read "{q}" exactly as written, the action succeeds and nothing else changes.',
    'Do the minimal literal behaviour: for "{q}" just perform the action as stated and nothing else changes.',
    'Do the minimal literal behaviour: "{q}" is handled by the literal wording only, the action succeeds and nothing else changes.',
  ],
  QA: [
    'Block it: for "{q}" show a clear error, change nothing, and log the attempt.',
    'Block it: "{q}" must be rejected with a clear error, change nothing, and log the attempt.',
    'Block it: for "{q}" be strict, show a clear error, change nothing, and log the attempt.',
    'Block it: if "{q}" happens, refuse with a clear error, leave all data unchanged, and log the attempt.',
  ],
  AI: [
    'Follow the most common convention: for "{q}" partially apply and notify the user.',
    'Follow the most common convention: "{q}" is partially applied and the user is notified.',
    'Follow the most common convention: for "{q}" apply what is valid, skip the rest, and notify the user.',
    'Follow the most common convention: "{q}" gets a partial result plus a notification to the user.',
  ],
});

/**
 * Documented outcome class of an answer produced by this module:
 *   'LITERAL' - minimal literal behaviour (DEV persona)
 *   'BLOCK'   - strict rejection (QA persona)
 *   'PARTIAL' - partial apply and notify (AI persona)
 * Returns null for text that did not come from a persona template.
 * Classification uses the fixed template prefix, never the question snippet.
 */
export function outcomeClass(answerText) {
  if (typeof answerText !== 'string') return null;
  if (answerText.startsWith('Do the minimal literal behaviour:')) return 'LITERAL';
  if (answerText.startsWith('Block it:')) return 'BLOCK';
  if (answerText.startsWith('Follow the most common convention:')) return 'PARTIAL';
  return null;
}

/** FNV-1a 32-bit hash: small, stable, and dependency free. */
function fnv1a(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    // 32-bit multiply by the FNV prime (16777619) using shifts to avoid overflow.
    hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
  }
  return hash >>> 0;
}

/** Short, single-line, markup-free quote of the question text. */
function snippetOf(text) {
  const raw = typeof text === 'string' ? text : '';
  const cleaned = raw
    .replace(/<[^>]*>/g, ' ') // strip HTML-like tags
    .replace(/[<>{}"`\\]/g, ' ') // drop characters that could look like markup or break templates
    .replace(/\s+/g, ' ') // collapse whitespace and newlines
    .trim();
  // Array.from keeps surrogate pairs intact when cutting.
  const cut = Array.from(cleaned).slice(0, SNIPPET_LENGTH).join('').trim();
  return cut || 'this scenario';
}

/**
 * Builds one persona answer.
 * @param {{ role: 'DEV'|'QA'|'AI', question: { id: string, text?: string } }} args
 * @returns {string}
 */
export function personaAnswer({ role, question } = {}) {
  if (!PERSONA_ROLES.includes(role)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'Unknown persona role.');
  }
  const id = question && question.id !== undefined ? String(question.id) : '';
  const variants = TEMPLATES[role];
  const template = variants[fnv1a(`${id}|${role}`) % variants.length];
  const answer = template.replace('{q}', () => snippetOf(question && question.text));
  return answer.length > MAX_ANSWER_LENGTH ? answer.slice(0, MAX_ANSWER_LENGTH) : answer;
}

/**
 * Persona answers for a list of questions: { [questionId]: text }.
 */
export function personaAnswersFor(questions, role) {
  if (!PERSONA_ROLES.includes(role)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'Unknown persona role.');
  }
  const result = {};
  (Array.isArray(questions) ? questions : []).forEach((question) => {
    result[question.id] = personaAnswer({ role, question });
  });
  return result;
}
