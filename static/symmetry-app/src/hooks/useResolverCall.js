import { useCallback, useEffect, useRef, useState } from 'react';
import { toDisplayError } from '../shared/helpers';
import { CALL_TIMEOUT_MS } from '../api/client';

/**
 * Runs one function from `api/resolvers.js` and tracks its progress.
 *
 * `fn` must resolve to `{ ok: true, result }` or `{ ok: false, error }` (what
 * `callResolver` returns). Errors are turned into display errors here so
 * screens can pass them straight to ErrorPanel.
 *
 * Spinner safety: the call is raced against a timer, so `status` cannot stay
 * 'loading' forever (R-GP-4.14). A late answer from an older call, or from
 * after unmount, is ignored.
 *
 * @param {(...args: any[]) => Promise<{ok: boolean, result?: any, error?: any}>} fn
 * @returns {{
 *   status: 'idle' | 'loading' | 'success' | 'error',
 *   data: any,            // result of the last successful call
 *   error: object | null, // display error of the last failed call
 *   run: (...args: any[]) => Promise<{ok: boolean, result?: any, error?: object}>, // never rejects
 *   retry: () => Promise<any>, // run again with the last arguments
 * }}
 */
export function useResolverCall(fn) {
  const [state, setState] = useState({ status: 'idle', data: null, error: null });
  // Keep the latest fn without making `run` change on every render.
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const lastArgs = useRef([]);
  const latestCall = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (...args) => {
    lastArgs.current = args;
    const callId = latestCall.current + 1;
    latestCall.current = callId;
    const isCurrent = () => mounted.current && latestCall.current === callId;

    setState((prev) => ({ status: 'loading', data: prev.data, error: null }));

    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, error: { code: 'TIMEOUT' } }), CALL_TIMEOUT_MS);
    });

    let outcome;
    try {
      outcome = await Promise.race([fnRef.current(...args), timeout]);
    } catch (e) {
      outcome = { ok: false, error: e };
    } finally {
      clearTimeout(timer);
    }

    if (outcome && outcome.ok) {
      if (isCurrent()) setState({ status: 'success', data: outcome.result, error: null });
      return { ok: true, result: outcome.result };
    }
    const error = toDisplayError(outcome ? outcome.error : undefined);
    if (isCurrent()) setState({ status: 'error', data: null, error });
    return { ok: false, error };
  }, []);

  const retry = useCallback(() => run(...lastArgs.current), [run]);

  return { status: state.status, data: state.data, error: state.error, run, retry };
}
