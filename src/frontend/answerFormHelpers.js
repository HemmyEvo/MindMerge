/**
 * Pure helpers for the answer form (task 6.4).
 * No React or Forge imports, so jest can test them in plain Node.
 */
import { MAX_ANSWER_LENGTH } from './constants';

/** Questions sorted by `position` (does not mutate the input). */
export function sortQuestions(questions) {
  return [...(questions || [])].sort((a, b) => (a.position || 0) - (b.position || 0));
}

/**
 * Build the starting text for each question from the viewer's OWN saved
 * answers. When the viewer has several roles, pass `playerId` so only the
 * answers of the chosen role are used.
 *
 * @returns {Object<string,string>} questionId -> text
 */
export function buildInitialTexts(questions, answers, playerId) {
  const texts = {};
  for (const q of questions || []) texts[q.id] = '';
  for (const a of answers || []) {
    if (playerId && a.playerId && a.playerId !== playerId) continue;
    if (a.questionId in texts && typeof a.text === 'string') texts[a.questionId] = a.text;
  }
  return texts;
}

/**
 * Validate the current texts.
 * An answer is valid when its trimmed text is 1..MAX_ANSWER_LENGTH characters.
 *
 * @returns {{ valid: boolean, empty: string[], tooLong: string[] }} question ids per problem
 */
export function validateAnswers(questions, texts, max = MAX_ANSWER_LENGTH) {
  const empty = [];
  const tooLong = [];
  for (const q of questions || []) {
    const len = ((texts && texts[q.id]) || '').trim().length;
    if (len === 0) empty.push(q.id);
    else if (len > max) tooLong.push(q.id);
  }
  return { valid: empty.length === 0 && tooLong.length === 0, empty, tooLong };
}

/** Helper message explaining why submit is disabled, or null when it is allowed. */
export function describeValidation(validation) {
  if (validation.valid) return null;
  const parts = [];
  if (validation.empty.length > 0) parts.push('Answer every question before submitting.');
  if (validation.tooLong.length > 0) parts.push(`Keep each answer under ${MAX_ANSWER_LENGTH} characters.`);
  return parts.join(' ');
}

/**
 * Which questions need to be sent? Those whose trimmed text is non-empty and
 * differs from what is already saved (or that failed last time).
 *
 * @param {Array} questions
 * @param {Object} texts       Current text per question id.
 * @param {Object} savedTexts  Last saved text per question id.
 * @returns {string[]} question ids, in question order
 */
export function changedQuestionIds(questions, texts, savedTexts) {
  const ids = [];
  for (const q of questions || []) {
    const now = ((texts && texts[q.id]) || '').trim();
    const before = ((savedTexts && savedTexts[q.id]) || '').trim();
    if (now && now !== before) ids.push(q.id);
  }
  return ids;
}

/**
 * Build the `submitAnswer` payload. The resolver needs `roundId`; the caller's
 * identity is never included (the server reads it from the Forge context).
 * `playerRole` is added only when the viewer holds several roles.
 */
export function buildSubmitPayload({ roundId, questionId, text, playerRole, needsRole }) {
  const payload = { roundId, questionId, text: (text || '').trim() };
  if (needsRole) payload.playerRole = playerRole;
  return payload;
}

/**
 * Format the time left until `timerEndsAt` for display.
 *
 * @param {string|null} timerEndsAt ISO timestamp, or null for "no timer".
 * @param {number} nowMs            Current time in ms (passed in for testing).
 * @returns {string|null} e.g. '12m 05s left', '45s left', 'Time is up', or null
 */
export function formatRemaining(timerEndsAt, nowMs) {
  if (!timerEndsAt) return null;
  const end = new Date(timerEndsAt).getTime();
  if (Number.isNaN(end)) return null;
  const secs = Math.floor((end - nowMs) / 1000);
  if (secs <= 0) return 'Time is up';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${h}h ${pad(m)}m left`;
  if (m > 0) return `${m}m ${pad(s)}s left`;
  return `${s}s left`;
}

/** Turn a source ref (string or object) into short display text. */
export function sourceRefLabel(ref) {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return ref.title || ref.key || ref.id || ref.url || '';
}
