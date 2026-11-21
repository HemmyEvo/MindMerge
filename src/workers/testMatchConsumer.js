/**
 * Test match worker (R-TB-2.1, R-TB-2.2, R-TB-2.7).
 *
 * `testCheckService.createReport` (or `releaseWaitingChecks`) pushes
 * `{ testCheckId }` to the `test-match` queue. This worker labels each agreed
 * example COVERED, MISSING or CONTRADICTS against the reported tests.
 *
 *   1. Load the check. Missing or not PENDING -> exit (this also covers a
 *      duplicate job for a check that is already COMPLETE).
 *   2. Load the reported tests. Input is the STORED examples snapshot plus the
 *      stored tests. No Jira call: a queue worker has no user session, and the
 *      snapshot was read `asUser()` when the report was made.
 *   3. Call the AI gateway. If the gateway fell back, or the ids do not
 *      validate, store the safe fallback (all MISSING / UNMATCHED).
 *   4. Re-read the check (a duplicate job may have finished first), save the
 *      result, mark the check COMPLETE, write one audit row.
 *
 * Idempotency: queues deliver "at least once". The PENDING guard plus the
 * re-read before saving mean a duplicate never overwrites a finished check,
 * and all writes are upserts on deterministic keys.
 *
 * Errors: model problems never throw (the gateway returns a fallback).
 * Storage errors DO throw so the queue retries; safe thanks to the above.
 *
 * Privacy: logs and audit hold ids and counts only, never test or example text.
 * No Jira write and no asApp() call happens here.
 */
import { runAiTask, registerTask } from '../ai/gateway.js';
import { testMatcherTask, validateMatches, fallbackMatches } from '../ai/tasks/testMatcher.js';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { getRepository } from '../storage/repository';

/** Check status values used by this worker (same strings as testCheckService). */
const STATUS_PENDING = 'PENDING';
const STATUS_COMPLETE = 'COMPLETE';

/** Trims the stored snapshot down to what the prompt needs. */
function toMatcherExamples(examples) {
  return (Array.isArray(examples) ? examples : []).map((e) => ({
    id: e.id,
    given: e.given,
    when: e.when,
    then: e.then,
  }));
}

function toMatcherTests(tests) {
  return (Array.isArray(tests) ? tests : []).map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    steps: t.steps,
    expected: t.expected,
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
export function createTestMatchWorker({ getRepo, runTask, audit, now, log = console.log }) {
  /**
   * @param {{ testCheckId: string }} payload
   * @returns {Promise<{ status: 'completed'|'skipped', reason?: string, fallback?: boolean }>}
   */
  async function process(payload) {
    const testCheckId = payload && payload.testCheckId;
    if (typeof testCheckId !== 'string' || testCheckId === '') {
      return { status: 'skipped', reason: 'no-test-check-id' };
    }

    const repo = getRepo();

    // 1) Status guard: only a PENDING check is matched.
    const check = await repo.getTestCheck(testCheckId);
    if (!check) return { status: 'skipped', reason: 'check-not-found' };
    if (check.status !== STATUS_PENDING) return { status: 'skipped', reason: 'not-pending' };

    // 2) Input from stored data only.
    const examples = toMatcherExamples(check.examples);
    const tests = await repo.getReportedTests(testCheckId);
    const input = { examples, tests: toMatcherTests(tests) };

    // 3) AI first; the safe fallback when the gateway fell back or ids do not match.
    const { data, meta } = await runTask('testMatcher', input);
    const exampleIds = input.examples.map((e) => e.id);
    const testIds = input.tests.map((t) => t.id);
    const aiUsable =
      !(meta && meta.fallback) && !!data && validateMatches(data, exampleIds, testIds).valid;
    const matches = aiUsable ? data : fallbackMatches(input);

    // 4) Build the stored result. `aiLabel` is what the model said; `label`
    //    starts equal and only changes when a human overrides it.
    const result = {
      examples: matches.examples.map((m) => ({
        exampleId: m.exampleId,
        aiLabel: m.label,
        label: m.label,
        testIds: m.testIds,
        reason: m.reason,
        overriddenBy: null,
      })),
      unmatched: matches.unmatchedTests.map((testId) => ({
        testId,
        aiLabel: 'UNMATCHED',
        label: 'UNMATCHED',
        overriddenBy: null,
      })),
    };

    // Re-read: a duplicate job may have completed this check while the model ran.
    const fresh = await repo.getTestCheck(testCheckId);
    if (!fresh || fresh.status !== STATUS_PENDING) {
      log(`test-match ${testCheckId}: already finished by another job, result dropped`);
      return { status: 'skipped', reason: 'already-complete' };
    }

    await repo.saveTestCheckResult(testCheckId, result);
    const completedAt = now();
    await repo.saveTestCheck({
      ...fresh,
      status: STATUS_COMPLETE,
      fallback: !aiUsable,
      completedAt,
    });

    // Counts only. Deterministic key per check -> a retry overwrites the row.
    try {
      await audit({
        action: AuditAction.TEST_CHECK_COMPLETED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId: fresh.roundId || null,
        idempotencyKey: `completed:${testCheckId}`,
        detail: {
          testCheckId,
          examples: result.examples.length,
          tests: input.tests.length,
          unmatched: result.unmatched.length,
          fallback: !aiUsable,
        },
        createdAt: completedAt,
      });
    } catch (auditError) {
      // Best effort: the result is saved already.
      log(`test-match ${testCheckId}: could not write audit record (${auditError.message})`);
    }

    log(`test-match ${testCheckId}: ${result.examples.length} examples labelled${aiUsable ? '' : ' (fallback)'}`);
    return { status: 'completed', fallback: !aiUsable };
  }

  return { process };
}

// ---------------------------------------------------------------------------
// Forge entry point
// ---------------------------------------------------------------------------
// Make the gateway aware of the task (registering twice is harmless).
registerTask(testMatcherTask);

const defaultWorker = createTestMatchWorker({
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
