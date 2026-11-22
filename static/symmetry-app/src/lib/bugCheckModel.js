/**
 * Pure helper for the Bug Check page (Requirement 2).
 * The page step comes only from what the server returned.
 */

export const BUG_STEPS = Object.freeze({
  LOADING: 'LOADING',
  START: 'START', // nothing exists yet: show "Start bug check"
  LINK: 'LINK', // NEW: suggest and link a story
  READING: 'READING', // LINKED: private reading form
  PENDING: 'PENDING', // READING_SUBMITTED: comparing, poll
  RESULT: 'RESULT', // COMPLETE
  ERROR: 'ERROR', // any other failure: show Retry
});

// The error may be the resolver envelope ({ error: { code } }) or { code }.
function errorCode(error) {
  if (!error || typeof error !== 'object') return null;
  if (error.error && typeof error.error === 'object') return error.error.code || null;
  return error.code || null;
}

/**
 * @param {{status?: string}|null} view  result of getBugCheck, or null
 * @param {object|null} error            error of the last getBugCheck call
 * @returns {string} one of BUG_STEPS
 */
export function bugCheckStep(view, error) {
  if (error) {
    // NOT_FOUND on read means "not started yet", not a failure.
    return errorCode(error) === 'NOT_FOUND' ? BUG_STEPS.START : BUG_STEPS.ERROR;
  }
  if (!view || typeof view !== 'object') return BUG_STEPS.LOADING;

  switch (view.status) {
    case 'NEW':
      return BUG_STEPS.LINK;
    case 'LINKED':
      return BUG_STEPS.READING;
    case 'READING_SUBMITTED':
      return BUG_STEPS.PENDING;
    case 'COMPLETE':
      return BUG_STEPS.RESULT;
    default:
      return BUG_STEPS.ERROR;
  }
}
