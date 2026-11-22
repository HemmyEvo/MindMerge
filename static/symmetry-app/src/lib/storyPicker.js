// Pure logic for the story picker (search box + project filter + paged results).
// No React and no Forge imports, so it is easy to test.

// Wait this long after the last keystroke before searching, to avoid one request per key.
export const DEBOUNCE_MS = 300;

// Longest search text we send to the backend.
export const MAX_TEXT_LENGTH = 100;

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
