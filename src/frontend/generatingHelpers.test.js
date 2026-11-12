import { shouldKeepPolling, MAX_POLL_MS } from './generatingHelpers';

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
