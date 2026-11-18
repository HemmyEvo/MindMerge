/**
 * User names for answer labels (R-GP-10.3, R-GP-10.4, R-GP-18.8).
 *
 * Pure functions, no I/O. The cache is a plain object `{ [accountId]: displayName }`.
 * It is filled from the `getUsers` resolver. If that resolver fails (for example
 * the `read:jira-user` scope is not granted yet), the cache stays empty and every
 * label falls back to the role only.
 *
 * `author` is the result of `answerAuthor` from ../shared/helpers:
 *   { kind: 'user', accountId, role, isYou }  or  { kind: 'text', label, role, isYou }
 */

/**
 * Returns a NEW cache with the names from `users` added. Never mutates `cache`.
 * Entries without a usable account ID or display name are skipped, so a bad
 * response cannot erase a name we already know.
 *
 * @param {Object<string,string>} cache existing cache (may be null)
 * @param {Array<{accountId?: string, displayName?: string}>} users `getUsers` result
 */
export function mergeUsers(cache, users) {
  const next = { ...(cache || {}) };
  if (!Array.isArray(users)) return next;
  for (const user of users) {
    if (!user || typeof user.accountId !== 'string' || user.accountId === '') continue;
    if (typeof user.displayName !== 'string') continue;
    const name = user.displayName.trim();
    if (name === '') continue;
    next[user.accountId] = name;
  }
  return next;
}

/**
 * Text label for one answer author.
 * - user with a cached name: "<name> (<Role>)"
 * - user without a cached name: "<Role>"
 * - text author (simulated or no account): its own label
 * "(you)" is appended when the author is the viewer.
 *
 * @param {object} author result of `answerAuthor`
 * @param {Object<string,string>} cache account ID to display name
 */
export function labelFor(author, cache) {
  const a = author || {};
  let label;
  if (a.kind === 'user') {
    const role = a.role || 'Player';
    const name = cache && Object.prototype.hasOwnProperty.call(cache, a.accountId)
      ? cache[a.accountId]
      : '';
    label = name ? `${name} (${role})` : role;
  } else {
    label = a.label || a.role || 'Player';
  }
  return a.isYou ? `${label} (you)` : label;
}
