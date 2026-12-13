/**
 * Display labels for scored stories on the Rounds page, shared by the story
 * table and its Details dialog (kept here so neither imports the other).
 */

/** Readiness status -> chip text and tone. */
export const STATUS_TAG = {
  NEEDS_ROUND: { label: 'Needs a round', tone: 'warning' },
  ROUND_OPEN: { label: 'Round in progress', tone: 'info' },
  AGREED: { label: 'Agreed', tone: 'success' },
  NOT_NEEDED: { label: 'Not needed', tone: 'success' },
  SKIPPED: { label: 'Skipped by PM', tone: 'neutral' },
  // The story changed after the team agreed, so the old agreement is not reused.
  OUT_OF_DATE: { label: 'Stale – story changed', tone: 'danger' },
};

/** Sprint membership -> short label. */
export const SPRINT_LABEL = { ACTIVE: 'Current sprint', FUTURE: 'Upcoming sprint' };

/** Chip for one story's readiness status; unknown statuses never crash the page. */
export function statusTagOf(story) {
  const status = story && story.readiness ? story.readiness.status : '';
  return STATUS_TAG[status] || { label: status || 'Unknown', tone: 'neutral' };
}
