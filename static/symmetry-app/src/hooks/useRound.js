import { useCallback, useEffect, useReducer, useRef } from 'react';
import { initialRoundState, roundStateReducer, toDisplayError } from '../shared/helpers';
import { getRoundState } from '../api/resolvers';

/**
 * Loads the round state for one issue key.
 *
 * This is `useRoundState` from the UI Kit app, rebuilt on the local API layer
 * (the original imports its own copy of the Forge bridge). The reducer is the
 * shared one, so quiet reloads keep the current screen visible.
 *
 * The key is only a lookup hint. The server still checks that the caller is
 * the PM or an invited player.
 *
 * The 15-second spinner limit lives in `api/client.js` (a slow call resolves
 * to a TIMEOUT error), so `status` cannot stay 'loading' forever.
 *
 * The state also reloads when the browser tab becomes visible again, because
 * the round may have moved on while the tab was in the background (R-GP-9.7).
 *
 * @param {string | null | undefined} issueKey  Validated key, or empty to do nothing.
 * @returns {{
 *   status: 'loading' | 'error' | 'data',
 *   data: object | null,           // getRoundState result once loaded
 *   error: object | null,          // display error
 *   reload: () => Promise<void>,   // quiet refetch; REJECTS with a display error on failure
 *   retry: () => Promise<void>,    // refetch from a clean loading state; never rejects
 * }}
 */
export function useRound(issueKey) {
  const [state, dispatch] = useReducer(roundStateReducer, initialRoundState);
  // A late answer from an older load must not overwrite newer state.
  const latestRequest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (showSpinner) => {
      if (!issueKey) return;
      const requestId = latestRequest.current + 1;
      latestRequest.current = requestId;
      const isCurrent = () => mounted.current && latestRequest.current === requestId;

      if (isCurrent()) dispatch({ type: 'LOAD_START', showSpinner });

      const outcome = await getRoundState(issueKey);
      if (outcome && outcome.ok) {
        if (isCurrent()) dispatch({ type: 'LOAD_SUCCESS', data: outcome.result });
        return;
      }

      const failure = toDisplayError(outcome ? outcome.error : undefined);
      if (isCurrent()) dispatch({ type: 'LOAD_FAILURE', error: failure, showSpinner });
      // Quiet reloads report the failure to the caller; spinner loads show it
      // through `status === 'error'` instead.
      if (!showSpinner) throw failure;
    },
    [issueKey]
  );

  // Load on mount and whenever the key changes.
  useEffect(() => {
    load(true).catch(() => {});
  }, [load]);

  // Quiet reload when the tab comes back to the foreground.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) load(false).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // Quiet background poll so participants see PM actions without manual refresh.
  const activeRoundStatus =
    state.status === 'data' && state.data && state.data.round ? state.data.round.status : null;
  useEffect(() => {
    if (!issueKey || !activeRoundStatus || activeRoundStatus === 'DONE') return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) load(false).catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [issueKey, activeRoundStatus, load]);

  const reload = useCallback(() => load(false), [load]);
  const retry = useCallback(() => load(true), [load]);

  return { status: state.status, data: state.data, error: state.error, reload, retry };
}
