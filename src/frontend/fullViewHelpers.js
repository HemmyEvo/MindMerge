import { router } from '@forge/bridge';
import { FULL_VIEW_MODULE_KEY } from './constants';

/**
 * Pure helpers for the "Open full view" button (task 4.9, R-CE-2.8, R-CE-2.10).
 * No React in here so jest can test them directly.
 */

/** Round statuses that have reveal content worth opening on the wide page. */
const FULL_VIEW_STATUSES = ['REVEALED', 'RESOLVING', 'DONE'];

/**
 * Reads the project key and issue key from the Forge product context.
 * Returns nulls when the context is missing or incomplete.
 */
export const readKeysFromContext = (context) => {
  const extension = context && context.extension;
  const projectKey = extension && extension.project && extension.project.key;
  const issueKey = extension && extension.issue && extension.issue.key;
  return {
    projectKey: typeof projectKey === 'string' && projectKey ? projectKey : null,
    issueKey: typeof issueKey === 'string' && issueKey ? issueKey : null,
  };
};

/**
 * Visibility rule: show the button only for REVEALED, RESOLVING or DONE
 * rounds, and only when both keys are known (we cannot build a link without
 * them).
 */
export const shouldShowFullViewLink = (roundStatus, projectKey, issueKey) =>
  FULL_VIEW_STATUSES.includes(roundStatus) && Boolean(projectKey) && Boolean(issueKey);

/**
 * Builds the NavigationLocation for the project page. The page reads
 * `?issue=` from its own URL (task 4.8). The key is URL-encoded because it
 * ends up in a query string.
 */
export const buildFullViewLocation = (projectKey, issueKey) => ({
  target: 'module',
  moduleKey: FULL_VIEW_MODULE_KEY,
  projectKey,
  path: `/?issue=${encodeURIComponent(issueKey)}`,
});

/**
 * Opens the full view in a new tab. Never throws: returns `{ ok: true }` or
 * `{ ok: false, error }` so the caller can show a small message instead of
 * crashing the panel.
 */
export const openFullView = async (projectKey, issueKey) => {
  try {
    await router.open(buildFullViewLocation(projectKey, issueKey));
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
};
