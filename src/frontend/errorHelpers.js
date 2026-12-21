/**
 * Pure helpers that turn any resolver failure into one friendly shape (R-RE-5.6).
 *
 * Failures reach the UI in three ways:
 *   1. A resolver response   `{ error: { code, message } }` (resolvers never throw).
 *   2. A rejected promise    (network or platform failure, an `Error`).
 *   3. A client-side timeout (`{ code: 'TIMEOUT' }`, see useRoundState).
 *
 * No React or Forge imports here, so this file is trivially unit tested.
 */

// Codes the server sends (see src/lib/errors.js) plus two client-only codes.
export const CLIENT_ERROR_CODES = Object.freeze({
  NETWORK: 'NETWORK',
  TIMEOUT: 'TIMEOUT',
});

const KNOWN_CODES = ['FORBIDDEN', 'NOT_FOUND', 'INVALID_STATE', 'INVALID_INPUT', 'INTERNAL', 'NETWORK', 'TIMEOUT'];

// Only transient problems are worth retrying. FORBIDDEN, INVALID_* and
// NOT_FOUND will fail the same way again.
const RETRYABLE_CODES = ['INTERNAL', 'NETWORK', 'TIMEOUT'];

// Messages we always use, even if the server sent its own text.
const FIXED_MESSAGES = {
  FORBIDDEN: 'You are not part of this alignment.',
  INVALID_STATE: 'This action is not available in the current alignment state.',
  TIMEOUT: 'This is taking longer than expected. Try again.',
  NETWORK: 'Could not reach MindMerge. Check your connection and try again.',
};

// Used when the server message is missing or unsafe to show.
const FALLBACK_MESSAGES = {
  NOT_FOUND: 'We could not find what you asked for.',
  INVALID_INPUT: 'Some of the information provided is not valid.',
  INTERNAL: 'Something went wrong. Please try again.',
};

const TITLES = {
  FORBIDDEN: 'Not allowed',
  INVALID_STATE: 'Not available right now',
  NOT_FOUND: 'Not found',
  INVALID_INPUT: 'Check your input',
  INTERNAL: 'Something went wrong',
  NETWORK: 'Connection problem',
  TIMEOUT: 'Taking longer than expected',
};

const MAX_SAFE_MESSAGE_LENGTH = 200;

/**
 * A server message is "safe" when it is a short single-line string that
 * does not look like a stack trace or raw error dump.
 */
export function isSafeMessage(message) {
  if (typeof message !== 'string') return false;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > MAX_SAFE_MESSAGE_LENGTH) return false;
  if (trimmed.includes('\n')) return false;
  if (/\bat\s.+\(.*:\d+:\d+\)/.test(trimmed)) return false; // stack frame
  if (/^\w*Error:/.test(trimmed)) return false; // "TypeError: ..." dumps
  return true;
}

/** True when trying the same action again might succeed. */
export function isRetryable(code) {
  return RETRYABLE_CODES.includes(code);
}

/**
 * Normalises any failure into `{ code, title, message, retryable }`.
 * Accepts a resolver response, a `{ code, message }` object, an Error,
 * a string, or nothing at all.
 */
export function toDisplayError(errorOrResponse) {
  let code = null;
  let serverMessage = null;

  if (errorOrResponse && typeof errorOrResponse === 'object') {
    // Unwrap a full resolver response.
    const source = errorOrResponse.error && typeof errorOrResponse.error === 'object'
      ? errorOrResponse.error
      : errorOrResponse;
    if (typeof source.code === 'string') code = source.code;
    if (typeof source.message === 'string') serverMessage = source.message;
  } else if (typeof errorOrResponse === 'string') {
    serverMessage = errorOrResponse;
  }

  // Unknown or missing code (including plain Errors from rejected promises)
  // is treated as a transient connection failure we can retry. We do not
  // show raw Error text because it can be technical.
  if (!KNOWN_CODES.includes(code)) {
    code = CLIENT_ERROR_CODES.NETWORK;
    serverMessage = null;
  }

  let message = FIXED_MESSAGES[code];
  if (!message) {
    message = isSafeMessage(serverMessage) ? serverMessage.trim() : FALLBACK_MESSAGES[code];
  }

  return { code, title: TITLES[code], message, retryable: isRetryable(code), details: extractDetails(errorOrResponse, code) };
}

/**
 * Reads `error.details` (a list of reasons, sent with INVALID_INPUT, e.g. by
 * approveQuestions) and keeps only short, safe strings. Always returns an
 * array so views can map over it without checks.
 */
function extractDetails(errorOrResponse, code) {
  if (code !== 'INVALID_INPUT' || !errorOrResponse || typeof errorOrResponse !== 'object') return [];
  const source = errorOrResponse.error && typeof errorOrResponse.error === 'object'
    ? errorOrResponse.error
    : errorOrResponse;
  if (!Array.isArray(source.details)) return [];
  return source.details.filter(isSafeMessage).map((d) => d.trim());
}
