/**
 * Question generation worker (R-QW-2.1, R-QW-2.2, R-QW-2.3, R-QW-2.8).
 *
 * Runs in the background when `startRound` (or a later "regenerate") pushes a
 * job to the `question-generation` queue. It writes the 3 scenario
 * questions (each with 3 suggested answers) the PM will review. Steps:
 *
 *   1. Load the round by `payload.roundId`. Missing or not DRAFT -> exit.
 *   2. Work out the generation number `n` and exit if it was already done
 *      (idempotency, see below).
 *   3. Call the AI gateway with the context + risk STORED on the round.
 *   4. Drop questions whose source_refs are not in the context (grounding).
 *   5. Fewer than 3 valid questions, or the gateway fell back? Use the
 *      deterministic checklist questions instead (R-QW-2.7).
 *   6. Save the questions with deterministic ids and an `origin` tag.
 *
 * Why no user session / no re-fetch (R-QW-2.3): a queue worker is not acting
 * as any Jira user. The context was fetched `asUser()` when the PM started
 * the round and saved on the round. Re-fetching here would need `asApp()` and
 * could show data the PM is not allowed to see, so we only use stored data.
 *
 * Idempotency (R-QW-2.2): Forge queues deliver "at least once", so this job
 * can run twice. Safety comes from a generation counter:
 *   - The round stores `current_generation` (defaults to 1).
 *   - A regeneration job carries `payload.generation = n` (n > current).
 *   - Question ids are `<roundId>:g<n>:q<i>`: the same job always writes the
 *     same ids, so a retry overwrites its own rows and never duplicates.
 *   - If questions of generation `n` already exist we exit without calling the
 *     AI again (saves cost and keeps PM edits made after the first run).
 *   - A job whose `n` is OLDER than `current_generation` is stale and ignored.
 *   - Saving replaces the whole question list, so older generations vanish
 *     from reads automatically.
 *
 * Error handling: model problems never throw (the gateway returns a fallback).
 * Storage errors DO throw, so the queue retries; that is safe thanks to the
 * ids above.
 *
 * Privacy: logs contain the round id and counts only, never story text.
 */
import { runAiTask, registerTask } from '../ai/gateway.js';
import {
  questionWriterTask,
  buildQuestionWriterInput,
  applyGroundingCheck,
  AI_MIN_QUESTIONS,
  MAX_QUESTIONS,
} from '../ai/tasks/questionWriter.js';
import { checklistQuestions } from '../services/checklistQuestions.js';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { getRepository } from '../storage/repository';
import { RoundStatus } from '../storage/stateMachine';

/** Where a saved question came from. Shown to the PM as a lozenge (R-QW-2.8). */
export const QuestionOrigin = Object.freeze({
  AI: 'AI',
  CHECKLIST: 'CHECKLIST',
});

/** Generation used by the first job, before any regeneration (R-QW-2.2). */
export const FIRST_GENERATION = 1;

/** Deterministic question id: `<roundId>:g<n>:q<i>` with i starting at 1. */
export function questionId(roundId, generation, index) {
  return `${roundId}:g${generation}:q${index}`;
}

/** Positive whole number or null. Rejects strings, floats, 0 and negatives. */
function asGeneration(value) {
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/**
 * Builds the worker. Everything it touches is injected so unit tests can pass
 * fakes and need no Forge runtime (same pattern as createRoundService).
 *
 * @param {object} deps
 * @param {Function} deps.getRepo   () -> repository (storage/repository.js).
 * @param {Function} deps.runTask   (taskName, input) -> { data, meta } (the gateway).
 * @param {Function} deps.audit     (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now       () -> ISO time string.
 * @param {Function} [deps.log]     (message) -> void. Never pass customer text.
 */
export function createQuestionGenerationWorker({ getRepo, runTask, audit, now, log = console.log }) {
  /**
   * Process one queue job.
   *
   * @param {object} payload
   * @param {string} payload.roundId
   * @param {number} [payload.generation] Set by regeneration; defaults to the round's current one.
   * @returns {Promise<{ status: 'generated'|'skipped', reason?: string, generation?: number, count?: number, origin?: string }>}
   */
  async function process(payload) {
    const roundId = payload && payload.roundId;
    if (typeof roundId !== 'string' || roundId === '') {
      return { status: 'skipped', reason: 'no-round-id' };
    }
    const repo = getRepo();

    // 1) Load the round. A missing or non-DRAFT round means there is nothing
    //    to do (deleted, already approved, or a duplicate late delivery).
    const round = await repo.getRound(roundId);
    if (!round) return { status: 'skipped', reason: 'round-not-found' };
    if (round.status !== RoundStatus.DRAFT) return { status: 'skipped', reason: 'not-draft' };

    // Skip JUDGE rounds (R-QW-2.10). Judge Mode rounds are sandbox rounds that
    // ship with pre-seeded questions, so generating new ones would waste an AI
    // call and could overwrite the curated demo content. We return BEFORE the
    // generation check, the AI call, any storage write and the audit record,
    // so a JUDGE round is left completely untouched. (Only the read above
    // happens, and reads change nothing.)
    if (round.mode === 'JUDGE') {
      return { status: 'skipped', reason: 'judge-mode' };
    }

    // 2) Generation counter + idempotency check.
    const current = asGeneration(round.current_generation) || FIRST_GENERATION;
    const generation = asGeneration(payload.generation) || current;
    if (generation < current) {
      return { status: 'skipped', reason: 'stale-generation' };
    }
    const existing = await repo.getQuestions(roundId);
    // Only rows this worker writes (AI / CHECKLIST) prove the generation ran.
    // PM-added questions (origin 'PM') are stamped with current_generation too,
    // so counting them would wrongly skip a regeneration the PM just requested.
    const workerOrigins = [QuestionOrigin.AI, QuestionOrigin.CHECKLIST];
    if (existing.some((q) => q.generation === generation && workerOrigins.includes(q.origin))) {
      return { status: 'skipped', reason: 'already-generated' };
    }

    // 3) Ask the AI using ONLY the stored context and risk (R-QW-2.3).
    const input = buildQuestionWriterInput(round.context, round.risk);
    const { data, meta } = await runTask('questionWriter', input);

    // 4) Grounding filter: drop questions citing refs we do not have.
    const modelQuestions = data && Array.isArray(data.questions) ? data.questions : [];
    const { kept, dropped } = applyGroundingCheck(modelQuestions, input.context);

    // 5) Choose the final list. `meta.fallback` means the gateway gave up, so
    //    its (empty) data must not be trusted.
    const storedSettings = typeof repo.getSettings === 'function' ? await repo.getSettings('default') : null;
    const configuredCount = Number.isInteger(round.targetQuestionCount)
      ? round.targetQuestionCount
      : (storedSettings && Number.isInteger(storedSettings.questionsPerRound) ? storedSettings.questionsPerRound : AI_MIN_QUESTIONS);
    const targetCount = Math.max(2, Math.min(MAX_QUESTIONS, configuredCount));
    const minNeeded = Math.min(AI_MIN_QUESTIONS, targetCount);

    let origin = QuestionOrigin.AI;
    let chosen = kept.slice(0, targetCount);
    if (meta.fallback || chosen.length < minNeeded) {
      origin = QuestionOrigin.CHECKLIST;
      chosen = checklistQuestions(input.context, input.risk).slice(0, targetCount);
    }
    if (chosen.length === 0) {
      // Only possible when the context holds no source_ref at all.
      log(`question-generation round ${roundId}: no questions could be produced`);
      return { status: 'skipped', reason: 'no-questions' };
    }

    // 6) Upsert. Deterministic ids make a retried job overwrite itself.
    const rows = chosen.map((q, index) => ({
      id: questionId(roundId, generation, index + 1),
      position: index + 1,
      text: q.text,
      why_asked: q.why_asked,
      source_refs: q.source_refs,
      // The 3 suggested answers players can pick from. Copied defensively so
      // only plain strings are stored (the checklist always provides them,
      // the AI schema requires them).
      options: Array.isArray(q.options) ? q.options.filter((o) => typeof o === 'string' && o.trim() !== '').map((o) => o.trim()) : [],
      origin,
      generation,
    }));
    await repo.saveQuestions(roundId, rows);

    // Record the generation on the round so older jobs are recognised as stale.
    round.current_generation = generation;
    round.generation = { ...(round.generation || {}), state: 'READY' };
    round.updatedAt = now();
    await repo.saveRound(round);

    // 7) Audit (R-QW-2.9). A queue worker is not a Jira user, so the actor is
    //    the APP with no account id. The idempotencyKey makes the audit id
    //    deterministic: a retried job overwrites this row instead of adding
    //    a second one. Details hold names and counts ONLY, never question text.
    //    Best effort: the saved questions are the source of truth, and
    //    throwing here would only make the queue retry a job that is already
    //    done (the retry would exit as 'already-generated' anyway).
    try {
      await audit({
        action: AuditAction.QUESTIONS_SAVED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId,
        mode: round.mode || 'LIVE',
        idempotencyKey: `questions-g${generation}`,
        detail: {
          generation,
          origin,
          count: rows.length,
          dropped,
          provider: (meta && meta.provider) || null,
          fallback: Boolean(meta && meta.fallback),
        },
        createdAt: round.updatedAt,
      });
    } catch (auditError) {
      log(`question-generation round ${roundId}: could not write audit record (${auditError.message})`);
    }

    log(
      `question-generation round ${roundId}: saved ${rows.length} ${origin} questions ` +
        `(generation ${generation}, grounding dropped ${dropped})`,
    );
    return { status: 'generated', generation, count: rows.length, origin };
  }

  return { process };
}

// ---------------------------------------------------------------------------
// Forge entry point
// ---------------------------------------------------------------------------
// Make the gateway aware of the task. Registering twice just overwrites the
// same Map entry, so importing this module repeatedly is harmless.
registerTask(questionWriterTask);

const defaultWorker = createQuestionGenerationWorker({
  getRepo: getRepository,
  runTask: runAiTask,
  audit: writeAudit,
  now: () => new Date().toISOString(),
});

/**
 * Queue consumer handler. With @forge/events v2+ the pushed payload arrives in
 * `event.body`; `event.payload` is accepted too for older shapes and tests.
 * Wired in manifest.yml as function `question-generation-fn`
 * (handler `workers/questionGenerationConsumer.handler`).
 */
export async function handler(event) {
  const payload = (event && (event.body || event.payload)) || {};
  return defaultWorker.process(payload);
}
