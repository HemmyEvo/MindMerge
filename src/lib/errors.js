/**
 * Shared error type for Symmetry services.
 *
 * Why: resolvers (and later MCP tools) must return structured errors like
 * `{ error: { code, message } }` and must never leak stack traces or internal
 * details to the browser or to AI agents. Services throw `AppError` with one
 * of the known codes; the resolver wrapper converts it with `toSafeError`.
 */

export const ErrorCodes = Object.freeze({
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  INVALID_STATE: 'INVALID_STATE',
  INVALID_INPUT: 'INVALID_INPUT',
  INTERNAL: 'INTERNAL',
});

export class AppError extends Error {
  /**
   * @param {string} code    One of ErrorCodes.
   * @param {string} message Safe, user-facing message (no customer data).
   */
  constructor(code, message) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

/**
 * Converts any thrown value into a safe response object.
 * Unknown errors become INTERNAL with a generic message, so nothing
 * unexpected (stack traces, upstream API bodies) reaches the client.
 */
export function toSafeError(error) {
  if (error instanceof AppError) {
    const safe = { code: error.code, message: error.message };
    if (error.details) safe.details = error.details;
    return { error: safe };
  }
  return { error: { code: ErrorCodes.INTERNAL, message: 'Something went wrong. Please try again.' } };
}
