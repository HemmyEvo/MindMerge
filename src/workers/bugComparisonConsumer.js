/**
 * Bug comparison worker (R-TB-6.4).
 *
 * `bugCheckService.submitReading` pushes `{ bugIssueId }` to the
 * `bug-comparison` queue. This worker compares the developer's private reading
 * with QA's bug report and the story's agreed examples.
 *
 *   1. Load `bug-check#<bugIssueId>`. Missing or not READING_SUBMITTED -> exit
 *      (this also covers a duplicate job for a check that is already COMPLETE).
 *   2. Input is the STORED snapshots only (reading, QA report, examples). No
 *      Jira call: a queue worker has no user session, and the snapshots were
 *      read `asUser()` when the reading was submitted.
 *   3. Call the AI gateway. If the gateway fell back, or the cited example ids
 *      do not validate, store the safe fallback (UNCLEAR).
 *   4. Re-read the check (a duplicate job may have finished first), save the
 *      verdict, mark COMPLETE, write one audit row.
 *
 * Idempotency: queues deliver "at least once". The status guard plus the
 * re-read before saving mean a duplicate never overwrites a finished check.
 * Model problems never throw (the gateway returns a fallback). Storage errors
 * DO throw so the queue retries; that is safe thanks to the guards above.
 *
 * Privacy: logs and audit hold ids and the verdict only, never the reading,
 * QA text or example text. No Jira write and no asApp() call happens here.
 */
import { runAiTask, registerTask } from '../ai/gateway.js';
import { bugComparerTask, validateVerdict, fallback as fallbackVerdict } from '../ai/tasks/bugComparer.js';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { getRepository } from '../storage/repository';

/** Check status values used by this worker (same strings as bugCheckService). */
const STATUS_READING_SUBMITTED = 'READING_SUBMITTED';
const STATUS_COMPLETE = 'COMPLETE';

/** Trims the stored examples snapshot down to what the prompt needs. */
function toComparerExamples(examples) {
  return (Array.isArray(examples) ? examples : []).map((e) => ({
    id: e.id,
    given: e.given,
    when: e.when,
    then: e.then,
  }));
}

/**
 * Builds the worker. Everything it touches is injected so unit tests need no
 * Forge runtime (same pattern as the other workers).
 *
 * @param {object} deps
 * @param {Function} deps.getRepo () -> repository.
 * @param {Function} deps.runTask (taskName, input) -> { data, meta } (the gateway).
 * @param {Function} deps.audit   (auditEntry) -> Promise.
 * @param {Function} deps.now     () -> ISO time string.
 * @param {Function} [deps.log]   (message) -> void. Never pass customer text.
 */
export function createBugComparisonWorker({ getRepo, runTask, audit, now, log = console.log }) {
  /**
   * @param {{ bugIssueId: string }} payload
   * @returns {Promise<{ status: 'completed'|'skipped', reason?: string, fallback?: boolean }>}
   */
  async function process(payload) {
    const bugIssueId = payload && payload.bugIssueId;
    if (typeof bugIssueId !== 'string' || bugIssueId === '') {
      return { status: 'skipped', reason: 'no-bug-issue-id' };
    }

    const repo = getRepo();

    // 1) Status guard: only a check with a submitted reading is compared.
    const check = await repo.getBugCheck(bugIssueId);
    if (!check) return { status: 'skipped', reason: 'check-not-found' };
    if (check.status !== STATUS_READING_SUBMITTED) return { status: 'skipped', reason: 'not-reading-submitted' };

    // 2) Input from stored snapshots only.
    const qa = check.qaReport || {};
    const input = {
      reading: check.reading,
      qaReport: { summary: qa.summary, description: qa.description, steps: qa.steps },
      examples: toComparerExamples(check.examples),
    };

    // 3) AI first; the safe fallback when the gateway fell back or ids are unknown.
    const { data, meta } = await runTask('bugComparer', input);
    const exampleIds = input.examples.map((e) => e.id);
    const aiUsable = !(meta && meta.fallback) && !!data && validateVerdict(data, exampleIds).valid;
    const result = aiUsable ? data : fallbackVerdict();

    // Re-read: a duplicate job may have completed this check while the model ran.
    const fresh = await repo.getBugCheck(bugIssueId);
    if (!fresh || fresh.status !== STATUS_READING_SUBMITTED) {
      log(`bug-comparison ${bugIssueId}: already finished by another job, result dropped`);
      return { status: 'skipped', reason: 'already-complete' };
    }

    // `aiVerdict` is what the model said; `verdict` starts equal and only
    // changes when a human overrides it.
    const completedAt = now();
    await repo.saveBugCheck({
      ...fresh,
      aiVerdict: result.verdict,
      verdict: result.verdict,
      reason: result.reason,
      exampleIds: result.exampleIds,
      status: STATUS_COMPLETE,
      updatedAt: completedAt,
    });

    // Verdict only. Deterministic key -> a retry overwrites the same row.
    try {
      await audit({
        action: AuditAction.BUG_CHECK_COMPLETED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId: null,
        idempotencyKey: 'completed',
        detail: { bugIssueId, verdict: result.verdict },
        createdAt: completedAt,
      });
    } catch (auditError) {
      // Best effort: the result is saved already.
      log(`bug-comparison ${bugIssueId}: could not write audit record (${auditError.message})`);
    }

    log(`bug-comparison ${bugIssueId}: ${result.verdict}${aiUsable ? '' : ' (fallback)'}`);
    return { status: 'completed', fallback: !aiUsable };
  }

  return { process };
}

// ---------------------------------------------------------------------------
// Forge entry point
// ---------------------------------------------------------------------------
// Make the gateway aware of the task (registering twice is harmless).
registerTask(bugComparerTask);

const defaultWorker = createBugComparisonWorker({
  getRepo: getRepository,
  runTask: runAiTask,
  audit: writeAudit,
  now: () => new Date().toISOString(),
});

/**
 * Queue consumer handler. With @forge/events v2+ the payload arrives in
 * `event.body`; `event.payload` is accepted for older shapes and tests.
 */
export async function handler(event) {
  const payload = (event && (event.body || event.payload)) || {};
  return defaultWorker.process(payload);
}
