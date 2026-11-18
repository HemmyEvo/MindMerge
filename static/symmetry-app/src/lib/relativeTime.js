/**
 * Relative "last updated" text for round cards (pure, no DOM, no network).
 *
 * The caller passes `nowMs` (from the `useNow` hook) so the text refreshes
 * with the page tick and tests do not depend on the real clock.
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * @param {string|number|Date|null|undefined} value when the round last changed
 * @param {number} nowMs current time in milliseconds
 * @returns {string} e.g. 'Updated just now', 'Updated 5 min ago', or '' when unknown
 */
export function formatUpdated(value, nowMs) {
  if (value === null || value === undefined || value === '') return '';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';

  // A clock that is a little behind the server must not show a negative age.
  const age = Math.max(0, nowMs - then);

  if (age < MINUTE) return 'Updated just now';
  if (age < HOUR) return `Updated ${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `Updated ${Math.floor(age / HOUR)} h ago`;
  if (age < 7 * DAY) return `Updated ${Math.floor(age / DAY)} d ago`;
  // Older than a week: a plain UTC date is clearer than "40 d ago".
  return `Updated ${new Date(then).toISOString().slice(0, 10)}`;
}
