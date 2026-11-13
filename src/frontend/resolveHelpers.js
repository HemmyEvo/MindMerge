/**
 * Pure visibility rule for the PM's "Resolve" button (R-CE-4.1, R-CE-4.7).
 *
 * No React or Forge imports, so jest can test it. The server is the real
 * enforcer (resolutionService.startResolution is PM-only and REVEALED-only);
 * this only avoids showing a button that would be rejected.
 *
 * @param {object|null} state  getRoundState result ({ round, isPm, ... }).
 * @returns {boolean} true only for the PM on a REVEALED round.
 */
export function shouldShowResolve(state) {
  return Boolean(state && state.isPm === true && state.round && state.round.status === 'REVEALED');
}
