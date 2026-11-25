import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_CHARS_PER_SECOND, isTypingDone, revealedText } from '../lib/typing';

// How often the typing clock ticks. 30 ms is smooth and cheap.
const TICK_MS = 30;

/** True when the user asked the system for less motion. Never throws. */
export function readReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch (error) {
    return false;
  }
}

/**
 * Follows the "prefers reduced motion" setting, including live changes.
 * Why a hook: the typing effect must show everything at once for these users.
 */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(readReducedMotion);

  useEffect(() => {
    let query = null;
    try {
      query = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch (error) {
      return undefined;
    }
    const onChange = () => setReduced(query.matches === true);
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

/**
 * Typing clock for one narration (R-GP-15.10).
 *
 * `resetKey` changes whenever the text changes or "Replay" is pressed. The
 * clock state remembers the key it belongs to, so a new key starts from zero in
 * the same render (no flash of the previous text).
 *
 * Returns { shown, done, skip }.
 *  - shown: the visible part of the text
 *  - done: true when everything is visible
 *  - skip(): show everything now ("Skip typing", or a click on the bubble)
 *
 * It calls no resolver and keeps nothing outside memory.
 */
export function useTyping(
  text,
  { reduced = false, paused = false, resetKey = 0, charsPerSecond = DEFAULT_CHARS_PER_SECOND } = {},
) {
  const [run, setRun] = useState({ key: resetKey, ms: 0, skipped: false });

  // A run that belongs to an older key counts as "not started".
  const current = run.key === resetKey ? run : { key: resetKey, ms: 0, skipped: false };

  const shown = current.skipped ? text : revealedText(text, current.ms, charsPerSecond, reduced);
  const done = isTypingDone(text, shown);

  useEffect(() => {
    if (reduced || paused || done) return undefined;
    const id = setInterval(() => {
      setRun((previous) => {
        const base = previous.key === resetKey ? previous : { key: resetKey, ms: 0, skipped: false };
        return base.skipped ? base : { ...base, ms: base.ms + TICK_MS };
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [reduced, paused, done, resetKey]);

  const skip = useCallback(() => setRun({ key: resetKey, ms: 0, skipped: true }), [resetKey]);

  return { shown, done, skip };
}

export default useTyping;
