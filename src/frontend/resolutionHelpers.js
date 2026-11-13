/**
 * Pure helpers for the PM resolution screen (comparison-engine task 5.6,
 * R-CE-4.2, R-CE-4.6, R-CE-4.7).
 *
 * No React or Forge imports on purpose, so jest can test them in plain Node.
 * Display and validation rules live here; ResolutionView.jsx only lays things out.
 *
 * Privacy note: this file only handles data the server already sent. After the
 * reveal `state.answers` holds every player's answer ({ id, questionId,
 * playerId, text }); the server never sends answers earlier (R-RE-4.6).
 */
import {
  MAX_ANSWER_LENGTH,
  MAX_EXAMPLES,
  MAX_GIVEN_LENGTH,
  MAX_THEN_LENGTH,
  MAX_WHEN_LENGTH,
} from './constants';
import { roleLabel } from './playerInviteHelpers';

/** Radio value of the "Write my own" option. Never a real answer id (those contain ":"). */
export const CUSTOM_CHOICE = '__custom__';

/** Longest answer label shown next to a radio button (long answers are cut with "..."). */
const MAX_OPTION_LABEL_LENGTH = 300;

/** Questions sorted by `position` (does not mutate the input). */
export function sortQuestions(questions) {
  return [...(questions || [])].sort((a, b) => (a.position || 0) - (b.position || 0));
}

// ---------------------------------------------------------------------------
// Decisions (R-CE-4.2)
// ---------------------------------------------------------------------------

/** Cuts long text for a radio label. The full text is still saved server side. */
function shortLabel(text) {
  const clean = String(text || '').trim();
  return clean.length > MAX_OPTION_LABEL_LENGTH ? `${clean.slice(0, MAX_OPTION_LABEL_LENGTH - 3)}...` : clean;
}

/**
 * Radio options for one question: its answers (label "<Role>: <text>", value =
 * answer id) plus the "Write my own" option.
 *
 * The role comes from `state.players` (playerId -> role). It is only a label:
 * no account id is used, so nothing identifying is added. When a player cannot
 * be found the label is the answer text alone.
 */
export function answerOptions(state, questionId) {
  const players = new Map(((state && state.players) || []).map((p) => [p.playerId, p]));
  const options = ((state && state.answers) || [])
    .filter((a) => a && a.questionId === questionId && typeof a.text === 'string' && a.text.trim() !== '')
    .map((a) => {
      const player = players.get(a.playerId);
      const prefix = player && player.role ? `${roleLabel(player.role)}: ` : '';
      return { name: `answer-${questionId}`, value: a.id, label: `${prefix}${shortLabel(a.text)}` };
    });
  options.push({ name: `answer-${questionId}`, value: CUSTOM_CHOICE, label: 'Write my own' });
  return options;
}

/**
 * Starting form values from the PM's saved decisions (`state.decisions`), so a
 * page refresh does not lose them. Shape: { [questionId]: { choice, customText } }.
 *
 * - saved with an answer id that still exists -> that radio is selected
 * - saved with only custom text               -> "Write my own" + the text
 * - nothing saved                             -> no choice yet
 */
export function initialForm(state) {
  const form = {};
  const questions = (state && state.questions) || [];
  const saved = new Map(((state && state.decisions) || []).map((d) => [d.questionId, d]));
  questions.forEach((q) => {
    const d = saved.get(q.id);
    const ids = new Set(answerOptions(state, q.id).map((o) => o.value));
    if (d && d.chosenAnswerId && ids.has(d.chosenAnswerId)) {
      form[q.id] = { choice: d.chosenAnswerId, customText: '' };
    } else if (d && typeof d.customText === 'string' && d.customText !== '') {
      form[q.id] = { choice: CUSTOM_CHOICE, customText: d.customText };
    } else {
      form[q.id] = { choice: '', customText: '' };
    }
  });
  return form;
}

/**
 * Checks the form before sending (the server checks again).
 * @returns {{ valid: boolean, missing: string[], empty: string[], tooLong: string[] }}
 *   question ids per problem: no choice, empty own text, own text too long.
 */
export function validateDecisions(questions, form, max = MAX_ANSWER_LENGTH) {
  const missing = [];
  const empty = [];
  const tooLong = [];
  (questions || []).forEach((q) => {
    const entry = (form && form[q.id]) || { choice: '', customText: '' };
    if (!entry.choice) {
      missing.push(q.id);
    } else if (entry.choice === CUSTOM_CHOICE) {
      const length = String(entry.customText || '').trim().length;
      if (length === 0) empty.push(q.id);
      else if (length > max) tooLong.push(q.id);
    }
  });
  return { valid: missing.length + empty.length + tooLong.length === 0, missing, empty, tooLong };
}

/** One sentence for the PM that explains what to fix. Empty string when valid. */
export function validationMessage(validation) {
  const parts = [];
  if (validation.missing.length > 0) parts.push('Choose an answer or write your own for every question.');
  if (validation.empty.length > 0) parts.push('Your own text cannot be empty.');
  if (validation.tooLong.length > 0) parts.push(`Keep your own text under ${MAX_ANSWER_LENGTH} characters.`);
  return parts.join(' ');
}

/**
 * Payload for the `saveDecisions` resolver: one entry per question, either
 * { questionId, chosenAnswerId } or { questionId, customText } (never both,
 * the server rejects that). Call only after validateDecisions says valid.
 */
export function buildDecisions(questions, form) {
  return (questions || []).map((q) => {
    const entry = (form && form[q.id]) || { choice: '', customText: '' };
    return entry.choice === CUSTOM_CHOICE
      ? { questionId: q.id, customText: String(entry.customText || '').trim() }
      : { questionId: q.id, chosenAnswerId: entry.choice };
  });
}

/** "12 / 2000 characters" counter text (trimmed length, like the server). */
export function counterText(text, max) {
  return `${String(text || '').trim().length} / ${max} characters`;
}

// ---------------------------------------------------------------------------
// Drafting state and controls (R-CE-4.3, R-CE-4.6, R-CE-4.7)
// ---------------------------------------------------------------------------

/** 'NONE' | 'QUEUED' | 'ENQUEUE_FAILED' | 'READY' (anything else counts as NONE). */
export function draftingMode(state) {
  const value = state && state.drafting ? state.drafting.state : null;
  return ['QUEUED', 'ENQUEUE_FAILED', 'READY'].includes(value) ? value : 'NONE';
}

/**
 * Which controls to show. Players (non-PM) get none: the server rejects every
 * resolution call from them (R-CE-4.7), so the buttons are simply not drawn.
 *
 * - decisionForm:   radios + "Save decisions" (PM, round RESOLVING)
 * - spinner:        drafting job is queued
 * - tryAgain:       the job could not be queued (saving again re-queues it)
 * - examplesEditable: Save/Remove/Add buttons (PM, RESOLVING, job not queued)
 */
export function resolutionControls(state) {
  const status = state && state.round ? state.round.status : null;
  const isPm = Boolean(state && state.isPm);
  const resolving = status === 'RESOLVING';
  const mode = draftingMode(state);
  return {
    decisionForm: isPm && resolving,
    spinner: mode === 'QUEUED',
    tryAgain: isPm && resolving && mode === 'ENQUEUE_FAILED',
    examplesEditable: isPm && resolving && mode !== 'QUEUED',
    mode,
  };
}

// ---------------------------------------------------------------------------
// Examples (R-CE-4.4 to R-CE-4.6)
// ---------------------------------------------------------------------------

/** Origin -> Lozenge text and appearance. Unknown origins are shown as they are. */
export function originLabel(origin) {
  switch (origin) {
    case 'AI':
      return { text: 'AI', appearance: 'new' };
    case 'TEMPLATE':
      return { text: 'Template', appearance: 'moved' };
    case 'PM':
      return { text: 'PM', appearance: 'success' };
    default:
      return { text: String(origin || 'Unknown'), appearance: 'default' };
  }
}

/** True when the drafted examples came from the built-in template, not from AI (R-CE-4.5). */
export function showTemplateNotice(state) {
  return Boolean(state && state.drafting && state.drafting.origin === 'TEMPLATE');
}

/** Examples of one question, in the order the server sent them. */
export function examplesFor(examples, questionId) {
  return (examples || []).filter((e) => e.questionId === questionId);
}

/** Per-field limits, shared by the validator and the character counters. */
export const EXAMPLE_LIMITS = Object.freeze({
  given: MAX_GIVEN_LENGTH,
  when: MAX_WHEN_LENGTH,
  then: MAX_THEN_LENGTH,
});

/**
 * Checks the three fields of one example (trimmed, non-empty, within limits).
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateExampleDraft(draft) {
  const errors = [];
  [['given', 'Given'], ['when', 'When'], ['then', 'Then']].forEach(([key, label]) => {
    const length = String((draft && draft[key]) || '').trim().length;
    if (length === 0) errors.push(`${label} cannot be empty.`);
    else if (length > EXAMPLE_LIMITS[key]) errors.push(`${label} can be at most ${EXAMPLE_LIMITS[key]} characters.`);
  });
  return { valid: errors.length === 0, errors };
}

/** True when the draft differs from the stored example (after trimming). */
export function isExampleChanged(example, draft) {
  return ['given', 'when', 'then'].some((k) => String(example[k] || '').trim() !== String((draft && draft[k]) || '').trim());
}

/** True when another example may be added (server cap: MAX_EXAMPLES in total). */
export function canAddExample(examples) {
  return (examples || []).length < MAX_EXAMPLES;
}

/** Ready-made empty draft for the "Add example" form. */
export const EMPTY_EXAMPLE = Object.freeze({ given: '', when: '', then: '' });
