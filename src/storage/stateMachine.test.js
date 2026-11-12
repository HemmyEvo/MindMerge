/**
 * Unit tests for the round state machine (R-RE-1.5).
 * Every (from, to) pair is checked, so a new status or edge cannot slip in unnoticed.
 */
import { RoundStatus, canTransition, assertTransition, isRevealed } from './stateMachine';
import { AppError, ErrorCodes } from '../lib/errors';

const ORDER = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];

// The only allowed edges: each status to the one right after it.
const ALLOWED = new Set(ORDER.slice(0, -1).map((from, i) => `${from}->${ORDER[i + 1]}`));

const ALL_PAIRS = ORDER.flatMap((from) => ORDER.map((to) => [from, to]));

describe('stateMachine', () => {
  test('RoundStatus lists exactly the six statuses', () => {
    expect(Object.values(RoundStatus).sort()).toEqual([...ORDER].sort());
  });

  describe.each(ALL_PAIRS)('%s -> %s', (from, to) => {
    const allowed = ALLOWED.has(`${from}->${to}`);

    test(`canTransition is ${allowed}`, () => {
      expect(canTransition(from, to)).toBe(allowed);
    });

    test(allowed ? 'assertTransition passes' : 'assertTransition throws INVALID_STATE', () => {
      if (allowed) {
        expect(() => assertTransition(from, to)).not.toThrow();
      } else {
        let caught;
        try {
          assertTransition(from, to);
        } catch (error) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(AppError);
        expect(caught.code).toBe(ErrorCodes.INVALID_STATE);
      }
    });
  });

  test('unknown statuses are rejected', () => {
    expect(canTransition('NOPE', 'OPEN')).toBe(false);
    expect(canTransition('DRAFT', 'NOPE')).toBe(false);
    expect(canTransition(undefined, undefined)).toBe(false);
  });

  test('isRevealed is true only for REVEALED, RESOLVING and DONE', () => {
    const revealed = ORDER.filter((status) => isRevealed(status));
    expect(revealed).toEqual(['REVEALED', 'RESOLVING', 'DONE']);
  });
});
