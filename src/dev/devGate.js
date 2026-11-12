/**
 * Dev-tools gate for the simulated-teammates helper (R-RE-7.1, R-RE-7.2).
 *
 * Why two checks: the Forge variable SYMMETRY_DEV_TOOLS is an explicit opt-in
 * that you set only on the development environment. The invocation context's
 * `environmentType` is a second guard in case the variable is ever copied to
 * production by mistake.
 *
 * FAIL CLOSED (deliberate deviation from the design sketch): the sketch let a
 * missing `environmentType` through, so the variable alone decided. Forge
 * reports `environmentType` as one of DEVELOPMENT, STAGING or PRODUCTION, so
 * a missing or unknown value means something is wrong. We therefore require
 * it to be present AND one of DEVELOPMENT / STAGING. This still satisfies
 * "is not PRODUCTION" (R-RE-7.1) and "fails closed" (R-RE-7.2), and it can
 * never turn dev tools on by accident.
 */

import { AppError, ErrorCodes } from '../lib/errors';

// Environment types where the helper may ever run.
const ALLOWED_ENVIRONMENT_TYPES = new Set(['DEVELOPMENT', 'STAGING']);

/**
 * @param {object} context  The resolver invocation context (`req.context`).
 * @param {object} [env]    Environment variables; injectable for tests.
 * @returns {boolean} true only when both guards pass.
 */
export function isDevToolsEnabled(context, env = process.env) {
  // Exact string match: 'TRUE', ' true' or '' must NOT enable the tools.
  if (!env || env.SYMMETRY_DEV_TOOLS !== 'true') {
    return false;
  }
  if (!context || typeof context !== 'object') {
    return false;
  }
  const { environmentType } = context;
  if (typeof environmentType !== 'string') {
    return false;
  }
  return ALLOWED_ENVIRONMENT_TYPES.has(environmentType.trim().toUpperCase());
}

/**
 * Throws FORBIDDEN unless dev tools are enabled. The message is generic on
 * purpose: it must not reveal whether the variable exists or which check failed.
 */
export function assertDevToolsEnabled(context, env = process.env) {
  if (!isDevToolsEnabled(context, env)) {
    throw new AppError(ErrorCodes.FORBIDDEN, 'This action is not available.');
  }
}
