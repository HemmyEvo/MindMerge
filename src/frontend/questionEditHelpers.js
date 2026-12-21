/**
 * Pure helpers for the PM question controls (task 4.2): validation and the
 * enable/disable rules. No React or Forge imports, so jest can test them.
 *
 * The server (questionService) is the real enforcer. These checks only give
 * the PM fast feedback before a round trip.
 */
import {
  MIN_QUESTION_LENGTH,
  MAX_QUESTION_LENGTH,
  MAX_WHY_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MIN_QUESTIONS,
  MAX_QUESTIONS,
  MAX_REGENERATIONS,
} from './constants';

/**
 * Validates question text the way the server does (trimmed length 10 to 300).
 * @returns {string|null} an error message, or null when valid.
 */
export function validateQuestionText(text) {
  const length = typeof text === 'string' ? text.trim().length : 0;
  if (length < MIN_QUESTION_LENGTH || length > MAX_QUESTION_LENGTH) {
    return `A question must be between ${MIN_QUESTION_LENGTH} and ${MAX_QUESTION_LENGTH} characters (now ${length}).`;
  }
  return null;
}

/** Validates the optional "why we ask" text (empty is fine). */
export function validateWhyAsked(text) {
  const length = typeof text === 'string' ? text.trim().length : 0;
  if (length > MAX_WHY_LENGTH) {
    return `"Why we ask" can be at most ${MAX_WHY_LENGTH} characters (now ${length}).`;
  }
  return null;
}

/** Validates optional answer choices (each non-empty item up to MAX_OPTION_LENGTH, max MAX_OPTIONS). */
export function validateOptions(options) {
  if (!Array.isArray(options)) return null;
  const nonEmpty = options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean);
  if (nonEmpty.length > MAX_OPTIONS) {
    return `A question can have at most ${MAX_OPTIONS} answer choices.`;
  }
  const tooLong = nonEmpty.find((o) => o.length > MAX_OPTION_LENGTH);
  if (tooLong) {
    return `Each answer choice can be at most ${MAX_OPTION_LENGTH} characters.`;
  }
  return null;
}

/** Number of questions in the state (0 when missing). */
export function questionCount(state) {
  return state && Array.isArray(state.questions) ? state.questions.length : 0;
}

/**
 * Remove is allowed only while more than the minimum remain (R-QW-3.3).
 * @returns {{ allowed: boolean, reason: string|null }}
 */
export function removeRule(count) {
  if (count <= MIN_QUESTIONS) {
    return { allowed: false, reason: `An alignment needs at least ${MIN_QUESTIONS} questions, so this one cannot be removed.` };
  }
  return { allowed: true, reason: null };
}

/** Add is allowed only while fewer than the maximum exist. */
export function addRule(count) {
  if (count >= MAX_QUESTIONS) {
    return { allowed: false, reason: `An alignment can have at most ${MAX_QUESTIONS} questions.` };
  }
  return { allowed: true, reason: null };
}

/**
 * Regenerations left. Uses the server's `regenerationsLeft` (PM only) and
 * falls back to the maximum when it is missing, so the server still decides.
 */
export function regenerationsLeft(state) {
  const value = state && state.regenerationsLeft;
  if (Number.isInteger(value)) return Math.min(MAX_REGENERATIONS, Math.max(0, value));
  return MAX_REGENERATIONS;
}

/** Regenerate is allowed while any regeneration is left. */
export function regenerateRule(state) {
  const left = regenerationsLeft(state);
  if (left <= 0) {
    return { allowed: false, left, reason: 'No regenerations left. Edit the current questions instead.' };
  }
  return { allowed: true, left, reason: null };
}
