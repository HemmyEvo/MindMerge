/**
 * Pure helpers for the "Approve and save to Jira" control (task 6.4,
 * R-CE-5.2, R-CE-5.5, R-CE-5.7).
 *
 * No React or Forge imports, so jest can test it. The server
 * (resolutionService.approveExamples) is the real enforcer; these checks only
 * decide what the PM sees and give fast feedback before a round trip.
 */

/** Judge-mode wording (judge-mode spec R-JM-1.7 and R-JM-4.3). */
export const SANDBOX_NOTICE = 'Sandbox, nothing is written to Jira';
export const SANDBOX_DETAIL = 'In a real round, this would be saved to the Jira Issue Property';

/** True for sandbox rounds (R-CE-5.7). */
export function isJudgeRound(state) {
  return Boolean(state && state.round && state.round.mode === 'JUDGE');
}

/**
 * Should the approve control render at all? PM only, round RESOLVING, and
 * the drafting job must not be in flight (a queued job would replace the
 * examples; the server rejects that too).
 */
export function showApproveControl(state) {
  if (!state || !state.isPm || !state.round || state.round.status !== 'RESOLVING') return false;
  const drafting = state.drafting && state.drafting.state;
  return drafting !== 'QUEUED';
}

/**
 * Why the button is disabled, or '' when approval can be attempted.
 * Mirrors the server rule "at least one example" (server stays authoritative).
 *
 * @param {Array} examples The current examples (the live list, not stale state).
 */
export function approveDisabledReason(examples) {
  const count = Array.isArray(examples) ? examples.length : 0;
  return count === 0 ? 'Add at least one example before you can approve.' : '';
}

/** Distinct questions that have at least one example. */
export function questionCount(examples) {
  const list = Array.isArray(examples) ? examples : [];
  return new Set(list.map((e) => e && e.questionId).filter(Boolean)).size;
}

/** "3 examples across 2 questions" with correct singular/plural. */
export function summaryText(examples) {
  const n = Array.isArray(examples) ? examples.length : 0;
  const m = questionCount(examples);
  return `${n} ${n === 1 ? 'example' : 'examples'} across ${m} ${m === 1 ? 'question' : 'questions'}`;
}

/**
 * The sentences explaining what approval does. JUDGE rounds write nothing.
 *
 * @returns {string[]} one string per paragraph.
 */
export function confirmationLines(state) {
  if (isJudgeRound(state)) {
    return [
      `${SANDBOX_NOTICE}. Approving saves the examples to the sandbox alignment only.`,
      `${SANDBOX_DETAIL}.`,
    ];
  }
  return [
    'This writes the agreed examples to the Jira issue as the single source of truth for your team and for AI agents.',
    'You will be recorded as the approver.',
  ];
}

/** True when the last save to Jira failed (PM-only field `round.writeBack`). */
export function lastSaveFailed(state) {
  return Boolean(state && state.round && state.round.writeBack && state.round.writeBack.state === 'FAILED');
}
