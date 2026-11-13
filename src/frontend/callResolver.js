import { invoke } from '@forge/bridge';

/**
 * Calls a backend resolver and never throws.
 *
 * Resolvers answer failures with `{ error: { code, message, details } }`, and
 * a network or platform problem rejects the promise. Both are turned into the
 * same `{ ok: false, error }` shape so views have one path for failures.
 * `error` can go straight into ErrorPanel / toDisplayError.
 *
 * The caller's identity is never part of the payload: the server reads it from
 * the Forge invocation context.
 *
 * @param {string} name     Resolver name, e.g. 'updateQuestion'.
 * @param {object} payload  Plain data only (ids and text).
 * @returns {Promise<{ ok: true, result: object } | { ok: false, error: any }>}
 */
export async function callResolver(name, payload) {
  try {
    const result = await invoke(name, payload);
    if (result && result.error) return { ok: false, error: result };
    return { ok: true, result };
  } catch (e) {
    return { ok: false, error: e };
  }
}
