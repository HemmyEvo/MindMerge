/**
 * Pure helpers for the PM question review list (task 4.1).
 * No React or Forge imports, so they are easy to unit test with jest.
 */

// Matches a Jira issue key such as KAN-12 or ABC1-345.
const JIRA_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/;

/** Lozenge appearance and label for each question origin. */
export const ORIGIN_DISPLAY = {
  AI: { label: 'AI', appearance: 'new' },
  CHECKLIST: { label: 'Checklist', appearance: 'default' },
  PM: { label: 'PM', appearance: 'success' },
};

/** Returns the lozenge info for an origin; unknown values show as-is. */
export function originDisplay(origin) {
  if (origin && ORIGIN_DISPLAY[origin]) return ORIGIN_DISPLAY[origin];
  return { label: origin ? String(origin) : 'Unknown', appearance: 'default' };
}

/**
 * Turns the stored source_refs (strings, or objects from older data) into
 * tag descriptors. Jira issue keys get a relative `/browse/KEY` link, which
 * Jira resolves on the customer's site. Anything else (for example a
 * Confluence page id) is shown as plain text because we cannot build a safe
 * URL for it without more context.
 *
 * @param {Array<string|object>} refs
 * @returns {Array<{ text: string, href?: string }>}
 */
export function toSourceTags(refs) {
  if (!Array.isArray(refs)) return [];
  const seen = new Set();
  const tags = [];
  for (const ref of refs) {
    const raw = typeof ref === 'string' ? ref : ref && (ref.key || ref.title || ref.id || ref.url);
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text || seen.has(text)) continue;
    seen.add(text);
    tags.push(JIRA_KEY_RE.test(text) ? { text, href: `/browse/${text}` } : { text });
  }
  return tags;
}

/** Questions in display order without mutating the input. */
export function sortByPosition(questions) {
  return [...(Array.isArray(questions) ? questions : [])].sort(
    (a, b) => (a.position || 0) - (b.position || 0),
  );
}

/**
 * True when the fallback notice should show (R-QW-3.5): at least one
 * question has origin CHECKLIST. The worker replaces the whole set with
 * checklist questions on fallback, so "any" equals "the set came from the
 * fallback". PM-added questions (origin PM) alone never trigger it, and the
 * notice disappears once the PM has removed every checklist question.
 */
export function shouldShowFallbackNotice(questions) {
  return Array.isArray(questions) && questions.some((q) => q && q.origin === 'CHECKLIST');
}

/**
 * True when the PM should see the review list: PM viewer, DRAFT round and at
 * least one question saved (R-QW-3.1).
 *
 * Exception (R-QW-3.11): after "Regenerate" the OLD questions still exist
 * until the worker replaces them, so while generation is QUEUED (or the push
 * failed) we return false. That sends the PM to the Generating view instead
 * of a stale list that is about to be replaced. READY or null (older rounds)
 * show the list as before.
 */
export function shouldShowReview(state) {
  const generation = state && state.round ? state.round.generation : null;
  return Boolean(
    state &&
      state.isPm === true &&
      state.round &&
      state.round.status === 'DRAFT' &&
      generation !== 'QUEUED' &&
      generation !== 'ENQUEUE_FAILED' &&
      Array.isArray(state.questions) &&
      state.questions.length > 0,
  );
}
