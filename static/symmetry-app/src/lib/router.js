/**
 * Pure route table for the Global Page (R-GP-4.2, R-GP-4.4).
 *
 * No React and no @forge/bridge here, so jest can test it in plain Node.
 * `hooks/useRoute.js` feeds paths from `view.createHistory()` into
 * `parsePath` and pushes paths made by `buildPath`.
 *
 * The issue key is checked with the same helper the UI Kit screens use, so
 * both UIs accept exactly the same keys. A bad key never reaches a resolver:
 * it parses as `unknown`, and the shell shows Home with a notice.
 */
import { isValidIssueKey } from '../shared/helpers';

/** Route names. Frozen so no screen can change them by accident. */
export const ROUTES = Object.freeze({
  home: 'home',
  start: 'start',
  round: 'round',
  testCheck: 'testCheck',
  bugCheck: 'bugCheck',
  judge: 'judge',
  rounds: 'rounds',
  settings: 'settings',
  connections: 'connections',
  help: 'help',
  unknown: 'unknown',
});

// Connections cards that may be deep-linked with `?section=`. Anything else is dropped.
const CONNECTIONS_SECTIONS = Object.freeze(['rovo', 'mcp']);

// Fixed paths (routes without params in the path itself).
const STATIC_PATHS = Object.freeze({
  '/': ROUTES.home,
  '/start': ROUTES.start,
  '/test-check': ROUTES.testCheck,
  '/bug-check': ROUTES.bugCheck,
  '/judge': ROUTES.judge,
  '/rounds': ROUTES.rounds,
  '/settings': ROUTES.settings,
  '/connections': ROUTES.connections,
  '/help': ROUTES.help,
});

const ROUND_PREFIX = '/round/';

const TITLES = Object.freeze({
  [ROUTES.home]: 'Home',
  [ROUTES.start]: 'Start an alignment',
  [ROUTES.testCheck]: 'Test Check',
  [ROUTES.bugCheck]: 'Bug Check',
  [ROUTES.judge]: 'MindMerge Challenge',
  [ROUTES.rounds]: 'Rounds',
  [ROUTES.settings]: 'Settings',
  [ROUTES.connections]: 'Connections',
  [ROUTES.help]: 'Help',
  [ROUTES.unknown]: 'Page not found',
});

const UNKNOWN = () => ({ name: ROUTES.unknown, params: {} });

/** Removes a trailing "/" (but keeps the root "/"). */
function stripTrailingSlashes(pathname) {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * Maps old Settings deep links onto the separate pages (R-GP-26.4, 26.5).
 * Pure: takes `{ name, params }` and returns a new `{ name, params }`.
 *   settings + section rovo|mcp -> connections with that section
 *   settings + section help     -> help
 *   settings + section about    -> settings (no section)
 *   settings + anything else    -> settings (no section)
 *   connections                 -> section kept only for rovo|mcp
 * Other routes pass through unchanged.
 */
export function resolveLegacyRoute(route) {
  const name = route && route.name;
  const section = route && route.params && typeof route.params.section === 'string' ? route.params.section : '';
  if (name === ROUTES.settings) {
    if (CONNECTIONS_SECTIONS.includes(section)) return { name: ROUTES.connections, params: { section } };
    if (section === 'help') return { name: ROUTES.help, params: {} };
    return { name: ROUTES.settings, params: {} };
  }
  if (name === ROUTES.connections) {
    return { name, params: CONNECTIONS_SECTIONS.includes(section) ? { section } : {} };
  }
  return route && typeof route === 'object' ? route : UNKNOWN();
}

/**
 * Turns a path such as "/round/SYM-1/" or "/start?issue=SYM-2" into
 * `{ name, params }`. Never throws. Anything unrecognised, including a bad
 * issue key, returns `{ name: 'unknown', params: {} }`.
 */
export function parsePath(path) {
  try {
    if (typeof path !== 'string') return UNKNOWN();

    // Split off the hash and the query string.
    const withoutHash = path.split('#')[0];
    const queryIndex = withoutHash.indexOf('?');
    const rawPath = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
    const query = queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1);

    const pathname = stripTrailingSlashes(rawPath === '' ? '/' : rawPath);
    if (!pathname.startsWith('/')) return UNKNOWN();

    if (Object.prototype.hasOwnProperty.call(STATIC_PATHS, pathname)) {
      const name = STATIC_PATHS[pathname];
      if (name === ROUTES.start) {
        // `issue` only pre-fills the form. Invalid values are dropped.
        const issue = (new URLSearchParams(query).get('issue') || '').trim();
        return { name, params: isValidIssueKey(issue) ? { issue } : {} };
      }
      if (name === ROUTES.settings || name === ROUTES.connections) {
        // Read `section` as a string; resolveLegacyRoute decides what to keep.
        const section = (new URLSearchParams(query).get('section') || '').trim();
        return resolveLegacyRoute({ name, params: section ? { section } : {} });
      }
      return { name, params: {} };
    }

    if (pathname.startsWith(ROUND_PREFIX)) {
      // Extra segments ("SYM-1/x") fail the key check, so they are unknown.
      const issueKey = pathname.slice(ROUND_PREFIX.length);
      if (isValidIssueKey(issueKey)) {
        return { name: ROUTES.round, params: { issueKey } };
      }
    }
    return UNKNOWN();
  } catch (e) {
    return UNKNOWN();
  }
}

/**
 * Builds the path for a route. Inverse of `parsePath` for valid input.
 * Invalid input (unknown name, bad key) returns "/" so a link never carries
 * a bad key.
 */
export function buildPath(name, params) {
  const p = params || {};
  switch (name) {
    case ROUTES.home:
      return '/';
    case ROUTES.start:
      return isValidIssueKey(p.issue) ? `/start?issue=${encodeURIComponent(p.issue)}` : '/start';
    case ROUTES.round:
      return isValidIssueKey(p.issueKey) ? `${ROUND_PREFIX}${p.issueKey}` : '/';
    case ROUTES.testCheck:
      return '/test-check';
    case ROUTES.bugCheck:
      return '/bug-check';
    case ROUTES.judge:
      return '/judge';
    case ROUTES.rounds:
      return '/rounds';
    case ROUTES.settings: {
      // Settings keeps no section. A legacy `section` is mapped to its new page.
      const mapped = resolveLegacyRoute({ name, params: p });
      return mapped.name === ROUTES.settings ? '/settings' : buildPath(mapped.name, mapped.params);
    }
    case ROUTES.connections:
      return CONNECTIONS_SECTIONS.includes(p.section) ? `/connections?section=${p.section}` : '/connections';
    case ROUTES.help:
      return '/help';
    default:
      return '/';
  }
}

/** Page title for a parsed route (`{ name, params }`). Never throws. */
export function titleFor(route) {
  const name = route && route.name;
  if (name === ROUTES.round) {
    const key = route.params && route.params.issueKey;
    return isValidIssueKey(key) ? `Round ${key}` : TITLES[ROUTES.unknown];
  }
  return Object.prototype.hasOwnProperty.call(TITLES, name) ? TITLES[name] : TITLES[ROUTES.unknown];
}
