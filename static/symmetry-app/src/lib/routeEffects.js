/**
 * Pure logic for what should happen when the route changes (Requirement 9).
 *
 * No React and no DOM here, so jest can test it in plain Node.
 * `components/RouteEffects.jsx` reads the result and does the scrolling,
 * focusing and announcing.
 *
 * The page title comes from `router.js` (the same source the shell uses for
 * the browser tab title), so the announced title and the tab title match.
 */
import { ROUTES, buildPath, titleFor } from './router';

// Re-exported so callers can import everything route-effect related from here.
export { titleFor };

// Connections cards that `ConnectionsView` scrolls to by itself.
const SECTION_VALUES = ['rovo', 'mcp'];

/**
 * A string that is equal for the same screen and query, and different
 * otherwise. Polling and data changes never change it (Requirement 9.5).
 * Never throws.
 */
export function routeKey(route) {
  const name = route && route.name;
  return buildPath(name, route && route.params);
}

/** True for the Connections route with a valid `?section=` value. */
function isConnectionsSection(route) {
  return Boolean(
    route &&
      route.name === ROUTES.connections &&
      route.params &&
      SECTION_VALUES.includes(route.params.section)
  );
}

/**
 * What to do when the route goes from `prev` to `next`.
 *   - Same route key: `null` (do nothing).
 *   - Connections with a valid section: scroll 'SECTION', no heading focus.
 *     The page scrolls its own card; the title is still announced.
 *   - Anything else: scroll 'TOP', focus the heading.
 * `title` is always the title of `next` and is never empty.
 */
export function routeChangeEffect(prev, next) {
  if (routeKey(prev) === routeKey(next)) return null;
  const title = titleFor(next) || titleFor(null);
  if (isConnectionsSection(next)) {
    return { scroll: 'SECTION', focusHeading: false, title };
  }
  return { scroll: 'TOP', focusHeading: true, title };
}
