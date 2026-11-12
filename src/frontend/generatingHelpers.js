/**
 * Pure helpers for the "Generating questions" view (task 6.3).
 * They hold no React code, so they are easy to unit test.
 */

/** How often the view asks the server for fresh state while waiting. */
export const POLL_INTERVAL_MS = 5000;

/** Stop auto-refreshing after this long, so we never poll forever. */
export const MAX_POLL_MS = 3 * 60 * 1000;

/**
 * Should the view keep auto-refreshing?
 *
 * We stop when:
 *  - the cap has been reached (the user can still press Refresh), or
 *  - the enqueue failed (nothing is coming until the PM retries).
 *
 * @param {number} elapsedMs   Time since the view mounted.
 * @param {string|null} generation  `state.round.generation` (e.g. 'QUEUED').
 * @returns {boolean}
 */
export function shouldKeepPolling(elapsedMs, generation) {
  if (generation === 'ENQUEUE_FAILED') return false;
  return elapsedMs < MAX_POLL_MS;
}
