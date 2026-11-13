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

/**
 * Which resolver the PM's "Retry" button should call after ENQUEUE_FAILED
 * (R-QW-3.11).
 *
 *  - 'regenerate': the failed push was a regeneration. Old questions still
 *    exist, and `regenerateQuestions` re-pushes the SAME generation without
 *    spending another regeneration (see questionService).
 *  - 'start': the very first push failed, so there are no questions yet.
 *    `startRound` on a DRAFT round with a failed enqueue re-queues the job.
 *
 * @param {object|null} state  getRoundState result.
 * @returns {'regenerate'|'start'}
 */
export function retryAction(state) {
  const hasQuestions = Boolean(state && Array.isArray(state.questions) && state.questions.length > 0);
  return hasQuestions ? 'regenerate' : 'start';
}
