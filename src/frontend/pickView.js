/**
 * Pure routing function for the issue panel (design.md, "UI" table).
 *
 * It is a plain `.js` file with no React or Forge imports on purpose, so it
 * can be unit tested with jest in a normal Node environment.
 *
 * @param {object|null} state  The object returned by the `getRoundState`
 *   resolver (never an `{ error }` object; the hook handles those).
 * @returns {'START'|'GENERATING'|'ANSWER'|'WAITING'|'REVEAL'|'DONE'|'PLACEHOLDER'}
 *   A view name that `index.jsx` maps to a component.
 */

/** True when every player row that belongs to the viewer is marked done. */
export function isViewerDone(state) {
  const mine = (state.players || []).filter((p) => p.isYou);
  // A viewer with no player row (e.g. a PM who was not added as a player)
  // has nothing to answer, so treat them as done and show the waiting view.
  if (mine.length === 0) return true;
  return mine.every((p) => p.done);
}

export function pickView(state) {
  // No round yet for this issue: offer to start one.
  if (!state || !state.round) return 'START';

  switch (state.round.status) {
    case 'DRAFT':
      return 'GENERATING';
    case 'OPEN':
      return isViewerDone(state) ? 'WAITING' : 'ANSWER';
    case 'CLOSED':
      return 'WAITING';
    case 'REVEALED':
    case 'RESOLVING':
      return 'REVEAL';
    case 'DONE':
      // Agreed examples (task 7.2). Note: getRoundState by issue key never
      // returns a DONE round (it reports "no round"), so on the issue panel
      // this is reached only when a round is loaded by id. The START screen
      // shows the saved examples in the normal case.
      return 'DONE';
    default:
      return 'PLACEHOLDER';
  }
}
