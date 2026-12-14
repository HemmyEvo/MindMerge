/**
 * Shared resolver wrapper. Lives in its own file so several resolver files can
 * use it without importing `index.js` (which would create an import cycle).
 */
import { getCallerAccountId, stripIdentityFields, toResolverError } from './identity';
import { AppError, ErrorCodes } from '../lib/errors';

function logUnexpectedResolverError(operation, error) {
  const stack = error instanceof Error && typeof error.stack === 'string'
    ? error.stack.split('\n').slice(1)
    : [];
  const responseDetails = error && typeof error === 'object' ? error.responseDetails : null;
  const code = error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
    ? error.code
    : undefined;
  const status = responseDetails && Number.isInteger(responseDetails.status)
    ? responseDetails.status
    : undefined;
  const traceId = responseDetails && typeof responseDetails.traceId === 'string'
    && /^[A-Za-z0-9-]{1,128}$/.test(responseDetails.traceId)
    ? responseDetails.traceId
    : undefined;
  // Error messages and request paths can contain customer data, so omit them.
  console.error(`[MindMerge] ${operation} failed unexpectedly`, {
    name: error instanceof Error ? error.name : typeof error,
    code,
    status,
    traceId,
    stack,
  });
}

/**
 * Wraps a resolver body so identity is read, the payload is cleaned, and
 * errors are mapped the same way everywhere.
 *
 * Why: identity comes from the signed `req.context`, never from the payload,
 * which the browser controls (R-RE-4.12).
 */
export function guarded(run, operation = 'resolver') {
  return async (req) => {
    try {
      const accountId = getCallerAccountId(req);
      const input = stripIdentityFields(req && req.payload);
      return await run({ req, accountId, input });
    } catch (error) {
      if (!(error instanceof AppError) || error.code === ErrorCodes.INTERNAL) {
        logUnexpectedResolverError(operation, error);
      }
      return toResolverError(error);
    }
  };
}
