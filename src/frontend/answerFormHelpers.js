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

// ---------------------------------------------------------------------------
// Suggested answers ("options") + "Write your own answer"
// ---------------------------------------------------------------------------
// Each generated question carries up to 3 suggested answers. The form shows
// them as radio choices plus a 4th choice, "Write your own answer", which
// reveals a text box. Whatever the player picks, the answer that is SAVED is
// always plain text (the option's text, or what they typed), so the server,
// the comparison engine and the MCP tools need no changes.
//
// A choice value is the option's index as a string ('0', '1', '2') or
// CUSTOM_ANSWER_CHOICE. An empty string means "nothing picked yet".

/** Radio value of the "Write your own answer" choice. */
export const CUSTOM_ANSWER_CHOICE = '__custom__';

/** Label of the "Write your own answer" choice. */
export const CUSTOM_ANSWER_LABEL = 'Write your own answer';

/**
 * The question's suggested answers: trimmed, non-empty strings only.
 * Returns [] for older questions or PM-added ones, which have no options; the
 * form then shows just the free-text box (the old behaviour).
 */
export function questionOptions(question) {
  const list = question && Array.isArray(question.options) ? question.options : [];
  return list.filter((o) => typeof o === 'string' && o.trim() !== '').map((o) => o.trim());
}

/** Simple deterministic 32-bit FNV-1a hash for seeded option ordering (B3). */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Returns `questionOptions(question)` in a deterministic, per-viewer order
 * seeded by `(seed, question.id)`, so different teammates see the choices in
 * different orders and nobody is nudged toward the first choice.
 */
export function seededOptions(question, seed = '') {
  const opts = questionOptions(question);
  if (opts.length <= 1 || !seed) return opts;
  const qid = (question && question.id) || '';
  return opts
    .map((text, index) => ({ text, rank: hashString(`${seed}:${qid}:${index}:${text}`) }))
    .sort((a, b) => a.rank - b.rank)
    .map((item) => item.text);
}

/**
 * Work out which choice should start selected for each question, based on
 * the starting texts (the viewer's saved answers):
 *   - text equals one of the options -> that option
 *   - any other non-empty text      -> "Write your own answer"
 *   - empty                         -> nothing selected
 * Questions without options are always treated as "write your own".
 *
 * @returns {Object<string,string>} questionId -> choice value
 */
export function buildInitialChoices(questions, texts, seed = '') {
  const choices = {};
  for (const q of questions || []) {
    const options = seededOptions(q, seed);
    const text = ((texts && texts[q.id]) || '').trim();
    if (options.length === 0) {
      choices[q.id] = CUSTOM_ANSWER_CHOICE;
      continue;
    }
    const index = options.indexOf(text);
    if (index >= 0) choices[q.id] = String(index);
    else choices[q.id] = text ? CUSTOM_ANSWER_CHOICE : '';
  }
  return choices;
}

/**
 * Apply a radio click. Returns the new `texts` and `choices` objects (the
 * inputs are not mutated, so they can go straight into React state).
 *
 * Picking an option copies its text into the answer. Picking "Write your own
 * answer" restores whatever the player had typed before (`drafts`), or an
 * empty box, so flipping between choices never loses typed text.
 *
 * @param {object} args
 * @param {object} args.texts     questionId -> answer text
 * @param {object} args.choices   questionId -> choice value
 * @param {object} [args.drafts]  questionId -> last custom text typed
 * @param {object} args.question  the question being answered
 * @param {string} args.value     the clicked radio value
 * @returns {{ texts: object, choices: object }}
 */
export function selectAnswerChoice({ texts, choices, drafts, question, value, seed = '' }) {
  const id = question.id;
  const nextChoices = { ...choices, [id]: value };
  if (value === CUSTOM_ANSWER_CHOICE) {
    return { texts: { ...texts, [id]: (drafts && drafts[id]) || '' }, choices: nextChoices };
  }
  const option = seededOptions(question, seed)[Number(value)];
  return { texts: { ...texts, [id]: option || '' }, choices: nextChoices };
}

/**
 * Starting custom drafts: the saved text of every question whose saved answer
 * is NOT one of its options, so the text box shows it again after a reload.
 */
export function buildInitialDrafts(questions, texts, choices) {
  const drafts = {};
  for (const q of questions || []) {
    if (choices && choices[q.id] === CUSTOM_ANSWER_CHOICE) drafts[q.id] = (texts && texts[q.id]) || '';
  }
  return drafts;
}
