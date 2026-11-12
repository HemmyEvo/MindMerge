/**
 * Pure state transitions for useRoundState (R-RE-5.6).
 *
 * Keeping them here (no React) makes the "never an endless spinner" rule
 * testable: every LOAD_START must be followed by LOAD_SUCCESS or
 * LOAD_FAILURE, and both of those leave status !== 'loading'.
 *
 * State shape: { status: 'loading' | 'error' | 'data', data, error }
 */

export const initialRoundState = Object.freeze({ status: 'loading', data: null, error: null });

export function roundStateReducer(state, action) {
  switch (action.type) {
    case 'LOAD_START':
      // Only the spinner variant flips back to "loading"; quiet reloads
      // keep the current screen visible.
      return action.showSpinner ? { ...state, status: 'loading', error: null } : state;

    case 'LOAD_SUCCESS':
      return { status: 'data', data: action.data, error: null };

    case 'LOAD_FAILURE':
      // If we already have data and this was a quiet reload, keep showing
      // the data; the caller still receives the error. Otherwise show the
      // error screen with Try again.
      if (state.data && !action.showSpinner) {
        return { ...state, status: 'data', error: action.error };
      }
      return { ...state, status: 'error', error: action.error };

    default:
      return state;
  }
}
