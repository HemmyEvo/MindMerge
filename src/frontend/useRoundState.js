import { useCallback, useEffect, useReducer, useRef } from 'react';
import { invoke } from '@forge/bridge';
import { initialRoundState, roundStateReducer } from './roundStateReducer';
import { toDisplayError } from './errorHelpers';
import { pickRoundResolver } from './judgeRoutingHelpers';

// If the resolver has not answered after this long, stop the spinner and
// offer "Try again" (R-RE-5.6: never an endless spinner).
export const LOAD_TIMEOUT_MS = 15000;

/**
 * Hook that loads the round state for the current issue.
 *
 * Why `invoke('getRoundState', {})` with an empty payload (issue panel): the
 * resolver reads the issue key from the signed Forge context on the server,
 * so the browser cannot point the panel at a different issue.
 *
 * The optional `issueKey` argument is for the full-page view only (a project
 * page has no context issue). It is a lookup hint; the server still enforces
 * PM / invited-player membership.
 *
 * Resolvers never throw to the UI. They return `{ error: { code, message } }`
 * (see resolvers/index.js), so we check for that shape as well as for a
 * rejected promise (network or platform failure) and for a timeout.
 *
 * Spinner safety: every load ends in LOAD_SUCCESS or LOAD_FAILURE inside a
 * try/catch/finally, and a timer rejects the call after LOAD_TIMEOUT_MS, so
 * `status` cannot stay 'loading' forever.
 *
 * @returns {{
 *   status: 'loading' | 'error' | 'data',
 *   data: object | null,    // the getRoundState result once loaded
 *   error: object | null,   // normalised display error (see errorHelpers)
 *   reload: () => Promise<void>,  // quiet refetch; keeps the screen visible and
 *                                 // REJECTS with a display error if it fails
 *   retry: () => Promise<void>,   // refetch from a clean loading state; never rejects
 * }}
 */
export function useRoundState(issueKey, options) {
  // Judge Mode loads the sandbox round through its own resolver.
  const isJudge = !!(options && options.judge === true);
  const resolverName = pickRoundResolver({ judge: isJudge });
  const [state, dispatch] = useReducer(roundStateReducer, initialRoundState);
  // Each load gets a number. A late answer from an older load (for example
  // one that already timed out) is ignored so it cannot overwrite newer state.
  const latestRequest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (showSpinner) => {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    const isCurrent = () => mounted.current && latestRequest.current === requestId;

    if (isCurrent()) dispatch({ type: 'LOAD_START', showSpinner });

    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ error: { code: 'TIMEOUT' } }), LOAD_TIMEOUT_MS);
    });

    let failure = null;
    try {
      // On the issue panel `issueKey` is undefined and the payload stays empty.
      // On the full-page view (a project page) there is no context issue, so
      // the key is sent as a lookup hint. The server still checks PM / invited
      // player membership, so the hint grants nothing.
      // Judge Mode never sends an issue key: the sandbox is found by account.
      const payload = issueKey && !isJudge ? { issueKey } : {};
      const result = await Promise.race([invoke(resolverName, payload), timeout]);
      if (result && result.error) {
        failure = toDisplayError(result);
      } else if (isCurrent()) {
        dispatch({ type: 'LOAD_SUCCESS', data: result });
      }
    } catch (e) {
      failure = toDisplayError(e);
    } finally {
      clearTimeout(timer); // no stray timer after the call settles
    }

    if (failure) {
      if (isCurrent()) dispatch({ type: 'LOAD_FAILURE', error: failure, showSpinner });
      // Quiet reloads report the failure to the calling view; spinner loads
      // are reported through `status === 'error'` instead.
      if (!showSpinner) throw failure;
    }
  }, [issueKey, isJudge, resolverName]);

  // Load once when the panel mounts (and again if the issue key changes). `.catch` is only a safety net: spinner
  // loads already turn failures into state.
  useEffect(() => {
    load(true).catch(() => {});
  }, [load]);

  const reload = useCallback(() => load(false), [load]);
  const retry = useCallback(() => load(true), [load]);

  return { status: state.status, data: state.data, error: state.error, reload, retry };
}
