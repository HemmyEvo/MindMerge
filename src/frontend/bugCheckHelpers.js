/**
 * Pure helpers for the Bug check view (R-TB-4.5, R-TB-5.1, R-TB-6.5, R-TB-7.1).
 *
 * No React or Forge imports, so this file is trivially unit tested.
 */

// Mirrors the server limit in bugCheckService. The server stays the gatekeeper.
export const MAX_READING_LENGTH = 4000;

/**
 * Is the issue the panel is open on a Bug? (R-TB-4.8)
 *
 * For `jira:issuePanel`, `useProductContext()` returns
 * `{ extension: { issue: { key, id, type, typeId } } }` where `type` is the
 * issue type NAME (for example "Bug"). A `{ name }` object is also accepted
 * in case the shape differs. Returns false for a missing or odd context.
 *
 * @param {object|undefined|null} context  Result of useProductContext().
 */
export function isBugIssueType(context) {
  const issue = context && context.extension && context.extension.issue;
  if (!issue) return false;
  const type = issue.type;
  const name = type && typeof type === 'object' ? type.name : type;
  return typeof name === 'string' && name.trim().toLowerCase() === 'bug';
}

/**
 * Which step of the bug check should the panel show?
 *
 *   null / unknown    -> 'START'   (no bug check record yet; getBugCheck gave NOT_FOUND)
 *   NEW               -> 'LINK'    (choose the story this bug belongs to)
 *   LINKED            -> 'READING' (developer writes their private reading)
 *   READING_SUBMITTED -> 'WAITING' (comparison is running)
 *   COMPLETE          -> 'VERDICT'
 *
 * @param {object|null} view  getBugCheck result, or null when there is none.
 */
export function pickBugStep(view) {
  const status = view && typeof view === 'object' ? view.status : null;
  switch (status) {
    case 'NEW':
      return 'LINK';
    case 'LINKED':
      return 'READING';
    case 'READING_SUBMITTED':
      return 'WAITING';
    case 'COMPLETE':
      return 'VERDICT';
    default:
      return 'START';
  }
}

/** True when the developer should clarify with QA first (R-TB-6.5). */
export function needsClarify(verdict) {
  return verdict === 'DIFFERENT' || verdict === 'UNCLEAR';
}

/** Lozenge label and colour for a verdict. Unknown values look neutral. */
export function verdictAppearance(verdict) {
  switch (verdict) {
    case 'SAME':
      return { label: 'Same', appearance: 'success' };
    case 'DIFFERENT':
      return { label: 'Different', appearance: 'removed' };
    case 'UNCLEAR':
      return { label: 'Unclear', appearance: 'moved' };
    default:
      return { label: 'Unknown', appearance: 'default' };
  }
}

/** Options for the override Select. */
export const VERDICT_OPTIONS = [
  { label: 'Same', value: 'SAME' },
  { label: 'Different', value: 'DIFFERENT' },
  { label: 'Unclear', value: 'UNCLEAR' },
];

/** Fast client-side check of the reading text. Returns an error message or null. */
export function validateReading(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  if (!value) return 'Describe what you think is broken.';
  if (value.length > MAX_READING_LENGTH) return `Keep it under ${MAX_READING_LENGTH} characters.`;
  return null;
}

/** Story keys look like ABC-123 (same shape the server accepts). */
export function isValidStoryKey(key) {
  return typeof key === 'string' && /^[A-Z][A-Z0-9_]*-\d+$/.test(key.trim().toUpperCase());
}

/**
 * Picks the story key to link: a typed key wins over the selected suggestion.
 * Returns an upper-cased key or null.
 */
export function chooseStoryKey(selected, typed) {
  const manual = typeof typed === 'string' ? typed.trim().toUpperCase() : '';
  const candidate = manual || (typeof selected === 'string' ? selected.trim().toUpperCase() : '');
  return isValidStoryKey(candidate) ? candidate : null;
}
