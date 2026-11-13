/**
 * Pure helpers for the full-page reveal view (`revealPage.jsx`, task 4.8).
 *
 * No React or Forge imports on purpose, so jest can test them in plain Node.
 *
 * Security reminder (design.md, "Full-page reveal view"): the `?issue=` value
 * comes from a URL that the user can edit. It is ONLY a lookup hint. The server
 * decides who may see a round (PM or invited player) on every call.
 */

/**
 * Jira issue key: project key (a letter, then letters/digits/underscore) + "-" + number.
 * Uppercase only, because Jira keys are uppercase. Anything else is rejected
 * before it is ever sent to a resolver.
 */
export const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,9}$/;

/** True when `value` is a string that looks like a Jira issue key. */
export function isValidIssueKey(value) {
  return typeof value === 'string' && ISSUE_KEY_PATTERN.test(value);
}

/**
 * Reads `issue` from a query string such as "?issue=SYM-1&x=2" (the shape of
 * `history.location.search`). Returns a valid key or null. Never throws.
 */
export function issueKeyFromSearch(search) {
  if (typeof search !== 'string' || search.length === 0) return null;
  try {
    const value = new URLSearchParams(search).get('issue');
    const trimmed = value ? value.trim() : '';
    return isValidIssueKey(trimmed) ? trimmed : null;
  } catch (e) {
    return null;
  }
}

/**
 * Reads `issue` from the full page URL the extension context gives us
 * (`extension.location`). Relative strings are accepted too: they are resolved
 * against a dummy base, because only the query string matters here.
 * Returns a valid key or null. Never throws.
 */
export function issueKeyFromLocation(location) {
  if (typeof location !== 'string' || location.length === 0) return null;
  try {
    const url = new URL(location, 'https://placeholder.invalid');
    return issueKeyFromSearch(url.search);
  } catch (e) {
    return null;
  }
}

/**
 * Picks the issue key hint: the extension `location` first, then the
 * `view.createHistory()` search string as a backup.
 *
 * @param {{ location?: string, search?: string }} sources
 * @returns {string|null} a valid issue key, or null (then the page shows the list)
 */
export function pickIssueKey({ location, search } = {}) {
  return issueKeyFromLocation(location) || issueKeyFromSearch(search);
}

/**
 * Chooses what the page shows for a loaded `getRoundState` result.
 * Mirrors `pickView` for the issue panel.
 *
 * @returns {'NO_ROUND'|'NOT_REVEALED'|'REVEAL'|'RESOLUTION'|'AGREED'}
 *   Note: getRoundState by issue key reports a DONE round as "no round"
 *   (NO_ROUND), so the page shows saved examples for NO_ROUND too.
 */
export function pickRevealPageView(state) {
  if (!state || !state.round) return 'NO_ROUND';

  switch (state.round.status) {
    case 'REVEALED':
      return 'REVEAL';
    case 'RESOLVING':
      // Task 5.6: ResolutionView (with the reveal view on a second tab).
      return 'RESOLUTION';
    case 'DONE':
      // Task 7.2: AgreedExamplesView (with the reveal view on a second tab).
      return 'AGREED';
    default:
      // DRAFT, OPEN, CLOSED (or an unknown status): nothing is revealed yet.
      // The server sends no answers in these states, so there is nothing to show.
      return 'NOT_REVEALED';
  }
}

/** Short label for a round status in the fallback list. */
export function statusLabel(status) {
  switch (status) {
    case 'DRAFT':
      return 'Preparing';
    case 'OPEN':
      return 'Answering';
    case 'CLOSED':
      return 'Comparing';
    case 'REVEALED':
      return 'Revealed';
    case 'RESOLVING':
      return 'Resolving';
    case 'DONE':
      return 'Done';
    default:
      return String(status || 'Unknown');
  }
}
