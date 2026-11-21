/**
 * Reading cards for the Reveal screen (pure, R-GP-25.23, R-GP-25.24).
 *
 * Input is one question's `groups` from `state.reveal.questions[n].groups`.
 * The server only sends that block once the round is REVEALED, so this file
 * reads answer text only from what it is given and never adds any.
 * Each group looks like `{ outcome, answers: [{ text, role, accountId, isYou, simulated }] }`.
 */
import { answerAuthor } from '../shared/helpers';
import { labelFor } from './userNames';

/** Labels A to E, the same limit the server uses for blind labels. */
export const READING_LABELS = ['A', 'B', 'C', 'D', 'E'];

/** Tone per reading, cycled. Names match the tag tones in tokens.css. */
const READING_TONES = ['blue', 'amber', 'ai', 'green', 'grey'];

export const HEADLINE_MAX = 90;
export const DETAIL_MAX = 220;

/** Cuts text to `max` characters, adding an ellipsis only when it cut something. */
function shorten(text, max) {
  const s = typeof text === 'string' ? text.trim() : '';
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}\u2026`;
}

/**
 * @param {Array<object>} groups reveal groups for one question
 * @param {Object<string,string>} [names] account ID to display name (userNames cache)
 * @returns {Array<{ label: string, headline: string, detail: string, who: string, tone: string }>}
 *   At most five readings. Groups past the fifth are left out.
 */
export function buildReadings(groups, names) {
  if (!Array.isArray(groups)) return [];
  const cache = names && typeof names === 'object' ? names : {};
  return groups
    .filter((g) => g && typeof g === 'object')
    .slice(0, READING_LABELS.length)
    .map((group, index) => {
      const answers = Array.isArray(group.answers) ? group.answers.filter((a) => a && typeof a === 'object') : [];
      const first = answers.find((a) => typeof a.text === 'string' && a.text.trim() !== '');
      return {
        label: READING_LABELS[index],
        headline: shorten(group.outcome, HEADLINE_MAX),
        detail: first ? shorten(first.text, DETAIL_MAX) : '',
        who: answers.map((a) => labelFor(answerAuthor(a), cache)).join(', '),
        tone: READING_TONES[index],
      };
    });
}

/**
 * Alignment score: how many questions the team agreed on.
 * Accepts verdict strings or objects with a `verdict` field (the reveal questions).
 *
 * @param {Array<string|{verdict?: string}>} verdicts
 * @returns {{ agreed: number, total: number }}
 */
export function alignmentScore(verdicts) {
  if (!Array.isArray(verdicts)) return { agreed: 0, total: 0 };
  let agreed = 0;
  let total = 0;
  for (const item of verdicts) {
    const verdict = item && typeof item === 'object' ? item.verdict : item;
    if (typeof verdict !== 'string' || verdict === '') continue;
    total += 1;
    if (verdict === 'AGREED') agreed += 1;
  }
  return { agreed, total };
}
