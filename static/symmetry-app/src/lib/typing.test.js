/**
 * Tests for the typing effect logic (R-GP-15.10).
 * Validates: Requirements 15.10
 */
import fc from 'fast-check';
import { DEFAULT_CHARS_PER_SECOND, isTypingDone, revealedText } from './typing';

describe('revealedText', () => {
  const text = 'Hello there';

  test('nothing is shown at time zero', () => {
    expect(revealedText(text, 0, 45, false)).toBe('');
  });

  test('characters appear with elapsed time (10 chars per second)', () => {
    expect(revealedText(text, 500, 10, false)).toBe('Hello');
    expect(revealedText(text, 1000, 10, false)).toBe('Hello ther');
  });

  test('everything is shown once enough time has passed', () => {
    expect(revealedText(text, 60000, 45, false)).toBe(text);
  });

  test('reduced motion shows the whole text at once', () => {
    expect(revealedText(text, 0, 45, true)).toBe(text);
    expect(revealedText(text, undefined, undefined, true)).toBe(text);
  });

  test('bad numbers show nothing and never throw', () => {
    expect(revealedText(text, NaN, 45, false)).toBe('');
    expect(revealedText(text, 100, 0, false)).toBe('');
    expect(revealedText(text, -50, 45, false)).toBe('');
    expect(revealedText(null, 100, 45, false)).toBe('');
    expect(revealedText(null, 100, 45, true)).toBe('');
  });

  test('a cut never splits a surrogate pair', () => {
    const emoji = 'a\ud83d\ude00b';
    // 2 characters at 1 per second would cut between the two halves.
    expect(revealedText(emoji, 2000, 1, false)).toBe('a\ud83d\ude00');
  });

  test('isTypingDone is true only for the full text', () => {
    expect(isTypingDone(text, 'Hello')).toBe(false);
    expect(isTypingDone(text, text)).toBe(true);
    expect(isTypingDone('', '')).toBe(true);
  });

  test('the default speed is positive', () => {
    expect(DEFAULT_CHARS_PER_SECOND).toBeGreaterThan(0);
  });

  test('property: always a prefix, never longer, and never shrinks over time', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 200 }),
        fc.integer({ min: 0, max: 20000 }),
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 1, max: 200 }),
        (value, t1, extra, speed) => {
          const a = revealedText(value, t1, speed, false);
          const b = revealedText(value, t1 + extra, speed, false);
          return value.startsWith(a) && value.startsWith(b) && a.length <= b.length && b.length <= value.length;
        },
      ),
    );
  });
});
