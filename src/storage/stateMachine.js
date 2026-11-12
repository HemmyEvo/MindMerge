/**
 * Round lifecycle state machine (R-RE-1.5).
 *
 *   DRAFT -> OPEN -> CLOSED -> REVEALED -> RESOLVING -> DONE
 *
 * Every status change in the app goes through `assertTransition`, so an
 * invalid jump (for example OPEN -> REVEALED, which would skip the blind
 * comparison) is impossible no matter which resolver or worker asks for it.
 */
import { AppError, ErrorCodes } from '../lib/errors';

export const RoundStatus = Object.freeze({
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  REVEALED: 'REVEALED',
  RESOLVING: 'RESOLVING',
  DONE: 'DONE',
});

// The only legal next status for each status.
const NEXT_STATUS = Object.freeze({
  [RoundStatus.DRAFT]: RoundStatus.OPEN,
  [RoundStatus.OPEN]: RoundStatus.CLOSED,
  [RoundStatus.CLOSED]: RoundStatus.REVEALED,
  [RoundStatus.REVEALED]: RoundStatus.RESOLVING,
  [RoundStatus.RESOLVING]: RoundStatus.DONE,
});

/** Statuses in which other players' answers may be shown (R-RE-4.6). */
export const REVEALED_STATUSES = Object.freeze([
  RoundStatus.REVEALED,
  RoundStatus.RESOLVING,
  RoundStatus.DONE,
]);

export function canTransition(from, to) {
  // hasOwnProperty guard: an unknown `from` (or DONE) has no entry, and
  // `undefined === undefined` must not count as a valid move.
  return Object.prototype.hasOwnProperty.call(NEXT_STATUS, from) && NEXT_STATUS[from] === to;
}

/** Throws INVALID_STATE unless `from -> to` is an allowed transition. */
export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new AppError(ErrorCodes.INVALID_STATE, `A round cannot move from ${from} to ${to}.`);
  }
}

export function isRevealed(status) {
  return REVEALED_STATUSES.includes(status);
}
