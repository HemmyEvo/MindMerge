/**
 * Audit trail (R-RE-1.6).
 *
 * Every state-changing action (round created, status changed, player invited,
 * answer submitted, answer rejected, ...) appends ONE entry here. An entry says
 * who did what, to which round, and when. It never contains answer text, so the
 * log can be shown to admins without breaking answer privacy (R-RE-4.6).
 *
 * How services use it:
 *
 *   import { writeAudit, ActorType, AuditAction } from './audit';
 *
 *   await writeAudit({
 *     action: AuditAction.ROUND_STATUS_CHANGED,
 *     actorAccountId: req.context.accountId,   // never from the payload (R-RE-4.12)
 *     actorType: ActorType.HUMAN,
 *     roundId: round.id,
 *     mode: round.mode,                         // JUDGE rounds are tagged sandbox
 *     detail: { from: 'OPEN', to: 'CLOSED' },
 *   });
 *
 * Storage goes through getRepository().appendAudit, so this file works the same
 * on Forge SQL and on the KVS fallback.
 */
import { randomUUID } from 'crypto';
import { getRepository } from '../storage/repository';
import { AppError, ErrorCodes } from '../lib/errors';

/** Who performed the action. HUMAN = a Jira user, AI = an MCP agent, APP = Symmetry itself. */
export const ActorType = Object.freeze({
  HUMAN: 'HUMAN',
  AI: 'AI',
  APP: 'APP',
});

/**
 * Known action names. Using constants (not free strings) keeps the log easy to
 * query and stops typos. Add new names here as new services appear.
 */
export const AuditAction = Object.freeze({
  ALL_LIVE_ROUNDS_RESET: 'ALL_LIVE_ROUNDS_RESET',
  ROUND_CREATED: 'ROUND_CREATED',
  ROUND_STATUS_CHANGED: 'ROUND_STATUS_CHANGED',
  ROUND_STALE_DETECTED: 'ROUND_STALE_DETECTED',
  ROUND_STALE_CONFIRMED: 'ROUND_STALE_CONFIRMED',
  PLAYER_INVITED: 'PLAYER_INVITED',
  PLAYER_INVITE_REJECTED: 'PLAYER_INVITE_REJECTED', // R-RE-4.4: non-PM caller tried to invite
  QUESTIONS_SAVED: 'QUESTIONS_SAVED',
  ANSWER_SUBMITTED: 'ANSWER_SUBMITTED',
  ANSWER_REJECTED: 'ANSWER_REJECTED', // R-RE-4.8: non-invited user or round not OPEN
  ROUND_CLOSED: 'ROUND_CLOSED',
  ROUND_CLOSE_REJECTED: 'ROUND_CLOSE_REJECTED', // R-RE-4.11: non-PM caller tried to close
  QUESTION_EDITED: 'QUESTION_EDITED', // R-QW-3.10: detail keeps the original text
  QUESTION_ADDED: 'QUESTION_ADDED', // R-QW-3.2
  QUESTION_REMOVED: 'QUESTION_REMOVED', // R-QW-3.2: detail keeps the removed text
  QUESTIONS_REGENERATION_REQUESTED: 'QUESTIONS_REGENERATION_REQUESTED', // R-QW-3.4: PM asked for a new question set
  QUESTION_EDIT_REJECTED: 'QUESTION_EDIT_REJECTED', // R-QW-3.9: non-PM caller or round not DRAFT
  QUESTIONS_APPROVED: 'QUESTIONS_APPROVED', // R-QW-3.8: PM approved; detail has question ids and time limit, no answers
  QUESTIONS_APPROVAL_REJECTED: 'QUESTIONS_APPROVAL_REJECTED', // R-QW-3.3/3.6: approval blocked by validation
  SIMULATED_PLAYERS_ADDED: 'SIMULATED_PLAYERS_ADDED', // R-RE-7.10
  SIMULATED_ANSWERS_WRITTEN: 'SIMULATED_ANSWERS_WRITTEN', // R-RE-7.10
  COMPARISON_RETRY_REQUESTED: 'COMPARISON_RETRY_REQUESTED', // task 8.2: PM re-queued a stuck comparison; no answer text
  COMPARISON_RETRY_REJECTED: 'COMPARISON_RETRY_REJECTED', // task 8.2: non-PM caller, wrong status, or too soon
  VERDICT_OVERRIDDEN: 'VERDICT_OVERRIDDEN', // R-CE-3.4: detail has questionId, from, to, actorRole
  VERDICT_OVERRIDE_REJECTED: 'VERDICT_OVERRIDE_REJECTED', // R-CE-3.5: non-invited caller, role rule, or wrong round status
  RESOLUTION_STARTED: 'RESOLUTION_STARTED', // R-CE-4.1: PM moved the round REVEALED -> RESOLVING
  RESOLUTION_REJECTED: 'RESOLUTION_REJECTED', // R-CE-4.7: non-PM caller, or round not in the right status
  DECISIONS_SAVED: 'DECISIONS_SAVED', // R-CE-4.2/4.3: PM saved decisions; detail has counts only, never answer text
  EXAMPLES_DRAFTED: 'EXAMPLES_DRAFTED', // R-CE-4.4: drafting worker saved examples; detail has counts and origin only
  EXAMPLE_EDITED: 'EXAMPLE_EDITED', // R-CE-4.6: PM edited a drafted example; detail keeps the original given/when/then
  EXAMPLE_ADDED: 'EXAMPLE_ADDED', // R-CE-4.6: PM added an example
  EXAMPLE_REMOVED: 'EXAMPLE_REMOVED', // R-CE-4.6: PM deleted an example; detail keeps the original given/when/then
  EXAMPLES_APPROVED: 'EXAMPLES_APPROVED', // R-CE-5.2: PM approved; detail has approver, timestamp, counts, supersedes, sandbox flag
  EXAMPLES_APPROVAL_FAILED: 'EXAMPLES_APPROVAL_FAILED', // R-CE-5.5: write-back failed; detail has stage and error code only
  JUDGE_ROUND_STARTED: 'JUDGE_ROUND_STARTED', // Judge Mode: sandbox round seeded for a viewer; detail has issueKey only
  JUDGE_ROUND_RESET: 'JUDGE_ROUND_RESET', // Judge Mode: viewer reset their sandbox round
  // Test check and bug check. Detail holds ids, labels, and counts only, never test or reading text.
  TEST_CHECK_CREATED: 'TEST_CHECK_CREATED',
  TEST_CHECK_RELEASED: 'TEST_CHECK_RELEASED', // a waiting check was released when examples were approved
  TEST_CHECK_COMPLETED: 'TEST_CHECK_COMPLETED',
  TEST_CHECK_STALE_REPORTED: 'TEST_CHECK_STALE_REPORTED',
  TEST_LABEL_OVERRIDDEN: 'TEST_LABEL_OVERRIDDEN',
  BUG_CHECK_CREATED: 'BUG_CHECK_CREATED',
  BUG_STORY_LINKED: 'BUG_STORY_LINKED',
  BUG_READING_SUBMITTED: 'BUG_READING_SUBMITTED',
  BUG_CHECK_COMPLETED: 'BUG_CHECK_COMPLETED',
  BUG_VERDICT_OVERRIDDEN: 'BUG_VERDICT_OVERRIDDEN',
  MCP_TOOL_CALLED: 'MCP_TOOL_CALLED', // R-MCP-2.5: one entry per MCP/Rovo tool call; detail has tool, outcome, code, ms. Never input text
  // Round skipped / unskipped by PM (M9).
  ROUND_SKIPPED: 'ROUND_SKIPPED',
  ROUND_UNSKIPPED: 'ROUND_UNSKIPPED',
  // AI risk suggestion dismissed by PM (CR-1).
  AI_SUGGESTION_DISMISSED: 'AI_SUGGESTION_DISMISSED',
});

// Detail keys that could hold what a player typed. They are dropped, not
// stored, as a safety net in case a caller passes them by mistake.
const FORBIDDEN_DETAIL_KEYS = new Set(['text', 'answer', 'answerText', 'content']);

/** Returns a shallow copy of `detail` without any key that may carry answer text. */
function sanitizeDetail(detail) {
  const clean = {};
  for (const [key, value] of Object.entries(detail || {})) {
    if (!FORBIDDEN_DETAIL_KEYS.has(key)) clean[key] = value;
  }
  return clean;
}

/**
 * Builds the audit entry id.
 *  - With `idempotencyKey` the id is deterministic, so an async worker that
 *    retries the same job overwrites its own entry instead of adding a second
 *    one (R-RE-1.3). Example key: the queue job id or "OPEN_TO_CLOSED".
 *  - Without it the id is a random UUID: every call is a distinct event.
 */
function buildAuditId({ roundId, action, idempotencyKey }) {
  if (idempotencyKey) return `${roundId || 'none'}:${action}:${idempotencyKey}`;
  return randomUUID();
}

/**
 * Appends one audit entry and returns the stored record.
 *
 * @param {object} entry
 * @param {string} entry.action            One of AuditAction.
 * @param {string} entry.actorType         One of ActorType.
 * @param {string|null} entry.actorAccountId  From req.context.accountId; null for APP actions.
 * @param {string|null} [entry.roundId]
 * @param {string} [entry.mode]            'LIVE' or 'JUDGE'. JUDGE entries get sandbox = true (R-RE-1.4).
 * @param {object} [entry.detail]          Small, non-sensitive metadata (never answer text).
 * @param {string} [entry.idempotencyKey]  Makes the id deterministic for safe retries.
 * @param {string} [entry.createdAt]       ISO time. Pass the SAME value on a retry: the KVS key
 *                                         includes the time, so a new time would create a duplicate.
 * @param {object} [deps]                  Test hook: { repo } to bypass getRepository().
 */
export async function writeAudit(
  { action, actorType, actorAccountId = null, roundId = null, mode = 'LIVE', detail = {}, idempotencyKey, createdAt },
  deps = {}
) {
  // Fail loudly on programmer mistakes. An unlabeled audit row is worse than none.
  if (!action) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'An audit entry needs an action.');
  }
  if (!Object.values(ActorType).includes(actorType)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'An audit entry needs a valid actor type.');
  }
  // HUMAN and AI actors are real callers, so their account ID is mandatory.
  if (actorType !== ActorType.APP && !actorAccountId) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'A HUMAN or AI audit entry needs an actor account ID.');
  }

  const record = {
    id: buildAuditId({ roundId, action, idempotencyKey }),
    roundId,
    action,
    actorType,
    actorAccountId: actorAccountId || null,
    detail: sanitizeDetail(detail),
    sandbox: mode === 'JUDGE',
    createdAt: createdAt || new Date().toISOString(),
  };

  const repo = deps.repo || getRepository();
  await repo.appendAudit(record);
  return record;
}

/**
 * Convenience for the most common event: a round status change. Services call
 * this right after `assertTransition` succeeds and the new status is saved.
 */
export function auditStatusChange({ round, from, to, actorType, actorAccountId, idempotencyKey }, deps) {
  return writeAudit(
    {
      action: AuditAction.ROUND_STATUS_CHANGED,
      actorType,
      actorAccountId,
      roundId: round.id,
      mode: round.mode,
      detail: { from, to },
      idempotencyKey,
    },
    deps
  );
}
