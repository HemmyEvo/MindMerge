// Pure logic for the story picker (search box + project filter + paged results).
// No React and no Forge imports, so it is easy to test.

// Wait this long after the last keystroke before searching, to avoid one request per key.
export const DEBOUNCE_MS = 300;

// Longest search text we send to the backend.
export const MAX_TEXT_LENGTH = 100;

// Project key of an issue key: everything before the last "-" ("ABC-12" -> "ABC").
function projectKeyOf(issueKey) {
  if (typeof issueKey !== 'string') return '';
  const i = issueKey.lastIndexOf('-');
  return i > 0 ? issueKey.slice(0, i) : '';
}

// Unique, sorted project keys from the stories loaded so far, as select options.
export function projectOptionsFromStories(stories) {
  if (!Array.isArray(stories)) return [];
  const keys = new Set();
  for (const story of stories) {
    const key = projectKeyOf(story && story.issueKey);
    if (key) keys.add(key);
  }
  return Array.from(keys)
    .sort()
    .map((key) => ({ value: key, label: key }));
}

// Append a new page to the earlier results and drop issues we already have.
// Returns a new array; neither input is changed.
export function mergePages(previous, next) {
  const result = [];
  const seen = new Set();
  const all = [
    ...(Array.isArray(previous) ? previous : []),
    ...(Array.isArray(next) ? next : []),
  ];
  for (const story of all) {
    if (!story || typeof story.issueKey !== 'string') continue;
    if (seen.has(story.issueKey)) continue;
    seen.add(story.issueKey);
    result.push(story);
  }
  return result;
}

// A response is stale when a newer request has been started since it was sent.
export function isStaleResponse(requestId, latestId) {
  return requestId !== latestId;
}

// Trim the search text and cut it to MAX_TEXT_LENGTH characters.
export function normalizeSearchText(text) {
  if (typeof text !== 'string') return '';
  return text.trim().slice(0, MAX_TEXT_LENGTH);
}
