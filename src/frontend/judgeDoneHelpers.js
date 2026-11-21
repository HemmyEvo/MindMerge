/**
 * Pure helper for the Judge Mode final view (task 4.6).
 * Plain JS with no Forge or React imports so jest can test it in Node.
 */

/** Shown on a finished sandbox round, where a real round would write to Jira. */
export const JUDGE_DONE_MESSAGE = 'In a real round, this would be saved to the Jira Issue Property';

/**
 * @param {{ mode?: string }|null|undefined} round  `state.round` from getRoundState.
 * @returns {string|null} The notice text for a Judge round, otherwise null.
 */
export function judgeDoneMessage(round) {
  return round && round.mode === 'JUDGE' ? JUDGE_DONE_MESSAGE : null;
}
