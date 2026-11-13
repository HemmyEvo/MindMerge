/**
 * Pure helpers for the "Waiting for the others" view (task 6.5).
 * They only look at the `done` flag of each player, never at answer text.
 */

/**
 * Count players and how many have finished.
 *
 * @param {Array<{done?: boolean}>} players  `state.players` from getRoundState.
 * @returns {{ done: number, total: number }}
 */
export function countDone(players) {
  const list = Array.isArray(players) ? players : [];
  return { done: list.filter((p) => p && p.done).length, total: list.length };
}

/** Progress bar value between 0 and 1 (0 when there are no players). */
export function progressValue(players) {
  const { done, total } = countDone(players);
  return total === 0 ? 0 : done / total;
}

/** How long a round may sit in CLOSED before the PM is offered "Retry comparison". */
export const RETRY_COMPARISON_AFTER_MS = 60 * 1000;

/**
 * Should the waiting view show the PM-only "Retry comparison" button (task 8.2)?
 *
 * A normal comparison finishes in seconds, so the button only appears after the
 * round has been CLOSED for over a minute and would just be a distraction before
 * that. If `closedAt` is missing or unreadable we cannot tell how long the
 * round has waited, so we show it: a stuck round must stay recoverable. The
 * server enforces the real rules (PM only, CLOSED only).
 *
 * @param {object} args
 * @param {boolean} args.isPm
 * @param {string} args.status        round.status
 * @param {string|null} args.closedAt ISO time from getRoundState
 * @param {number} nowMs              Current time in ms.
 * @returns {boolean}
 */
export function canRetryComparison({ isPm, status, closedAt } = {}, nowMs) {
  if (!isPm || status !== 'CLOSED') return false;
  const closedMs = closedAt ? new Date(closedAt).getTime() : NaN;
  if (!Number.isFinite(closedMs)) return true;
  return nowMs - closedMs > RETRY_COMPARISON_AFTER_MS;
}
