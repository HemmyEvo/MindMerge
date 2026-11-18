import { invoke } from '@forge/bridge';

// If a resolver has not answered after this long, give up and report TIMEOUT
// so a screen never shows an endless spinner (same limit as useRoundState).
export const CALL_TIMEOUT_MS = 15000;

/**
 * Calls a backend resolver and never throws.
 *
 * Resolvers answer failures with `{ error: { code, message, details } }`, and
 * a network or platform problem rejects the promise. Both become the same
 * `{ ok: false, error }` shape, and `error` can go straight into
 * `toDisplayError`.
 *
 * The caller's identity is never part of the payload: the server reads it from
 * the Forge invocation context.
 *
 * @param {string} name     Resolver name, e.g. 'getRoundState'.
 * @param {object} payload  Plain data only (ids and text).
 * @returns {Promise<{ ok: true, result: any } | { ok: false, error: any }>}
 */
export async function callResolver(name, payload) {
  let timer;
  // The timer settles this promise first when the resolver is too slow.
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, error: { code: 'TIMEOUT' } }), CALL_TIMEOUT_MS);
  });

  const call = (async () => {
    try {
      const result = await invoke(name, payload);
      if (result && result.error) return { ok: false, error: result };
      return { ok: true, result };
    } catch (e) {
      return { ok: false, error: e };
    }
  })();

  try {
    return await Promise.race([call, timeout]);
  } finally {
    // Clear the timer on every exit so no stray timer is left behind.
    clearTimeout(timer);
  }
}
