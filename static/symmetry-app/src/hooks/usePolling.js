import { useEffect, useRef } from 'react';

/**
 * Calls `callback` every `delayMs` milliseconds.
 *
 * - `delayMs` of null (or anything that is not a positive number) stops it.
 *   The caller picks the delay with `nextPollDelayMs` from `lib/pollPolicy.js`.
 * - Ticks are skipped while the tab is hidden, and the callback runs once as
 *   soon as the tab becomes visible again (R-GP-9.7).
 * - A rejected callback is ignored so one failed refresh cannot stop polling.
 *
 * @param {() => (void | Promise<any>)} callback
 * @param {number | null} delayMs
 */
export function usePolling(callback, delayMs) {
  // Always call the latest callback without restarting the timer.
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (typeof delayMs !== 'number' || !(delayMs > 0)) return undefined;

    const fire = () => {
      try {
        const result = callbackRef.current();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (e) {
        // Polling is best effort; the next tick tries again.
      }
    };

    const timer = setInterval(() => {
      if (!document.hidden) fire();
    }, delayMs);

    const onVisible = () => {
      if (!document.hidden) fire();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [delayMs]);
}
