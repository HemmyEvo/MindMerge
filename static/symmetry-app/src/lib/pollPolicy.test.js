/**
 * Tests for the polling policy (R-GP-9.6, R-GP-9.7, R-GP-8.7, R-GP-6.6).
 */
import {
  POLL_FAST_MS,
  POLL_SLOW_MS,
  FAST_WINDOW_MS,
  nextPollDelayMs,
  deadlineRefreshDelayMs,
} from './pollPolicy';

const POLLED = ['WAITING', 'GENERATING', 'PM_PREPARING', 'RESOLVE'];

describe('constants', () => {
  test('have the specified values', () => {
    expect(POLL_FAST_MS).toBe(5000);
    expect(POLL_SLOW_MS).toBe(30000);
    expect(FAST_WINDOW_MS).toBe(180000);
  });
});

describe('nextPollDelayMs', () => {
  test.each(POLLED)('%s polls fast at the start', (screen) => {
    expect(nextPollDelayMs({ screen, elapsedMs: 0, hidden: false })).toBe(5000);
  });

  test('stays fast one millisecond before the window ends', () => {
    expect(nextPollDelayMs({ screen: 'WAITING', elapsedMs: FAST_WINDOW_MS - 1, hidden: false })).toBe(5000);
  });

  test('switches to slow exactly at the window boundary', () => {
    expect(nextPollDelayMs({ screen: 'WAITING', elapsedMs: FAST_WINDOW_MS, hidden: false })).toBe(30000);
  });

  test('never returns null for a visible polled screen, however long it waits', () => {
    expect(nextPollDelayMs({ screen: 'GENERATING', elapsedMs: 10 * 60 * 60 * 1000, hidden: false })).toBe(30000);
  });

  test('treats invalid elapsed time as just started', () => {
    expect(nextPollDelayMs({ screen: 'RESOLVE', elapsedMs: NaN, hidden: false })).toBe(5000);
    expect(nextPollDelayMs({ screen: 'RESOLVE', elapsedMs: -5, hidden: false })).toBe(5000);
  });

  test.each(POLLED)('%s returns null while the tab is hidden', (screen) => {
    expect(nextPollDelayMs({ screen, elapsedMs: 0, hidden: true })).toBeNull();
    expect(nextPollDelayMs({ screen, elapsedMs: FAST_WINDOW_MS + 1, hidden: true })).toBeNull();
  });

  test.each(['HOME', 'ANSWER', 'REVEAL', 'REVIEW', 'AGREED', 'NO_ROUND', '', undefined])(
    'non-polled screen %p returns null',
    (screen) => {
      expect(nextPollDelayMs({ screen, elapsedMs: 0, hidden: false })).toBeNull();
    }
  );
});

describe('deadlineRefreshDelayMs', () => {
  const now = Date.parse('2025-01-01T12:00:00.000Z');

  test('returns the time to the deadline plus 1000 ms', () => {
    expect(deadlineRefreshDelayMs('2025-01-01T12:00:10.000Z', now)).toBe(11000);
  });

  test('accepts epoch milliseconds', () => {
    expect(deadlineRefreshDelayMs(now + 500, now)).toBe(1500);
  });

  test('returns 1000 when the deadline has passed or is now', () => {
    expect(deadlineRefreshDelayMs('2025-01-01T11:00:00.000Z', now)).toBe(1000);
    expect(deadlineRefreshDelayMs(now, now)).toBe(1000);
  });

  test('returns null when there is no deadline', () => {
    expect(deadlineRefreshDelayMs(null, now)).toBeNull();
    expect(deadlineRefreshDelayMs(undefined, now)).toBeNull();
    expect(deadlineRefreshDelayMs('', now)).toBeNull();
  });

  test('returns null for an unparseable deadline', () => {
    expect(deadlineRefreshDelayMs('not a date', now)).toBeNull();
  });
});
