/**
 * Pure helper for the Approve button (task 4.6, R-QW-3.3, R-QW-3.8).
 *
 * No React or Forge imports, so jest can test it. The server
 * (questionService.approveQuestions) is the real enforcer and returns the
 * same kind of reasons; these pre-checks only give the PM fast feedback and
 * keep the button disabled until the basics are met.
 */
import { MIN_QUESTIONS, MAX_QUESTIONS, MIN_QUESTION_LENGTH, MAX_QUESTION_LENGTH } from './constants';

/**
 * Lists every reason the round cannot be approved yet.
 *
 * @param {object} state getRoundState result: `questions[]` ({ position, text })
 *                       and `players[]` ({ role }; account ids are never sent).
 * @returns {string[]} reasons; empty when approval can be attempted.
 */
export function approvalReasons(state) {
  const questions = state && Array.isArray(state.questions) ? state.questions : [];
  const players = state && Array.isArray(state.players) ? state.players : [];
  const reasons = [];

  if (questions.length < MIN_QUESTIONS || questions.length > MAX_QUESTIONS) {
    reasons.push(`An alignment needs ${MIN_QUESTIONS} to ${MAX_QUESTIONS} questions (it has ${questions.length}).`);
  }

  questions.forEach((q, index) => {
    const length = typeof q.text === 'string' ? q.text.trim().length : 0;
    if (length < MIN_QUESTION_LENGTH || length > MAX_QUESTION_LENGTH) {
      reasons.push(`Question ${q.position || index + 1} must be between ${MIN_QUESTION_LENGTH} and ${MAX_QUESTION_LENGTH} characters.`);
    }
  });

  // The PM player always exists; we need someone else to answer.
  if (!players.some((p) => p && p.role !== 'PM')) {
    reasons.push('Invite at least one player besides yourself.');
  }

  return reasons;
}
