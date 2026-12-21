/**
 * Example drafting worker (R-CE-4.3, R-CE-4.4, R-CE-4.5).
 *
 * `saveDecisions` (resolutionService) pushes `{ roundId, generation }` to the
 * `example-drafting` queue. This worker turns the PM's agreed behaviour into
 * Given / When / Then examples. Steps:
 *
 *   1. Load the round. Missing or not RESOLVING -> exit.
 *   2. Generation guard (see below): stale or already-done jobs exit.
 *   3. Build the input from STORED data only: questions + decisions
 *      (`customText` holds the agreed behaviour) + a short story summary.
 *   4. Call the AI gateway. If the gateway fell back (model failed after its
 *      one retry) use the deterministic template examples (R-CE-4.5).
 *   5. Save the examples (replaces the round's list) and mark
 *      `round.drafting = { state: 'READY', origin, generation }`.
 *
 * Why no Jira re-fetch: a queue worker has no user session. The story was
 * fetched `asUser()` when the round started and is saved on the round.
 *
 * Idempotency: queues deliver "at least once". Protection comes from the
 * `draft_generation` counter that saveDecisions bumps on every save:
 *   - A job whose generation is OLDER than the round's is stale -> ignored.
 *   - If the round already says READY for THIS generation the job is a
 *     duplicate -> exit without a second model call. We keep that marker on
 *     the round (`drafting.generation`), so no new example column or SQL
 *     migration is needed.
 *   - Example ids are `<roundId>:<questionId>:<position>` (repo.saveExamples),
 *     so even a race overwrites instead of duplicating.
 *   - Right before saving we re-read the round: if the PM saved newer
 *     decisions while the model was running, our result is dropped.
 *
 * JUDGE rounds are allowed: examples are sandbox records and nothing here
 * writes to Jira (only jiraWriter does, and it blocks JUDGE).
 *
 * Errors: model problems never throw (the gateway returns a fallback).
 * Storage errors DO throw so the queue retries; safe thanks to the above.
 *
 * Privacy: logs and audit hold ids and counts only, never question,
 * decision or example text.
 */
import { runAiTask, registerTask } from '../ai/gateway.js';
import { exampleDrafterTask, templateExamples, validateQuestionIds } from '../ai/tasks/exampleDrafter.js';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { getRepository } from '../storage/repository';
import { RoundStatus } from '../storage/stateMachine';

/** Where a drafted example came from (same values as EXAMPLE_ORIGINS). */
export const ExampleOrigin = Object.freeze({ AI: 'AI', TEMPLATE: 'TEMPLATE' });

/** Value of `round.drafting.state` once drafts are saved. */
export const DRAFTING_READY = 'READY';

/** Story summaries are optional context; keep the prompt small. */
const MAX_SUMMARY_LENGTH = 500;

/** Positive whole number or null. */
function asGeneration(value) {
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/** Short story summary from the stored context, or '' when there is none. */
function storySummaryOf(round) {
  const story = round && round.context && round.context.story;
  const summary = story && typeof story.summary === 'string' ? story.summary.trim() : '';
  return summary.slice(0, MAX_SUMMARY_LENGTH);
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
export function createExampleDraftingWorker({ getRepo, runTask, audit, now, log = console.log }) {
  /**
   * @param {{ roundId: string, generation: number }} payload
   * @returns {Promise<{ status: 'drafted'|'skipped', reason?: string, origin?: string, examples?: number }>}
   */
  async function process(payload) {
    const roundId = payload && payload.roundId;
    if (typeof roundId !== 'string' || roundId === '') {
      return { status: 'skipped', reason: 'no-round-id' };
    }
    const generation = asGeneration(payload.generation);
    if (generation === null) return { status: 'skipped', reason: 'no-generation' };

    const repo = getRepo();

    // 1) Status guard: only a RESOLVING round is drafted.
    const round = await repo.getRound(roundId);
    if (!round) return { status: 'skipped', reason: 'round-not-found' };
    if (round.status !== RoundStatus.RESOLVING) return { status: 'skipped', reason: 'not-resolving' };

    // 2) Generation guard.
    const current = asGeneration(round.draft_generation) || 0;
    if (generation < current) {
      log(`example-drafting round ${roundId}: stale job (generation ${generation}, current ${current})`);
      return { status: 'skipped', reason: 'stale-generation' };
    }
    if (generation > current) {
      // saveDecisions saves the round BEFORE enqueueing, so this should never happen.
      return { status: 'skipped', reason: 'unknown-generation' };
    }
    const drafting = round.drafting;
    if (drafting && drafting.state === DRAFTING_READY && drafting.generation === generation) {
      return { status: 'skipped', reason: 'already-drafted' };
    }

    // 3) Input from stored data only.
    const questions = await repo.getQuestions(roundId);
    const decisions = await repo.listDecisions(roundId);
    const agreedByQuestion = new Map(
      decisions
        .filter((d) => d && typeof d.customText === 'string' && d.customText.trim() !== '')
        .map((d) => [d.questionId, d.customText]),
    );
    const input = {
      storySummary: storySummaryOf(round),
      questions: questions
        .filter((q) => agreedByQuestion.has(q.id))
        .map((q) => ({ id: q.id, text: q.text, agreedText: agreedByQuestion.get(q.id) })),
    };
    if (input.questions.length === 0) return { status: 'skipped', reason: 'no-decisions' };

    // 4) AI first; the template when the gateway fell back (R-CE-4.5).
    // Use short aliases (Q1, Q2, ...) in the AI prompt so the LLM never
    // mismatches long UUID question_ids, then map them back to real ids.
    const aliasToId = new Map();
    const aiInput = {
      ...input,
      questions: input.questions.map((q, idx) => {
        const alias = `Q${idx + 1}`;
        aliasToId.set(alias, q.id);
        aliasToId.set(alias.toLowerCase(), q.id);
        aliasToId.set(q.id, q.id);
        return { ...q, id: alias };
      }),
    };
    const { data, meta } = await runTask('exampleDrafter', aiInput);
    const mappedData =
      data && Array.isArray(data.examples)
        ? {
            ...data,
            examples: data.examples.map((ex) => ({
              ...ex,
              question_id: aliasToId.get(ex && ex.question_id) || (ex && ex.question_id),
            })),
          }
        : data;
    const ids = input.questions.map((q) => q.id);
    const aiUsable = !(meta && meta.fallback) && validateQuestionIds(mappedData, ids).valid;
    const origin = aiUsable ? ExampleOrigin.AI : ExampleOrigin.TEMPLATE;
    const drafted = aiUsable ? mappedData.examples : templateExamples(input).examples;

    // Positions 1..n per question, in question order.
    const records = [];
    for (const id of ids) {
      drafted
        .filter((e) => e.question_id === id)
        .forEach((e, index) => {
          records.push({
            questionId: id,
            position: index + 1,
            given: e.given,
            when: e.when,
            then: e.then,
            origin,
          });
        });
    }

    // Re-read: the PM may have saved newer decisions while the model ran.
    const fresh = await repo.getRound(roundId);
    if (
      !fresh ||
      fresh.status !== RoundStatus.RESOLVING ||
      asGeneration(fresh.draft_generation) !== generation
    ) {
      log(`example-drafting round ${roundId}: generation ${generation} superseded, result dropped`);
      return { status: 'skipped', reason: 'superseded' };
    }

    // 5) Save (replaces the list), then mark the round READY.
    await repo.saveExamples(roundId, records);
    const savedAt = now();
    await repo.saveRound({
      ...fresh,
      drafting: { state: DRAFTING_READY, origin, generation },
      updatedAt: savedAt,
    });

    // Counts only. Fixed key per generation -> a retry overwrites the audit row.
    try {
      await audit({
        action: AuditAction.EXAMPLES_DRAFTED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId,
        mode: fresh.mode || 'LIVE',
        idempotencyKey: `examples-drafted-${generation}`,
        detail: { generation, origin, questions: ids.length, examples: records.length },
        createdAt: savedAt,
      });
    } catch (auditError) {
      // Best effort: the examples are saved already.
      log(`example-drafting round ${roundId}: could not write audit record (${auditError.message})`);
    }

    log(`example-drafting round ${roundId}: generation ${generation}, ${records.length} examples (${origin})`);
    return { status: 'drafted', origin, examples: records.length };
  }

  return { process };
}

// ---------------------------------------------------------------------------
// Forge entry point
// ---------------------------------------------------------------------------
// Make the gateway aware of the task (registering twice is harmless).
registerTask(exampleDrafterTask);

const defaultWorker = createExampleDraftingWorker({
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
