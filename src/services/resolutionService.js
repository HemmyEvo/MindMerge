/**
 * Resolution service (R-CE-4): the PM turns the revealed differences into
 * agreed behaviour. This task (5.1) only covers the first step,
 * `startResolution` (REVEALED -> RESOLVING). Decisions, drafts, edits and
 * approval are added by later tasks.
 *
 * R-CE-4.7 rule for EVERY resolution resolver (documented once, here):
 *  - Only the round's PM may call them. Invited players, simulated players and
 *    strangers get FORBIDDEN, and the rejection is audited (reason code only).
 *  - The PM check runs BEFORE the status check, so a non-PM learns nothing
 *    about the round's status.
 *  - Identity is `accountId` from req.context only (the resolver guarantees it).
 *  - Later resolution methods should reuse `loadPmRound` below.
 *
 * Judge Mode: JUDGE rounds are allowed. Nothing here touches Jira; the audit
 * rows of a JUDGE round are sandbox-tagged by writeAudit.
 */
import { getRepository } from '../storage/repository';
import { RoundStatus, assertTransition } from '../storage/stateMachine';
import { writeAudit, ActorType, AuditAction } from './audit';
import { AppError, ErrorCodes } from '../lib/errors';
import { defaultEnqueue, MAX_ANSWER_LENGTH } from './roundService';
import { MAX_GIVEN_LENGTH, MAX_WHEN_LENGTH, MAX_THEN_LENGTH, MAX_EXAMPLES } from '../ai/tasks/exampleDrafter';
import { orderExamples, toClientExample } from '../storage/exampleRecords';
import { writeAgreedExamples, readAgreedExamples, MAX_PROPERTY_CHARS } from './jiraWriter';
import { exampleId } from '../storage/keys';
import { draftsFor } from '../judge/fixtures';
import { fetchStory } from './contextService';
import { computeStoryHash, hasStoryChanged } from '../lib/storyHash';

/** Version of the JSON stored in the `symmetry.agreedExamples` issue property (R-CE-5.3). */
export const AGREED_EXAMPLES_SCHEMA_VERSION = 1;

/** Default writer: the real Jira functions. Tests inject fakes. */
const defaultWriter = { writeAgreedExamples, readAgreedExamples };

/**
 * Default "examples approved" hook: releases test checks that were waiting for
 * examples (test-and-bug-check, R-TB-1.6). The import is lazy so this module
 * does not import testCheckService at load time (avoids an import cycle).
 */
async function defaultOnExamplesApproved({ round, issueKey, examples }) {
  const { testCheckService } = await import('./testCheckService');
  return testCheckService.releaseWaitingChecks({ issueKey, examples, roundId: round.id });
}

/** Generic message when a non-AppError escapes the writer (never expose raw errors). */
const WRITE_FAILED_MESSAGE = 'Could not save the agreed examples to Jira. Please try again.';

/**
 * Origin of an example the PM wrote or edited (R-CE-4.6).
 *
 * Decision: an edited example becomes origin 'PM' (not "keep origin + flag").
 * Why: the `example` table (design.md) has no "edited" column, and the allowed
 * origins are AI / TEMPLATE / PM. The ORIGINAL origin and text are kept in the
 * EXAMPLE_EDITED audit entry instead. (Questions use a flag because their
 * records have room for it; examples do not.)
 */
export const PM_EXAMPLE_ORIGIN = 'PM';

/** Trims and validates the three Given / When / Then fields (non-empty, within the AI schema limits). */
function validateExampleFields({ given, when, then }) {
  const limits = [
    ['given', given, MAX_GIVEN_LENGTH],
    ['when', when, MAX_WHEN_LENGTH],
    ['then', then, MAX_THEN_LENGTH],
  ];
  const clean = {};
  for (const [name, value, max] of limits) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) throw new AppError(ErrorCodes.INVALID_INPUT, `The "${name}" part of an example cannot be empty.`);
    if (text.length > max) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `The "${name}" part can be at most ${max} characters.`);
    }
    clean[name] = text;
  }
  return clean;
}

/** Queue key for the example-drafting job. Declared in the manifest by task 5.4. */
export const EXAMPLE_DRAFTING_QUEUE = 'example-drafting';

/** Drafting job state, stored on the round as `drafting.state` (same idea as GenerationState). */
export const DraftingState = Object.freeze({
  QUEUED: 'QUEUED',
  ENQUEUE_FAILED: 'ENQUEUE_FAILED', // decisions are saved; saving again re-enqueues
});

/**
 * Factory with injected collaborators, like createComparisonService, so tests
 * need no Forge runtime.
 *
 * @param {object} deps
 * @param {object} deps.repo     Repository (getRound, saveRound).
 * @param {Function} deps.audit  (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now    () -> ISO time string.
 * @param {Function} [deps.enqueue] (queueKey, payload) -> Promise. Producer for
 *   the example-drafting job (saveDecisions). Defaults to the shared
 *   @forge/events producer; tests inject a fake.
 * @param {{ writeAgreedExamples: Function, readAgreedExamples: Function }} [deps.writer]
 *   The ONLY way this service touches Jira (approveExamples). Defaults to the
 *   real jiraWriter functions; tests inject fakes.
 */
export function createResolutionService({
  repo,
  audit,
  now,
  enqueue = defaultEnqueue,
  writer = defaultWriter,
  onExamplesApproved = defaultOnExamplesApproved,
  getStory: loadStory = null,
}) {
  /**
   * Loads a round and makes sure the caller is its PM (R-CE-4.7).
   * Rejections are audited with a reason code only.
   */
  async function loadPmRound({ roundId, accountId }) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to resolve a round.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    if (round.pmAccountId !== accountId) {
      await audit({
        action: AuditAction.RESOLUTION_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'NOT_PM' },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can resolve this round.');
    }
    return round;
  }

  /**
   * PM clicks "Resolve": REVEALED -> RESOLVING (R-CE-4.1).
   *
   * Double click: a round that is already RESOLVING gets INVALID_STATE, the
   * same as approveQuestions on an already OPEN round. The UI hides the button
   * after the first success, so this only happens on a stale screen, and the
   * error tells the PM to refresh. No second "started" audit row is written.
   *
   * @returns {Promise<{ roundId: string, status: string }>}
   */
  async function startResolution({ roundId, accountId } = {}) {
    const round = await loadPmRound({ roundId, accountId });

    if (round.status !== RoundStatus.REVEALED) {
      await audit({
        action: AuditAction.RESOLUTION_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'ROUND_NOT_REVEALED', status: round.status },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_STATE, 'Resolution can only start on a revealed round.');
    }

    // The state machine is the only place that decides legal moves.
    assertTransition(round.status, RoundStatus.RESOLVING);
    const startedAt = now();
    await repo.saveRound({ ...round, status: RoundStatus.RESOLVING, updatedAt: startedAt });

    await audit({
      action: AuditAction.RESOLUTION_STARTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { from: RoundStatus.REVEALED, to: RoundStatus.RESOLVING },
      idempotencyKey: 'resolution-started',
      createdAt: startedAt,
    });

    return { roundId: round.id, status: RoundStatus.RESOLVING };
  }

  /**
   * PM submits one decision per question (R-CE-4.2) and the drafting job is
   * queued (R-CE-4.3). NO model call happens here: the worker (task 5.4) does it.
   *
   * Each decision is EITHER { questionId, chosenAnswerId } (an answer of that
   * question in this round) OR { questionId, customText }. Partial saves are
   * not allowed: every question needs a decision, so the drafter never sees a
   * half-decided round.
   *
   * Storage: the design's decision table only has `chosen_answer_id` and
   * `custom_text`, so the agreed behaviour text always goes into `customText`.
   * For a picked answer it is a copy of that answer's text, resolved HERE on
   * the server, and `chosenAnswerId` is kept as the reference. The drafting
   * worker therefore only reads `customText` and never looks up answers.
   *
   * Re-saving is allowed while RESOLVING (decisions are upserted by their
   * deterministic id) and bumps `draft_generation`, so the worker can ignore
   * stale jobs. The audit row holds counts only, never answer text.
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.accountId  From req.context only.
   * @param {Array<{questionId: string, chosenAnswerId?: string, customText?: string}>} args.decisions
   * @returns {Promise<{ roundId: string, generation: number, drafting: string, saved: number }>}
   */
  async function saveDecisions({ roundId, accountId, decisions } = {}) {
    // PM check first (R-CE-4.7), so a non-PM learns nothing about status.
    const round = await loadPmRound({ roundId, accountId });

    if (round.status !== RoundStatus.RESOLVING) {
      await audit({
        action: AuditAction.RESOLUTION_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'ROUND_NOT_RESOLVING', status: round.status },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_STATE, 'Decisions can only be saved while the round is being resolved.');
    }

    if (!Array.isArray(decisions) || decisions.length === 0) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Decisions are required.');
    }
    const questions = await repo.getQuestions(round.id);
    const questionIds = new Set(questions.map((q) => q.id));

    // Answers are loaded lazily: only when a decision picks an existing answer.
    let answers = null;
    const seen = new Set();
    const prepared = [];
    for (const d of decisions) {
      if (!d || typeof d !== 'object' || typeof d.questionId !== 'string' || !questionIds.has(d.questionId)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'A decision refers to an unknown question.');
      }
      if (seen.has(d.questionId)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Only one decision per question is allowed.');
      }
      seen.add(d.questionId);

      const hasChosen = d.chosenAnswerId !== undefined && d.chosenAnswerId !== null && d.chosenAnswerId !== '';
      const hasCustom = d.customText !== undefined && d.customText !== null;
      if (hasChosen === hasCustom) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Pick an answer or write your own text, not both or neither.');
      }

      if (hasChosen) {
        if (typeof d.chosenAnswerId !== 'string') {
          throw new AppError(ErrorCodes.INVALID_INPUT, 'The chosen answer is not valid.');
        }
        if (!answers) answers = await repo.getAnswers(round.id, questions, await repo.getPlayers(round.id));
        // The answer must belong to THIS question of THIS round (never trust the client).
        const answer = answers.find((a) => a.id === d.chosenAnswerId && a.questionId === d.questionId);
        if (!answer || typeof answer.text !== 'string') {
          throw new AppError(ErrorCodes.INVALID_INPUT, 'The chosen answer does not belong to that question.');
        }
        prepared.push({ questionId: d.questionId, chosenAnswerId: answer.id, customText: answer.text });
      } else {
        const text = typeof d.customText === 'string' ? d.customText.trim() : '';
        if (!text) throw new AppError(ErrorCodes.INVALID_INPUT, 'Your own text cannot be empty.');
        if (text.length > MAX_ANSWER_LENGTH) {
          throw new AppError(ErrorCodes.INVALID_INPUT, `Your own text can be at most ${MAX_ANSWER_LENGTH} characters.`);
        }
        prepared.push({ questionId: d.questionId, chosenAnswerId: null, customText: text });
      }
    }
    if (seen.size !== questionIds.size) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Every question needs a decision.');
    }

    // Upsert: deterministic id "<roundId>:<questionId>", so a retry never duplicates.
    for (const p of prepared) {
      await repo.saveDecision({ roundId: round.id, ...p });
    }

    // Bump the drafting generation so the worker can drop stale jobs.
    const generation = (Number.isInteger(round.draft_generation) ? round.draft_generation : 0) + 1;
    const savedAt = now();
    const updated = {
      ...round,
      draft_generation: generation,
      drafting: { state: DraftingState.QUEUED },
      updatedAt: savedAt,
    };
    await repo.saveRound(updated);

    if (round.mode === 'JUDGE') {
      // Judge Mode (R-JM-4.1): no queue and no AI. The sandbox gets the static
      // template drafts right away, saved in the same shape the worker saves.
      const drafts = draftsFor(prepared.map((p) => p.questionId));
      await repo.saveExamples(
        round.id,
        drafts.map((d) => ({
          questionId: d.questionId,
          position: d.position,
          given: d.given,
          when: d.when,
          then: d.then,
          origin: 'TEMPLATE',
        }))
      );
      updated.drafting = { state: 'READY', origin: 'TEMPLATE', generation };
      updated.updatedAt = now();
      await repo.saveRound(updated);
    } else {
      // Same pattern as regenerateQuestions: an enqueue failure is recorded on
      // the round (the PM can save again to retry) and never thrown, so the
      // saved decisions are not lost. Only the error message is logged.
      try {
        await enqueue(EXAMPLE_DRAFTING_QUEUE, { roundId: round.id, generation });
      } catch (error) {
        console.error(`Could not enqueue ${EXAMPLE_DRAFTING_QUEUE} for round ${round.id}: ${error.message}`);
        updated.drafting = { state: DraftingState.ENQUEUE_FAILED };
        updated.updatedAt = now();
        await repo.saveRound(updated);
      }
    }

    // Counts only: never answer or custom text in the audit trail.
    const chosenCount = prepared.filter((p) => p.chosenAnswerId).length;
    await audit({
      action: AuditAction.DECISIONS_SAVED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: {
        decisions: prepared.length,
        chosenAnswers: chosenCount,
        customTexts: prepared.length - chosenCount,
        generation,
        drafting: updated.drafting.state,
      },
      idempotencyKey: `decisions-saved-${generation}`,
      createdAt: savedAt,
    });

    return { roundId: round.id, generation, drafting: updated.drafting.state, saved: prepared.length };
  }

  // -------------------------------------------------------------------------
  // Example edit / add / remove (R-CE-4.6). Same pattern as questionService:
  // trimmed validation, audit with the ORIGINAL text BEFORE the save (a failed
  // save can be retried without losing the original), no-op on unchanged text.
  //
  // Ids: repo.saveExamples REPLACES the round's list and derives each id as
  // `<roundId>:<questionId>:<position>`. Callers address an example by its
  // CURRENT id. Every write renumbers positions 1..n inside each question, so
  // removing example 1 of 3 shifts the others to ids ...:1 and ...:2. Every
  // method therefore returns the full fresh `examples` list for the UI.
  //
  // A question may end with zero examples (the PM judged it needs none). The
  // "at least one example overall" rule belongs to approval (task 6.2).
  // -------------------------------------------------------------------------

  /**
   * PM check, then RESOLVING check, then "no drafting job in flight" check.
   * Edits are blocked while drafting is QUEUED because the worker replaces the
   * whole list and would silently overwrite them. ENQUEUE_FAILED is allowed:
   * no worker is pending (saving decisions again would re-draft, as usual).
   */
  async function loadEditableForExamples({ roundId, accountId }) {
    const round = await loadPmRound({ roundId, accountId });
    const reject = async (reason, message, extra = {}) => {
      await audit({
        action: AuditAction.RESOLUTION_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason, ...extra },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_STATE, message);
    };
    if (round.status !== RoundStatus.RESOLVING) {
      await reject('ROUND_NOT_RESOLVING', 'Examples can only be changed while the round is being resolved.', {
        status: round.status,
      });
    }
    if (round.drafting && round.drafting.state === DraftingState.QUEUED) {
      await reject('DRAFTING_IN_PROGRESS', 'Examples are still being drafted. Wait until they are ready.');
    }
    return round;
  }

  /** Current examples in display order with positions renumbered. */
  async function loadOrderedExamples(roundId) {
    const questions = await repo.getQuestions(roundId);
    const examples = await repo.listExamples(roundId);
    return { questions, examples: orderExamples(questions, examples) };
  }

  /** Saves the list and returns it as the client-safe, freshly id'd list. */
  async function saveAndReturn(roundId, questions, list) {
    const ordered = orderExamples(questions, list);
    await repo.saveExamples(roundId, ordered);
    // Ids are derived here from the positions, exactly like the repository does.
    return ordered.map((e) => toClientExample({ ...e, id: exampleId(roundId, e.questionId, e.position) }));
  }

  /** Finds an example by its CURRENT id, or throws NOT_FOUND. */
  function findById(roundId, examples, id) {
    const target = typeof id === 'string' ? examples.find((e) => exampleId(roundId, e.questionId, e.position) === id) : null;
    if (!target) throw new AppError(ErrorCodes.NOT_FOUND, 'Example not found in this round. Refresh and try again.');
    return target;
  }

  /**
   * PM edits one example (all three parts are sent). The example becomes
   * origin 'PM'; the original origin and text go into the audit entry.
   * @returns {Promise<{ example: object, examples: object[], changed: boolean }>}
   */
  async function updateExample({ roundId, exampleId: id, given, when, then, accountId } = {}) {
    const round = await loadEditableForExamples({ roundId, accountId });
    const clean = validateExampleFields({ given, when, then });
    const { questions, examples } = await loadOrderedExamples(round.id);
    const target = findById(round.id, examples, id);
    const current = toClientExample({ ...target, id });

    // Nothing changed: no write, no audit row.
    if (target.given === clean.given && target.when === clean.when && target.then === clean.then) {
      return { example: current, examples: examples.map((e) => toClientExample({ ...e, id: exampleId(round.id, e.questionId, e.position) })), changed: false };
    }

    await audit({
      action: AuditAction.EXAMPLE_EDITED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: {
        exampleId: id,
        questionId: target.questionId,
        originalOrigin: target.origin || null,
        originalGiven: target.given,
        originalWhen: target.when,
        originalThen: target.then,
        newGiven: clean.given,
        newWhen: clean.when,
        newThen: clean.then,
      },
      createdAt: now(),
    });

    const list = await saveAndReturn(
      round.id,
      questions,
      examples.map((e) => (e === target ? { ...e, ...clean, origin: PM_EXAMPLE_ORIGIN } : e))
    );
    return { example: list.find((e) => e.id === id), examples: list, changed: true };
  }

  /**
   * PM adds an example to one of this round's questions. It goes to the END of
   * that question's examples, so no other example's id changes. At most
   * MAX_EXAMPLES in total (the same cap as the drafting schema).
   * @returns {Promise<{ example: object, examples: object[] }>}
   */
  async function addExample({ roundId, questionId, given, when, then, accountId } = {}) {
    const round = await loadEditableForExamples({ roundId, accountId });
    const clean = validateExampleFields({ given, when, then });
    const { questions, examples } = await loadOrderedExamples(round.id);

    // Never trust the client: the question must belong to THIS round.
    if (typeof questionId !== 'string' || !questions.some((q) => q.id === questionId)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'That question is not part of this round.');
    }
    if (examples.length >= MAX_EXAMPLES) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `A round can have at most ${MAX_EXAMPLES} examples.`);
    }

    const position = examples.filter((e) => e.questionId === questionId).length + 1;
    const created = { questionId, position, ...clean, origin: PM_EXAMPLE_ORIGIN };
    const newId = exampleId(round.id, questionId, position);

    await audit({
      action: AuditAction.EXAMPLE_ADDED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { exampleId: newId, questionId, count: examples.length + 1 },
      createdAt: now(),
    });

    const list = await saveAndReturn(round.id, questions, [...examples, created]);
    return { example: list.find((e) => e.id === newId), examples: list };
  }

  /**
   * PM deletes an example. Later examples of the same question move up one
   * position (their ids change); the original text stays in the audit entry.
   * @returns {Promise<{ removed: string, examples: object[] }>}
   */
  async function removeExample({ roundId, exampleId: id, accountId } = {}) {
    const round = await loadEditableForExamples({ roundId, accountId });
    const { questions, examples } = await loadOrderedExamples(round.id);
    const target = findById(round.id, examples, id);

    await audit({
      action: AuditAction.EXAMPLE_REMOVED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: {
        exampleId: id,
        questionId: target.questionId,
        originalOrigin: target.origin || null,
        originalGiven: target.given,
        originalWhen: target.when,
        originalThen: target.then,
        count: examples.length - 1,
      },
      createdAt: now(),
    });

    const list = await saveAndReturn(round.id, questions, examples.filter((e) => e !== target));
    return { removed: id, examples: list };
  }

  // -------------------------------------------------------------------------
  // Approval and write-back (R-CE-5.2 to R-CE-5.7, task 6.2).
  // -------------------------------------------------------------------------

  /** Audits and throws INVALID_STATE for a round that cannot be approved right now. */
  async function rejectApproval(round, accountId, reason, message, extra = {}) {
    await audit({
      action: AuditAction.RESOLUTION_REJECTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { reason, ...extra },
      createdAt: now(),
    });
    throw new AppError(ErrorCodes.INVALID_STATE, message);
  }

  /**
   * Validates every example against the drafter limits (same rules as the PM
   * edit form). Collects ALL problems so the PM can fix them in one go.
   * Returns the trimmed examples in display order.
   */
  function validateForApproval(examples) {
    const problems = [];
    if (examples.length === 0) {
      problems.push({ message: 'Add at least one example before approving.' });
    }
    if (examples.length > MAX_EXAMPLES) {
      problems.push({ message: `A round can have at most ${MAX_EXAMPLES} examples.` });
    }
    const clean = [];
    for (const e of examples) {
      const id = exampleId(e.roundId || '', e.questionId, e.position);
      try {
        clean.push({ ...e, ...validateExampleFields(e), clientId: id });
      } catch (error) {
        problems.push({ exampleId: id, questionId: e.questionId, message: error.message });
      }
    }
    if (problems.length > 0) {
      const err = new AppError(
        ErrorCodes.INVALID_INPUT,
        examples.length === 0
          ? 'Add at least one example before approving.'
          : 'Some examples are not valid. Fix them before approving.'
      );
      err.details = problems; // toSafeError passes details through to the UI
      throw err;
    }
    return clean;
  }

  /**
   * PM approves the examples (R-CE-5.2). LIVE rounds: write the versioned
   * property, then RESOLVING -> DONE. JUDGE rounds: no write at all (R-CE-5.7).
   *
   * Decisions (see also the notes on each step):
   *  - Order: PM check -> RESOLVING -> drafting not QUEUED -> examples valid
   *    -> (JUDGE branch) -> read previous property -> build -> size -> write.
   *  - A DONE round gets INVALID_STATE, so a double click never writes twice.
   *  - Failure of the previous-property READ aborts the approval (fail-safe):
   *    writing without it would silently drop `supersedes` history. The PM
   *    just retries. It is handled exactly like a failed write (round stays
   *    RESOLVING, writeBack FAILED, audit EXAMPLES_APPROVAL_FAILED).
   *  - The size check runs before the write and is a plain INVALID_INPUT: the
   *    PM must shorten examples, so it is NOT a "write failed, retry" case.
   *  - Error text from Jira is never stored or logged here; the writer already
   *    returns safe AppErrors, and the audit keeps only `stage` and `code`.
   *
   * @returns {Promise<{ roundId: string, status: string, approvedBy: string,
   *   approvedAt: string, supersedes: string|null, sandbox: boolean }>}
   */
  async function approveExamples({ roundId, accountId } = {}) {
    // PM check first (R-CE-4.7), so a non-PM learns nothing about status.
    const round = await loadPmRound({ roundId, accountId });

    if (round.status !== RoundStatus.RESOLVING) {
      await rejectApproval(round, accountId, 'ROUND_NOT_RESOLVING', 'Examples can only be approved while the round is being resolved.', {
        status: round.status,
      });
    }
    if (round.drafting && round.drafting.state === DraftingState.QUEUED) {
      await rejectApproval(round, accountId, 'DRAFTING_IN_PROGRESS', 'Examples are still being drafted. Wait until they are ready.');
    }

    const isJudge = round.mode === 'JUDGE';
    const issueKey = round.issueKey;
    const approvedAt = now();

    // Task 3.3: block approval while the story is STALE (or if it changed since start/confirm).
    if (!isJudge) {
      if (round.stale && round.stale.state === 'STALE') {
        await rejectApproval(
          round,
          accountId,
          'STORY_STALE',
          'The story changed after this round started. Confirm Continue anyway or Restart before approving.',
        );
      }
      if (round.storyHash && typeof loadStory === 'function') {
        const activeHash =
          round.stale && round.stale.state === 'CONFIRMED' && round.stale.confirmedHash
            ? round.stale.confirmedHash
            : round.storyHash;
        let currentStory = null;
        try {
          currentStory = await loadStory(issueKey);
        } catch {
          currentStory = null;
        }
        if (currentStory && hasStoryChanged(activeHash, currentStory)) {
          const detectedHash = computeStoryHash(currentStory);
          const staleRound = {
            ...round,
            stale: {
              state: 'STALE',
              detectedAt: approvedAt,
              detectedHash,
              confirmedAt: null,
              confirmedBy: null,
              confirmedHash: null,
            },
            updatedAt: approvedAt,
          };
          await repo.saveRound(staleRound);
          await audit({
            action: AuditAction.ROUND_STALE_DETECTED,
            actorType: ActorType.APP,
            actorAccountId: null,
            roundId: round.id,
            mode: round.mode,
            detail: { status: round.status, stage: 'APPROVE' },
            createdAt: approvedAt,
          });
          await rejectApproval(
            staleRound,
            accountId,
            'STORY_STALE',
            'The story changed after this round started. Confirm Continue anyway or Restart before approving.',
          );
        }
      }
    }

    const questions = await repo.getQuestions(round.id);
    const ordered = orderExamples(questions, await repo.listExamples(round.id));
    const examples = validateForApproval(ordered.map((e) => ({ ...e, roundId: round.id })));

    // Records a failed attempt: round stays RESOLVING (R-CE-5.5), no error body.
    async function failApproval(stage, error) {
      const code = error instanceof AppError ? error.code : ErrorCodes.INTERNAL;
      try {
        await repo.saveRound({ ...round, writeBack: { state: 'FAILED', at: approvedAt }, updatedAt: approvedAt });
        await audit({
          action: AuditAction.EXAMPLES_APPROVAL_FAILED,
          actorType: ActorType.HUMAN,
          actorAccountId: accountId,
          roundId: round.id,
          mode: round.mode,
          detail: { stage, code },
          createdAt: approvedAt,
        });
      } catch (bookkeepingError) {
        // Never hide the original failure behind a bookkeeping failure.
        console.error(`Could not record failed approval for round ${round.id}: ${bookkeepingError.message}`);
      }
      throw error instanceof AppError ? error : new AppError(ErrorCodes.INTERNAL, WRITE_FAILED_MESSAGE);
    }

    let supersedes = null;
    let version = 1;
    let created = null;
    if (!isJudge) {
      // 1) Previous property (asUser GET) so history and version are kept (R-CE-5.6, Task 4.1).
      let previous;
      try {
        previous = await writer.readAgreedExamples(issueKey);
      } catch (error) {
        await failApproval('READ_PREVIOUS', error);
      }
      let history = [];
      if (previous && typeof previous === 'object' && typeof previous.roundId === 'string' && previous.roundId) {
        const previousVersion = Number.isInteger(previous.version) && previous.version >= 1 ? previous.version : 1;
        const priorHistory = Array.isArray(previous.history) ? previous.history : [];
        if (previous.roundId !== round.id) {
          supersedes = previous.roundId;
          version = previousVersion + 1;
          history = [
            ...priorHistory,
            {
              version: previousVersion,
              roundId: previous.roundId,
              approvedBy: previous.approvedBy || null,
              approvedAt: previous.approvedAt || null,
              exampleCount: Array.isArray(previous.examples) ? previous.examples.length : 0,
            },
          ].slice(-20);
        } else {
          // Retry of THIS round (for example the property was written but the
          // round save failed): keep the version, history and what it superseded.
          supersedes = typeof previous.supersedes === 'string' && previous.supersedes ? previous.supersedes : null;
          version = previousVersion;
          history = priorHistory.slice(-20);
        }
      }

      // 2) Build the property with version and compact history (R-CE-5.3, Task 4.1).
      const property = {
        schemaVersion: AGREED_EXAMPLES_SCHEMA_VERSION,
        version,
        roundId: round.id,
        status: RoundStatus.DONE,
        approvedBy: accountId,
        approvedAt,
        supersedes,
        ...(history.length > 0 ? { history } : {}),
        examples: examples.map((e) => ({
          id: e.clientId,
          questionId: e.questionId,
          given: e.given,
          when: e.when,
          then: e.then,
        })),
      };

      // 3) Size check before any write (Jira limit: MAX_PROPERTY_CHARS).
      if (JSON.stringify(property).length > MAX_PROPERTY_CHARS) {
        throw new AppError(
          ErrorCodes.INVALID_INPUT,
          'The agreed examples are too large to save to Jira. Shorten or remove some examples.'
        );
      }

      // 4) Write (permission check asUser + PUT asApp happen inside the writer).
      try {
        const result = await writer.writeAgreedExamples({ round, issueKey, property });
        created = result && typeof result.created === 'boolean' ? result.created : null;
      } catch (error) {
        await failApproval('WRITE', error);
      }
    }

    // Success: the state machine is the only place that decides legal moves.
    assertTransition(round.status, RoundStatus.DONE);
    await repo.saveRound({
      ...round,
      status: RoundStatus.DONE,
      approvedBy: accountId,
      approvedAt,
      writeBack: { state: isJudge ? 'SKIPPED_SANDBOX' : 'WRITTEN', at: approvedAt },
      updatedAt: approvedAt,
    });

    await audit({
      action: AuditAction.EXAMPLES_APPROVED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: {
        approvedBy: accountId,
        approvedAt,
        examples: examples.length,
        questions: new Set(examples.map((e) => e.questionId)).size,
        supersedes,
        sandbox: isJudge,
        propertyCreated: created,
      },
      idempotencyKey: 'examples-approved',
      createdAt: approvedAt,
    });

    // Best effort, LIVE only: let waiting test checks start. A failure here is
    // logged by message and never fails the approval (JUDGE data is sandbox only).
    if (!isJudge && typeof onExamplesApproved === 'function') {
      try {
        await onExamplesApproved({
          round,
          issueKey,
          examples: examples.map((e) => ({
            id: e.clientId,
            questionId: e.questionId,
            given: e.given,
            when: e.when,
            then: e.then,
          })),
        });
      } catch (error) {
        console.error(`onExamplesApproved failed for round ${round.id}: ${error.message}`);
      }
    }

    return { roundId: round.id, status: RoundStatus.DONE, approvedBy: accountId, approvedAt, supersedes, version, sandbox: isJudge };
  }

  return { startResolution, saveDecisions, updateExample, addExample, removeExample, approveExamples };
}

/** Default wiring with the real modules, used by resolvers. */
export const resolutionService = createResolutionService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
  getStory: (issueKey) => fetchStory(issueKey),
});
