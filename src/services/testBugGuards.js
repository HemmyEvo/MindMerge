/**
 * Shared guards and limits for Test Check and Bug Check.
 */
import { AppError, ErrorCodes } from '../lib/errors';

/** Most tests one report may hold (R-TB-1.8). */
export const MAX_TESTS = 50;
/** Longest single text field of a reported test, in characters. */
export const MAX_TEXT_FIELD = 4000;
/** Longest total test text in one report. Keeps the report in one KVS record. */
export const MAX_TEST_TEXT_TOTAL = 60000;

/**
 * Judge Mode rounds are sandbox data and are never part of test or bug
 * checks. Callers pass the round (or null when no round exists).
 */
export function assertNotJudgeRound(round) {
  if (round && round.mode === 'JUDGE') {
    throw new AppError(ErrorCodes.FORBIDDEN, 'Judge Mode rounds are not part of test or bug checks.');
  }
}
