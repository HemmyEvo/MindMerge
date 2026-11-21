/**
 * Home metric tiles and the recent list (pure, R-GP-25.17).
 *
 * Input is the `rounds` array from `listAllMyRounds`. Counts use the same
 * status groups as the filters in roundList.js, so a round is counted once.
 * Nothing here is invented: a number is always a count of the given rounds.
 */
import { statusGroupOf } from './roundList';

function asList(rounds) {
  return Array.isArray(rounds) ? rounds.filter((r) => r && typeof r === 'object') : [];
}

/**
 * @param {Array<object>} rounds
 * @returns {{ inProgress: number, needsMyAnswer: number, readyToReview: number, preparing: number }}
 */
export function computeHomeMetrics(rounds) {
  const metrics = { inProgress: 0, needsMyAnswer: 0, readyToReview: 0, preparing: 0 };
  for (const round of asList(rounds)) {
    switch (statusGroupOf(round)) {
      case 'NEEDS_MY_ANSWER':
        metrics.needsMyAnswer += 1;
        break;
      case 'READY_TO_REVIEW':
        metrics.readyToReview += 1;
        break;
      case 'PREPARING':
        metrics.preparing += 1;
        break;
      default:
        metrics.inProgress += 1;
    }
  }
  return metrics;
}

function timeOf(value) {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * The `n` most recently updated rounds, newest first. Returns a new array.
 * A missing or invalid `n` means 5. `n` of 0 or less returns an empty list.
 */
export function recentRounds(rounds, n = 5) {
  const limit = Number.isFinite(n) ? Math.floor(n) : 5;
  if (limit <= 0) return [];
  return asList(rounds)
    .slice()
    .sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt))
    .slice(0, limit);
}
