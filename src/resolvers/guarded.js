/**
 * Shared resolver wrapper. Lives in its own file so several resolver files can
 * use it without importing `index.js` (which would create an import cycle).
 */
import { getCallerAccountId, stripIdentityFields, toResolverError } from './identity';

/**
 * Wraps a resolver body so identity is read, the payload is cleaned, and
 * errors are mapped the same way everywhere.
 *
 * Why: identity comes from the signed `req.context`, never from the payload,
 * which the browser controls (R-RE-4.12).
 */
export function guarded(run) {
  return async (req) => {
    try {
      const accountId = getCallerAccountId(req);
      const input = stripIdentityFields(req && req.payload);
      return await run({ req, accountId, input });
    } catch (error) {
      return toResolverError(error);
    }
  };
}
