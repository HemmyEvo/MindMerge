import fs from 'fs';
import path from 'path';
import { canRetryComparison, countDone, progressValue, RETRY_COMPARISON_AFTER_MS } from './waitingHelpers';

describe('canRetryComparison (task 8.2)', () => {
  const closedAt = '2024-01-01T00:00:00.000Z';
  const t = new Date(closedAt).getTime();

  test('PM on a CLOSED round sees it only after the wait', () => {
    expect(canRetryComparison({ isPm: true, status: 'CLOSED', closedAt }, t + 10 * 1000)).toBe(false);
    expect(canRetryComparison({ isPm: true, status: 'CLOSED', closedAt }, t + RETRY_COMPARISON_AFTER_MS)).toBe(false);
    expect(canRetryComparison({ isPm: true, status: 'CLOSED', closedAt }, t + RETRY_COMPARISON_AFTER_MS + 1)).toBe(true);
  });

  test('never for non-PM players or other statuses', () => {
    const late = t + 10 * RETRY_COMPARISON_AFTER_MS;
    expect(canRetryComparison({ isPm: false, status: 'CLOSED', closedAt }, late)).toBe(false);
    for (const status of ['DRAFT', 'OPEN', 'REVEALED', 'RESOLVING', 'DONE']) {
      expect(canRetryComparison({ isPm: true, status, closedAt }, late)).toBe(false);
    }
    expect(canRetryComparison(undefined, late)).toBe(false);
  });

  test('missing or bad closedAt shows it, so a stuck round stays recoverable', () => {
    expect(canRetryComparison({ isPm: true, status: 'CLOSED', closedAt: null }, t)).toBe(true);
    expect(canRetryComparison({ isPm: true, status: 'CLOSED', closedAt: 'not-a-date' }, t)).toBe(true);
  });
});

describe('countDone', () => {
  test('counts finished players', () => {
    const players = [{ done: true }, { done: false }, { done: true }];
    expect(countDone(players)).toEqual({ done: 2, total: 3 });
  });

  test('handles missing or empty input', () => {
    expect(countDone(undefined)).toEqual({ done: 0, total: 0 });
    expect(countDone([])).toEqual({ done: 0, total: 0 });
  });
});

describe('progressValue', () => {
  test('is between 0 and 1', () => {
    expect(progressValue([{ done: true }, { done: false }])).toBe(0.5);
    expect(progressValue([])).toBe(0);
    expect(progressValue([{ done: true }])).toBe(1);
  });
});

describe('privacy (R-RE-5.5)', () => {
  test('waiting view sources never reference answer text', () => {
    const files = ['views/WaitingView.jsx', 'waitingHelpers.js'];
    for (const f of files) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      expect(src).not.toMatch(/\.answers\b/);
      expect(src).not.toMatch(/answer\.text/);
      expect(src).not.toMatch(/\banswers\b\s*[:}=,]/);
    }
  });
});
