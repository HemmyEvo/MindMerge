/**
 * Polling policy for the global page (R-GP-9.6, R-GP-9.7, R-GP-8.7, R-GP-6.6).
 *
 * Pure functions only: no timers, no DOM. The `usePolling` hook asks this
 * module how long to wait before the next reload, so the rules can be tested
 * without a browser.
 */

/** Delay between reloads during the first minutes of waiting. */
export const POLL_FAST_MS = 5000;

/** Delay between reloads once the fast window is over. */
export const POLL_SLOW_MS = 30000;

/** How long the fast rate lasts (3 minutes). */
export const FAST_WINDOW_MS = 180000;

// Screens that wait for the server or for other people. Every other screen
// is static until the Viewer acts, so it is not polled.
const POLLED_SCREENS = new Set(['WAITING', 'GENERATING', 'PM_PREPARING', 'RESOLVE']);

/**
 * How many milliseconds to wait before the next reload.
 * Returns null when no reload should be scheduled: the tab is hidden (the
 * caller reloads once when it becomes visible) or the screen is not polled.
 * A visible polled screen never gets null, so polling never stops for good.
 *
 * @param {{ screen: string, elapsedMs: number, hidden: boolean }} args
 * @returns {number|null}
 */
export function nextPollDelayMs({ screen, elapsedMs, hidden } = {}) {
  if (hidden) return null;
  if (!POLLED_SCREENS.has(screen)) return null;
  // Missing or invalid elapsed time counts as "just started".
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  return elapsed < FAST_WINDOW_MS ? POLL_FAST_MS : POLL_SLOW_MS;
}

/**
 * Delay until the single reload that follows the round deadline, so the
 * server can close the round without anyone else opening it (R-GP-8.7).
 * One extra second avoids reloading just before the server's own deadline.
 *
 * @param {string|number|Date|null|undefined} timerEndsAt
 * @param {number} nowMs
 * @returns {number|null} null when there is no usable deadline
 */
export function deadlineRefreshDelayMs(timerEndsAt, nowMs) {
  if (timerEndsAt === null || timerEndsAt === undefined || timerEndsAt === '') return null;
  const endMs = new Date(timerEndsAt).getTime();
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) return null;
  const remaining = endMs - nowMs;
  // Deadline already passed: reload in one second.
  if (remaining <= 0) return 1000;
  return remaining + 1000;
}
