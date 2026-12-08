/**
 * Phase stepper logic (pure, R-GP-25.20).
 *
 * Maps a round status to one of five steps: Prepare, Answer, Reveal, Agree,
 * Verify. Real status values come from the backend round record:
 * DRAFT, OPEN, CLOSED, REVEALED, RESOLVING, DONE.
 */

/** The five steps, in order. `key` is stable, `label` is the visible text. */
export const PHASE_STEPS = [
  { key: 'prepare', label: 'Discover' },
  { key: 'answer', label: 'Answer' },
  { key: 'reveal', label: 'Reveal' },
  { key: 'agree', label: 'Merge' },
  { key: 'verify', label: 'Verify' },
];

const STEP_BY_STATUS = {
  DRAFT: 0,
  OPEN: 1,
  CLOSED: 1,
  REVEALED: 2,
  RESOLVING: 3,
  DONE: 4,
};

/**
 * Step index for a round status. An unknown or missing status returns 0.
 * The step depends on the status only. The screen (output of `selectScreen`)
 * changes just the label, see `stepLabelFor`.
 *
 * @param {string} status
 * @returns {number} 0 to 4
 */
export function stepFor(status) {
  return Object.prototype.hasOwnProperty.call(STEP_BY_STATUS, status) ? STEP_BY_STATUS[status] : 0;
}

/**
 * Visible label of the current step. The Answer step reads "Waiting" while the
 * viewer has nothing left to answer, and "Comparing" while the round is closed.
 */
export function stepLabelFor(status, screen) {
  const index = stepFor(status);
  if (index === 1) {
    if (status === 'CLOSED') return 'Comparing';
    if (screen === 'WAITING') return 'Waiting';
  }
  return PHASE_STEPS[index].label;
}

/**
 * State of each step for a current index: 'done' before it, 'current' at it,
 * 'todo' after it. A bad index (not an integer from 0 to 4) is treated as 0.
 *
 * @param {number} index
 * @returns {Array<'done'|'current'|'todo'>}
 */
export function stepStates(index) {
  const current = Number.isInteger(index) && index >= 0 && index < PHASE_STEPS.length ? index : 0;
  return PHASE_STEPS.map((_, i) => {
    if (i < current) return 'done';
    if (i === current) return 'current';
    return 'todo';
  });
}
