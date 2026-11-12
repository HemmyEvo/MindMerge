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
