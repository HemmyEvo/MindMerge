import { useEffect, useState } from 'react';

/**
 * Returns the current time in milliseconds and refreshes it every
 * `intervalMs`, so countdowns re-render. It also refreshes when the tab
 * becomes visible, because timers are throttled in background tabs.
 *
 * @param {number} [intervalMs=1000]
 * @returns {number} Date.now() as of the last tick
 */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!(intervalMs > 0)) return undefined;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, intervalMs);
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);

  return now;
}
