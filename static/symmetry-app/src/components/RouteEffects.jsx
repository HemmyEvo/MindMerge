import { useEffect, useRef } from 'react';
import { useAnnounce } from '../hooks/useAnnounce';
import { routeChangeEffect, routeKey } from '../lib/routeEffects';

/**
 * Renders nothing. On a route change it:
 *   1. scrolls to the top (window, scrollingElement and the `.sy-app` frame,
 *      always instantly, because the app lives in an iframe whose height
 *      varies),
 *   2. moves focus to the first <h1> in #content without scrolling again,
 *   3. announces the page title in the polite live region.
 * For a valid Connections `?section=` the page scrolls its own card, so steps
 * 1 and 2 are skipped and only the announcement is made.
 *
 * The effect depends on `routeKey(route)` only, so polling and data changes
 * (which never change the key) do not trigger it (Requirement 9.5).
 * Must be rendered inside AnnounceProvider.
 */
export default function RouteEffects({ route }) {
  const announce = useAnnounce();
  // Latest values live in refs so the effect re-runs only when the key changes.
  const prevRoute = useRef(route);
  const announceRef = useRef(announce);
  announceRef.current = announce;
  const key = routeKey(route);

  useEffect(() => {
    const prev = prevRoute.current;
    prevRoute.current = route;
    // The first render (page just loaded) and same-key renders give null.
    const effect = routeChangeEffect(prev, route);
    if (!effect) return;

    try {
      if (effect.scroll === 'TOP') {
        // Explicit 'instant' overrides any CSS scroll-behavior.
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        const scroller = document.scrollingElement;
        if (scroller) scroller.scrollTop = 0;
        const app = document.querySelector('.sy-app');
        // scrollIntoView also moves the parent Jira page when embedded.
        if (app && app.scrollIntoView) app.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
      if (effect.focusHeading) {
        const heading = document.querySelector('#content h1');
        if (heading) {
          // tabIndex -1 makes the heading focusable by script but not by Tab.
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      }
    } catch (error) {
      // Scrolling and focus are conveniences; never break navigation.
    }
    if (announceRef.current) announceRef.current(effect.title);
    // `route` is intentionally not a dependency: only the key matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return null;
}
