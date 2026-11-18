/**
 * Round screen selection (R-GP-7.1, 7.2, 7.5, 8.9, 9.4, 9.5, 10.7).
 *
 * Pure functions, no React. The UI does not own the round state machine: the
 * server returns `state.round.status` and this file only names the screen.
 * Existing UI Kit helpers are reused through the shared barrel so the two
 * UIs cannot drift apart. `pickView` already uses `isViewerDone` to choose
 * between ANSWER and WAITING for an OPEN round.
 */
import {
  pickView,
  shouldShowReview,
  canRetryComparison as sharedCanRetry,
} from '../shared/helpers';

/** After a successful "Retry comparison" the button stays off this long (R-GP-9.5). */
export const RETRY_COOLDOWN_MS = 30 * 1000;

/** Pulls the error code out of `{ code }` or a full resolver response `{ error: { code } }`. */
function errorCode(error) {
  if (!error || typeof error !== 'object') return null;
  if (error.error && typeof error.error === 'object') return error.error.code || null;
  return error.code || null;
}

/**
 * Names the screen to show for a round state.
 *
 * @param {object|null} state  getRoundState result (without the error part).
 * @param {object|null} [error] Error from getRoundState, if any.
 * @returns {'NOT_PART'|'START'|'REVIEW'|'GENERATING'|'PM_PREPARING'|'ANSWER'|
 *   'WAITING'|'REVEAL'|'RESOLVE'|'AGREED'|'UNKNOWN'}
 */
export function selectScreen(state, error) {
  // FORBIDDEN means the Viewer is not part of the round: show no round data.
  if (errorCode(error) === 'FORBIDDEN') return 'NOT_PART';
  if (!state || !state.round) return 'START';

  const status = state.round.status;

  if (status === 'DRAFT') {
    // Only the PM can edit the questions. Everyone else sees a waiting note.
    if (shouldShowReview(state)) return 'REVIEW';
    return state.isPm === true ? 'GENERATING' : 'PM_PREPARING';
  }

  // RESOLVING has its own screen; pickView groups it with REVEALED.
  if (status === 'RESOLVING') return 'RESOLVE';

  switch (pickView(state)) {
    case 'ANSWER':
      return 'ANSWER';
    case 'WAITING':
      return 'WAITING';
    case 'REVEAL':
      return 'REVEAL';
    case 'DONE':
      return 'AGREED';
    default:
      return 'UNKNOWN';
  }
}

/**
 * "Close round now" is for the PM while the round is OPEN (R-GP-8.9, 9.3).
 * The server still enforces the real rules.
 */
export function showCloseOnAnswer(state) {
  return Boolean(state && state.isPm === true && state.round && state.round.status === 'OPEN');
}

/**
 * "Retry comparison" visibility (R-GP-9.4): PM, CLOSED and over 60 seconds
 * since closedAt. The shared helper owns the 60 second constant.
 */
export function canRetryComparison(state, nowMs) {
  if (!state || !state.round) return false;
  return sharedCanRetry(
    { isPm: state.isPm === true, status: state.round.status, closedAt: state.round.closedAt },
    nowMs,
  );
}

/**
 * Milliseconds left of the 30 second cooldown after a successful retry
 * (R-GP-9.5). 0 when there was no retry or the cooldown is over.
 */
export function retryCooldownLeftMs(lastRetryMs, nowMs) {
  if (!Number.isFinite(lastRetryMs) || !Number.isFinite(nowMs)) return 0;
  return Math.min(RETRY_COOLDOWN_MS, Math.max(0, RETRY_COOLDOWN_MS - (nowMs - lastRetryMs)));
}

/**
 * "n of m players answered" for one revealed question (R-GP-10.7).
 * n counts the answers inside the groups, m is the number of players.
 *
 * @returns {{ answered: number, total: number, partial: boolean }}
 */
export function answerCoverage(question, players) {
  const groups = question && Array.isArray(question.groups) ? question.groups : [];
  const answered = groups.reduce(
    (sum, group) => sum + (group && Array.isArray(group.answers) ? group.answers.length : 0),
    0,
  );
  const total = Array.isArray(players) ? players.length : 0;
  return { answered, total, partial: answered < total };
}
