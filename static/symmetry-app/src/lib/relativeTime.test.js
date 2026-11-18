import { formatUpdated } from './relativeTime';

describe('formatUpdated', () => {
  const now = Date.parse('2026-03-20T12:00:00.000Z');
  const ago = (ms) => new Date(now - ms).toISOString();

  test('returns an empty string for missing or invalid input', () => {
    expect(formatUpdated(undefined, now)).toBe('');
    expect(formatUpdated(null, now)).toBe('');
    expect(formatUpdated('', now)).toBe('');
    expect(formatUpdated('not a date', now)).toBe('');
  });

  test('uses minutes, hours and days', () => {
    expect(formatUpdated(ago(10 * 1000), now)).toBe('Updated just now');
    expect(formatUpdated(ago(5 * 60 * 1000), now)).toBe('Updated 5 min ago');
    expect(formatUpdated(ago(3 * 3600 * 1000), now)).toBe('Updated 3 h ago');
    expect(formatUpdated(ago(2 * 86400 * 1000), now)).toBe('Updated 2 d ago');
  });

  test('shows a date after a week', () => {
    expect(formatUpdated('2026-01-05T08:00:00.000Z', now)).toBe('Updated 2026-01-05');
  });

  test('a time in the future counts as just now', () => {
    expect(formatUpdated(new Date(now + 60000).toISOString(), now)).toBe('Updated just now');
  });
});
