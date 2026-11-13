import { shouldKeepPolling, retryAction, MAX_POLL_MS } from './generatingHelpers';

describe('retryAction', () => {
  test('regenerate when old questions exist (re-push without spending a regeneration)', () => {
    expect(retryAction({ questions: [{ id: 'q1' }] })).toBe('regenerate');
  });

  test('start when there are no questions yet (initial generation)', () => {
    expect(retryAction({ questions: [] })).toBe('start');
    expect(retryAction({})).toBe('start');
    expect(retryAction(null)).toBe('start');
  });
});

describe('shouldKeepPolling', () => {
  test('keeps polling while queued and under the cap', () => {
    expect(shouldKeepPolling(0, 'QUEUED')).toBe(true);
    expect(shouldKeepPolling(MAX_POLL_MS - 1, null)).toBe(true);
  });

  test('stops at the cap', () => {
    expect(shouldKeepPolling(MAX_POLL_MS, 'QUEUED')).toBe(false);
  });

  test('stops when the enqueue failed', () => {
    expect(shouldKeepPolling(0, 'ENQUEUE_FAILED')).toBe(false);
  });
});
