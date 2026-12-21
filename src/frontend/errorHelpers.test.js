import { isRetryable, isSafeMessage, toDisplayError } from './errorHelpers';

describe('toDisplayError', () => {
  test('FORBIDDEN uses the fixed friendly message and is not retryable', () => {
    const result = toDisplayError({ error: { code: 'FORBIDDEN', message: 'raw server text' } });
    expect(result.code).toBe('FORBIDDEN');
    expect(result.message).toBe('You are not part of this alignment.');
    expect(result.retryable).toBe(false);
  });

  test('INVALID_STATE uses the fixed friendly message', () => {
    const result = toDisplayError({ code: 'INVALID_STATE', message: 'Round is CLOSED' });
    expect(result.message).toBe('This action is not available in the current alignment state.');
    expect(result.retryable).toBe(false);
  });

  test('keeps a safe server message for NOT_FOUND and INVALID_INPUT', () => {
    expect(toDisplayError({ error: { code: 'NOT_FOUND', message: 'Round not found.' } }).message).toBe('Round not found.');
    expect(toDisplayError({ error: { code: 'INVALID_INPUT', message: 'Answer is too long.' } }).message).toBe('Answer is too long.');
  });

  test('falls back when the server message is unsafe or missing', () => {
    const stack = 'Error: boom\n    at foo (file.js:1:2)';
    expect(toDisplayError({ error: { code: 'INTERNAL', message: stack } }).message).toBe('Something went wrong. Please try again.');
    expect(toDisplayError({ error: { code: 'NOT_FOUND' } }).message).toBe('We could not find what you asked for.');
    expect(toDisplayError({ error: { code: 'INVALID_INPUT', message: 'x'.repeat(500) } }).message).toBe(
      'Some of the information provided is not valid.'
    );
  });

  test('INTERNAL is retryable', () => {
    expect(toDisplayError({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } }).retryable).toBe(true);
  });

  test('a rejected promise (Error) maps to NETWORK and hides raw text', () => {
    const result = toDisplayError(new Error('Failed to fetch https://internal/secret'));
    expect(result.code).toBe('NETWORK');
    expect(result.message).not.toContain('secret');
    expect(result.retryable).toBe(true);
  });

  test('TIMEOUT says it is taking longer than expected and is retryable', () => {
    const result = toDisplayError({ error: { code: 'TIMEOUT' } });
    expect(result.message).toMatch(/longer than expected/);
    expect(result.retryable).toBe(true);
  });

  test('null, undefined, strings and unknown codes become a retryable NETWORK error', () => {
    [null, undefined, 'oops', {}, { code: 'WEIRD', message: 'hi' }].forEach((input) => {
      const result = toDisplayError(input);
      expect(result.code).toBe('NETWORK');
      expect(result.retryable).toBe(true);
      expect(result.message).toBeTruthy();
    });
  });

  test('preserves safe INVALID_INPUT details as a list and drops unsafe ones', () => {
    const result = toDisplayError({
      error: {
        code: 'INVALID_INPUT',
        message: 'The questions cannot be approved yet.',
        details: [' Invite at least one player besides yourself. ', 42, 'x'.repeat(500)],
      },
    });
    expect(result.details).toEqual(['Invite at least one player besides yourself.']);
  });

  test('details is an empty array when absent or for other codes', () => {
    expect(toDisplayError({ error: { code: 'INVALID_INPUT' } }).details).toEqual([]);
    expect(toDisplayError({ error: { code: 'INTERNAL', details: ['a'] } }).details).toEqual([]);
  });

  test('is idempotent when given its own output', () => {
    const once = toDisplayError({ error: { code: 'FORBIDDEN' } });
    expect(toDisplayError(once)).toEqual(once);
  });
});

describe('isRetryable', () => {
  test('only transient codes are retryable', () => {
    expect(isRetryable('INTERNAL')).toBe(true);
    expect(isRetryable('NETWORK')).toBe(true);
    expect(isRetryable('TIMEOUT')).toBe(true);
    ['FORBIDDEN', 'INVALID_STATE', 'INVALID_INPUT', 'NOT_FOUND', undefined].forEach((code) => {
      expect(isRetryable(code)).toBe(false);
    });
  });
});

describe('isSafeMessage', () => {
  test('rejects empty, multi-line and non-string values', () => {
    expect(isSafeMessage('')).toBe(false);
    expect(isSafeMessage('a\nb')).toBe(false);
    expect(isSafeMessage(42)).toBe(false);
    expect(isSafeMessage('Short and fine.')).toBe(true);
  });
});
