/**
 * Resolver identity helpers (R-RE-4.12).
 *
 * Why: the browser (or an MCP caller) fully controls `req.payload`, so any
 * account ID inside it could be forged. Forge fills `req.context.accountId`
 * itself from the signed invocation, so that is the only identity we trust.
 *
 * Intended use in a resolver (task 5.1):
 *   const accountId = getCallerAccountId(req);
 *   const input = stripIdentityFields(req.payload);
 *   ...catch (e) { return toResolverError(e); }
 */

import { AppError, ErrorCodes, toSafeError } from '../lib/errors';

/** Payload keys that look like an identity claim. They are always discarded. */
export const IDENTITY_FIELDS = Object.freeze([
  'accountId',
  'pmAccountId',
  'actorAccountId',
  'userId',
]);

/**
 * Returns the caller's Atlassian account ID from the Forge invocation context.
 * Throws FORBIDDEN when it is missing (e.g. anonymous or malformed call).
 */
export function getCallerAccountId(req) {
  const accountId = req && req.context && req.context.accountId;
  if (typeof accountId !== 'string' || accountId.length === 0) {
    throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to do this.');
  }
  return accountId;
}

/**
 * Returns a shallow copy of the payload without any identity keys, so a
 * resolver cannot accidentally use a client-supplied account ID.
 * Non-object payloads become an empty object.
 */
export function stripIdentityFields(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {};
  }
  const clean = { ...payload };
  for (const key of IDENTITY_FIELDS) {
    delete clean[key];
  }
  return clean;
}

/**
 * Maps any thrown value to `{ error: { code, message } }`.
 * Reuses `toSafeError` from lib/errors so there is one mapping in the app:
 * AppError keeps its code/message, anything else becomes a generic INTERNAL.
 */
export function toResolverError(error) {
  return toSafeError(error);
}
