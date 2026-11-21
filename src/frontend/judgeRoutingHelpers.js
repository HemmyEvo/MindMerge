/**
 * Pure helpers for Judge Mode routing (no React or Forge imports, so jest can
 * test them in plain Node).
 */

/**
 * Names the resolver `useRoundState` should call.
 *
 * Why: Judge Mode has its own resolver that finds the viewer's sandbox round
 * by account id, so the panel's real issue key is never involved.
 *
 * @param {{ judge?: boolean }} [options]
 * @returns {'getJudgeRoundState'|'getRoundState'}
 */
export function pickRoundResolver(options) {
  return options && options.judge === true ? 'getJudgeRoundState' : 'getRoundState';
}
