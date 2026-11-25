/**
 * Answer comparison worker (R-CE-1.1, R-CE-1.2, R-CE-1.3).
 *
 * Runs in the background after a round moves to CLOSED and pushes
 * `{ roundId }` to the `answer-comparison` queue. For each question it asks
 * the AI judge to group the (anonymous) answers by expected outcome and saves
 * one comparison record. Steps:
 *
 *   1. Load the round. Missing or not CLOSED -> exit without changes.
 *   2. For each question: skip it if a comparison already exists.
 *   3. Otherwise gather its answers, anonymize them (labels A-E, shuffled),
 *      call the AI gateway, validate the labels, and upsert the comparison.
 *
 * Idempotency: Forge queues deliver "at least once". Two protections:
 *   - The CLOSED guard: once the round is REVEALED (task 3.4) a late duplicate
 *     job exits at step 1.
 *   - Per-question skip: a retry after a partial failure (for example the AI
 *     worked for Q1 and storage failed for Q2) only does the missing
 *     questions, so we never pay for or overwrite a finished comparison.
 *   The comparison id is deterministic (`<roundId>:<questionId>`), so even a
 *   race between two workers overwrites instead of duplicating.
 *
 * JUDGE rounds: the design has no exclusion for comparison. Judge Mode needs
 * a real reveal, and everything written here is a sandbox record (the
 * repository tags it from the round's mode) that never touches Jira. So
 * JUDGE rounds are compared like any other round. The Jira write-back is the
 * only place JUDGE is blocked (jiraWriter.assertNotJudge).
 *
 * Privacy:
 *   - The anonymizer strips player ids; only label + text reach the model.
 *   - The labelMap (label -> playerId) is saved on the record but is
 *     SERVER-ONLY; clients get records through toClientComparison().
 *   - This worker returns no answers to any client.
 *   - Logs contain round ids and counts only, never answer text.
 *
 * Errors: model problems never throw (the gateway returns a fallback).
 * Storage errors DO throw so the queue retries; that is safe thanks to the
 * per-question skip.
 */
import { runAiTask, registerTask } from '../ai/gateway.js';
import {
  answerComparisonTask,
  validateComparison,
  enforceImpactEvidence,
  FALLBACK_REASON,
} from '../ai/tasks/answerComparison.js';
import { anonymizeAnswers } from '../services/anonymizer';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { getRepository } from '../storage/repository';
import { RoundStatus, assertTransition } from '../storage/stateMachine';

/** Reason stored when a question has fewer than two answers (R-CE-1.10). */
export const NOT_ENOUGH_ANSWERS_REASON = 'Not enough answers to compare';

/** A comparison needs at least two answers to compare anything. */
const MIN_ANSWERS_TO_COMPARE = 2;

/**
 * Builds the worker. Everything it touches is injected so unit tests can pass
 * fakes and need no Forge runtime (same pattern as the question worker).
 *
 * @param {object} deps
 * @param {Function} deps.getRepo   () -> repository (storage/repository.js).
 * @param {Function} deps.runTask   (taskName, input) -> { data, meta } (the gateway).
 * @param {Function} deps.audit     (auditEntry) -> Promise. Used by task 3.4.
 * @param {Function} deps.now       () -> ISO time string. Used by task 3.4.
 * @param {Function} [deps.log]     (message) -> void. Never pass customer text.
 * @param {Function} [deps.random]  (n) -> integer in [0, n). Test hook for the label shuffle.
 */
export function createAnswerComparisonWorker({ getRepo, runTask, audit, now, log = console.log, random }) {
  const anonymizeOptions = random ? { random } : undefined;

  /**
   * Move CLOSED -> REVEALED and write the audit record (R-CE-1.11).
   * Returns true if THIS call performed the transition.
   */
  async function revealRound(repo, roundId, results) {
    // Reload: another worker may have revealed the round while we compared.
    const fresh = await repo.getRound(roundId);
    if (!fresh || fresh.status !== RoundStatus.CLOSED) return false;

    // The state machine is the only place that decides legal moves.
    assertTransition(RoundStatus.CLOSED, RoundStatus.REVEALED);
    fresh.status = RoundStatus.REVEALED;
    fresh.updatedAt = now();
    await repo.saveRound(fresh);

    // Counts only: no answer text, no labelMap. The fixed idempotencyKey makes
    // the audit id deterministic, so a retry overwrites instead of duplicating.
    const verdictCounts = { AGREED: 0, DIFFERENT: 0, UNCLEAR: 0 };
    for (const r of results) {
      verdictCounts[r.verdict] = (verdictCounts[r.verdict] || 0) + 1;
    }
    try {
      await audit({
        action: AuditAction.ROUND_STATUS_CHANGED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId,
        mode: fresh.mode || 'LIVE',
        idempotencyKey: 'revealed',
        detail: {
          from: RoundStatus.CLOSED,
          to: RoundStatus.REVEALED,
          questions: results.length,
          fallbackCount: results.filter((r) => r.fallback).length,
          verdictCounts,
        },
        createdAt: fresh.updatedAt,
      });
    } catch (auditError) {
      // Best effort, like the question worker: the reveal already happened.
      log(`answer-comparison round ${roundId}: could not write audit record (${auditError.message})`);
    }
    return true;
  }

  /**
   * Compare one question and return the record to save (storage is the
   * caller's job).
   */
  async function compareQuestion(round, question, answers) {
    const base = { roundId: round.id, questionId: question.id, sandbox: round.mode === 'JUDGE' };

    // R-CE-1.10: fewer than two answers -> UNCLEAR "Not enough answers to
    // compare" WITHOUT calling the model. We return before anonymizing too:
    // there is nothing to send, group or shuffle. `fallback` stays false
    // because nothing failed; there was simply nothing to compare.
    if (answers.length < MIN_ANSWERS_TO_COMPARE) {
      return {
        ...base,
        aiVerdict: 'UNCLEAR',
        verdict: 'UNCLEAR',
        reason: NOT_ENOUGH_ANSWERS_REASON,
        groups: [],
        labelMap: {},
        templateVersion: null,
        fallback: false,
      };
    }

    // Strip identity, shuffle, label A..E. `labeled` is the ONLY thing sent
    // to the model; `labelMap` stays on the server.
    const { labeled, labelMap } = anonymizeAnswers(answers, anonymizeOptions);

    const { data, meta } = await runTask('answerComparison', {
      question: { text: question.text },
      answers: labeled,
      ...(round && round.context ? { context: round.context } : {}),
    });

    // The gateway only checks the JSON schema, so we also check that the
    // labels match what we sent (R-CE-1.9). A gateway fallback is never valid.
    const labels = labeled.map((a) => a.label);
    const valid = !(meta && meta.fallback) && validateComparison(data, labels).valid;

    // R-CE-1.8: the gateway already did its one repair retry (schema AND label
    // checks via answerComparisonTask.validate). If the result is still
    // unusable, record UNCLEAR "Automatic comparison unavailable" and set
    // fallback = true so the UI can say the AI could not judge this question.
    // The check above is defense in depth in case the gateway hook is bypassed.
    if (!valid) {
      return {
        ...base,
        aiVerdict: 'UNCLEAR',
        verdict: 'UNCLEAR',
        reason: FALLBACK_REASON,
        groups: [],
        impact: 'NEEDS_REVIEW',
        impactReason: '',
        impactCitations: [],
        labelMap,
        templateVersion: (meta && meta.templateVersion) || null,
        fallback: true,
      };
    }

    const impactInfo = enforceImpactEvidence(data, round && round.context);

    return {
      ...base,
      aiVerdict: data.verdict,
      verdict: data.verdict,
      reason: data.reason,
      groups: data.groups,
      impact: impactInfo.impact,
      impactReason: impactInfo.impactReason,
      impactCitations: impactInfo.impactCitations,
      labelMap,
      templateVersion: (meta && meta.templateVersion) || null,
      fallback: false,
    };
  }

  /**
   * Process one queue job.
   *
   * @param {object} payload
   * @param {string} payload.roundId
   * @returns {Promise<{ status: 'compared'|'skipped', reason?: string, compared?: number, skippedQuestions?: number }>}
   */
  async function process(payload) {
    const roundId = payload && payload.roundId;
    if (typeof roundId !== 'string' || roundId === '') {
      return { status: 'skipped', reason: 'no-round-id' };
    }
    const repo = getRepo();

    // 1) CLOSED guard (R-CE-1.2): anything else means a duplicate or late job.
    const round = await repo.getRound(roundId);
    if (!round) return { status: 'skipped', reason: 'round-not-found' };
    if (round.status !== RoundStatus.CLOSED) return { status: 'skipped', reason: 'not-closed' };

    const questions = await repo.getQuestions(roundId);
    const players = await repo.getPlayers(roundId);
    const allAnswers = await repo.getAnswers(roundId, questions, players);

    let compared = 0;
    let skippedQuestions = 0;
    for (const question of questions) {
      // 2) Per-question skip (R-CE-1.3): a result already exists.
      const existing = await repo.getComparison(roundId, question.id);
      if (existing) {
        skippedQuestions += 1;
        continue;
      }

      // 3) Compare using only this question's answers, then upsert.
      const answers = allAnswers.filter((a) => a.questionId === question.id);
      const record = await compareQuestion(round, question, answers);
      await repo.saveComparison(record);
      compared += 1;
    }

    // 4) Reveal (R-CE-1.11). Re-read every result from storage instead of
    //    trusting the counters: a retry may have skipped all questions (they
    //    were saved by an earlier attempt) and must still move the round on.
    const results = [];
    for (const question of questions) {
      const result = await repo.getComparison(roundId, question.id);
      if (result) results.push(result);
    }
    const complete = questions.length > 0 && results.length === questions.length;

    let revealed = false;
    if (complete) {
      revealed = await revealRound(repo, roundId, results);
    } else {
      // Leave the round CLOSED: the queue retry will finish the rest.
      log(
        `answer-comparison round ${roundId}: ${results.length} of ${questions.length} ` +
          'questions have a result, round stays CLOSED',
      );
    }

    log(
      `answer-comparison round ${roundId}: compared ${compared}, skipped ${skippedQuestions} ` +
        `of ${questions.length} questions`,
    );
    return { status: 'compared', compared, skippedQuestions, revealed };
  }

  return { process };
}

// ---------------------------------------------------------------------------
// Forge entry point
// ---------------------------------------------------------------------------
// Make the gateway aware of the task. Registering twice just overwrites the
// same Map entry, so importing this module repeatedly is harmless.
registerTask(answerComparisonTask);

const defaultWorker = createAnswerComparisonWorker({
  getRepo: getRepository,
  runTask: runAiTask,
  audit: writeAudit,
  now: () => new Date().toISOString(),
});

/**
 * Runs the default worker directly (no queue). Judge Mode calls this after a
 * quick-pick round closes: every comparison is already stored, so no AI call
 * happens and the worker just reveals the round.
 */
export function processComparison(payload) {
  return defaultWorker.process(payload);
}

/**
 * Queue consumer handler. With @forge/events v2+ the payload arrives in
 * `event.body`; `event.payload` is accepted for older shapes and tests.
 * Task 3.5 repoints manifest.yml from the old stub to this handler.
 */
export async function handler(event) {
  const payload = (event && (event.body || event.payload)) || {};
  return defaultWorker.process(payload);
}
