/**
 * Typing effect logic for the guide avatar (R-GP-15.10).
 *
 * Pure function: no React, no timers, no DOM. The hook that owns the timer
 * (hooks/useTyping.js) only adds up elapsed time and asks this function what
 * part of the text is visible, so the rule can be tested without a browser.
 */

/** How fast the guide "types", in characters per second. */
export const DEFAULT_CHARS_PER_SECOND = 45;

/**
 * The part of `text` that is visible after `elapsedMs` milliseconds.
 *
 * - `reduced` (the user prefers reduced motion) shows the whole text at once.
 * - A missing or non-numeric elapsed time or speed shows nothing yet, except
 *   when `reduced` is true.
 * - The result is always a prefix of `text` and never longer than `text`.
 * - A cut never splits a surrogate pair (an emoji), which would show a broken
 *   character.
 */
export function revealedText(text, elapsedMs, charsPerSecond, reduced) {
  const full = typeof text === 'string' ? text : '';
  if (reduced === true) return full;

  const elapsed = Number(elapsedMs);
  const speed = Number(charsPerSecond);
  if (!Number.isFinite(elapsed) || !Number.isFinite(speed) || elapsed <= 0 || speed <= 0) {
    return '';
  }

  let count = Math.floor((elapsed / 1000) * speed);
  if (count >= full.length) return full;

  // If the cut falls between the two halves of a surrogate pair, keep the pair whole.
  const code = full.charCodeAt(count - 1);
  if (count > 0 && code >= 0xd800 && code <= 0xdbff) count += 1;
  return full.slice(0, count);
}

/** True when the whole text is visible. */
export function isTypingDone(text, shown) {
  const full = typeof text === 'string' ? text : '';
  return typeof shown === 'string' && shown.length >= full.length;
}
