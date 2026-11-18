/**
 * Tests for round screen selection (R-GP-7.1, 7.2, 7.5, 8.9, 9.4, 9.5, 10.7).
 */
import {
  selectScreen,
  showCloseOnAnswer,
  canRetryComparison,
  retryCooldownLeftMs,
  answerCoverage,
} from './roundScreen';

const me = (done) => [{ isYou: true, done, role: 'DEV' }];

/** Builds a getRoundState-like object; `extra.round` is merged into round. */
function st(status, extra = {}) {
  const { round, ...rest } = extra;
  return {
    isPm: false,
    players: me(false),
    questions: [{ id: 'q1' }],
    ...rest,
    round: { status, ...(round || {}) },
  };
}

describe('selectScreen', () => {
  test('FORBIDDEN gives NOT_PART, bare or wrapped', () => {
    expect(selectScreen(null, { code: 'FORBIDDEN' })).toBe('NOT_PART');
    expect(selectScreen(st('OPEN'), { error: { code: 'FORBIDDEN' } })).toBe('NOT_PART');
  });

  test('other errors do not give NOT_PART', () => {
    expect(selectScreen(null, { code: 'NETWORK' })).toBe('START');
  });

  test('no state or no round gives START', () => {
    expect(selectScreen(null)).toBe('START');
    expect(selectScreen({ round: null })).toBe('START');
  });

  test('DRAFT: PM with questions reviews', () => {
    expect(selectScreen(st('DRAFT', { isPm: true }))).toBe('REVIEW');
  });

  test('DRAFT: PM without questions or while regenerating sees GENERATING', () => {
    expect(selectScreen(st('DRAFT', { isPm: true, questions: [] }))).toBe('GENERATING');
    expect(selectScreen(st('DRAFT', { isPm: true, round: { generation: 'QUEUED' } }))).toBe('GENERATING');
  });

  test('DRAFT: non-PM sees PM_PREPARING', () => {
    expect(selectScreen(st('DRAFT'))).toBe('PM_PREPARING');
    expect(selectScreen(st('DRAFT', { questions: [] }))).toBe('PM_PREPARING');
  });

  test('OPEN: ANSWER until the viewer is done, then WAITING', () => {
    expect(selectScreen(st('OPEN'))).toBe('ANSWER');
    expect(selectScreen(st('OPEN', { players: me(true) }))).toBe('WAITING');
    expect(selectScreen(st('OPEN', { isPm: true, players: me(false) }))).toBe('ANSWER');
  });

  test('OPEN: a PM without a player row goes to WAITING', () => {
    expect(selectScreen(st('OPEN', { isPm: true, players: [{ isYou: false, done: false }] }))).toBe('WAITING');
  });

  test('CLOSED, REVEALED, RESOLVING, DONE for PM and non-PM', () => {
    [true, false].forEach((isPm) => {
      expect(selectScreen(st('CLOSED', { isPm }))).toBe('WAITING');
      expect(selectScreen(st('REVEALED', { isPm }))).toBe('REVEAL');
      expect(selectScreen(st('RESOLVING', { isPm }))).toBe('RESOLVE');
      expect(selectScreen(st('DONE', { isPm }))).toBe('AGREED');
    });
  });

  test('unknown status gives UNKNOWN', () => {
    expect(selectScreen(st('SOMETHING'))).toBe('UNKNOWN');
  });
});

describe('showCloseOnAnswer', () => {
  test('only for the PM while OPEN', () => {
    expect(showCloseOnAnswer(st('OPEN', { isPm: true }))).toBe(true);
    expect(showCloseOnAnswer(st('OPEN'))).toBe(false);
    expect(showCloseOnAnswer(st('CLOSED', { isPm: true }))).toBe(false);
    expect(showCloseOnAnswer(st('REVEALED', { isPm: true }))).toBe(false);
    expect(showCloseOnAnswer(null)).toBe(false);
  });
});

describe('canRetryComparison', () => {
  const closedAt = '2024-01-01T00:00:00.000Z';
  const t0 = new Date(closedAt).getTime();
  const pmClosed = st('CLOSED', { isPm: true, round: { closedAt } });

  test('false before and at 60 seconds, true after', () => {
    expect(canRetryComparison(pmClosed, t0 + 30 * 1000)).toBe(false);
    expect(canRetryComparison(pmClosed, t0 + 60 * 1000)).toBe(false);
    expect(canRetryComparison(pmClosed, t0 + 61 * 1000)).toBe(true);
  });

  test('false for non-PM or other statuses', () => {
    expect(canRetryComparison(st('CLOSED', { round: { closedAt } }), t0 + 120000)).toBe(false);
    expect(canRetryComparison(st('OPEN', { isPm: true, round: { closedAt } }), t0 + 120000)).toBe(false);
    expect(canRetryComparison(null, t0)).toBe(false);
  });

  test('missing closedAt keeps a stuck round recoverable for the PM', () => {
    expect(canRetryComparison(st('CLOSED', { isPm: true }), t0)).toBe(true);
  });
});

describe('retryCooldownLeftMs', () => {
  test('counts down from 30 seconds', () => {
    expect(retryCooldownLeftMs(1000, 1000)).toBe(30000);
    expect(retryCooldownLeftMs(1000, 11000)).toBe(20000);
    expect(retryCooldownLeftMs(1000, 31000)).toBe(0);
    expect(retryCooldownLeftMs(1000, 99000)).toBe(0);
  });

  test('0 without a retry or with a bad clock value', () => {
    expect(retryCooldownLeftMs(null, 5000)).toBe(0);
    expect(retryCooldownLeftMs(undefined, 5000)).toBe(0);
    expect(retryCooldownLeftMs(1000, NaN)).toBe(0);
  });

  test('never exceeds 30 seconds if the clock goes backwards', () => {
    expect(retryCooldownLeftMs(10000, 5000)).toBe(30000);
  });
});

describe('answerCoverage', () => {
  const players = [{ role: 'PM' }, { role: 'DEV' }, { role: 'QA' }];

  test('fewer answers than players is partial', () => {
    const question = { groups: [{ answers: [{}, {}] }] };
    expect(answerCoverage(question, players)).toEqual({ answered: 2, total: 3, partial: true });
  });

  test('sums answers across groups; full coverage is not partial', () => {
    const question = { groups: [{ answers: [{}] }, { answers: [{}, {}] }] };
    expect(answerCoverage(question, players)).toEqual({ answered: 3, total: 3, partial: false });
  });

  test('handles missing data', () => {
    expect(answerCoverage(null, null)).toEqual({ answered: 0, total: 0, partial: false });
    expect(answerCoverage({}, players)).toEqual({ answered: 0, total: 3, partial: true });
  });
});
