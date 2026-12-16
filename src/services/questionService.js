/**
 * Question service: the PM review rules for a DRAFT round's questions.
 *
 * Task 3.1 covers `updateQuestion`, `addQuestion` and `removeQuestion`
 * (R-QW-3.2, R-QW-3.3, R-QW-3.10). `regenerateQuestions`, `approveQuestions`
 * and `invitePlayers` are added by later tasks (3.2 to 3.4) in this same file.
 *
 * Same pattern as roundService.js: a factory with injected collaborators so
 * tests pass fakes and need no Forge runtime. `questionService` at the bottom
 * is the default wiring used by resolvers.
 *
 * Rules enforced here:
 *  - Only the round's PM may edit (R-QW-3.9). The check lives in ONE helper,
 *    `loadEditableRound`, so every operation in this file (and the later ones)
 *    gets it by calling that helper first.
 *  - Edits only happen while the round is DRAFT. Once OPEN, players are
 *    answering these exact questions, so changing them would invalidate answers.
 *  - A round keeps exactly MIN_QUESTIONS..MAX_QUESTIONS questions (currently
 *    exactly 3, so add and remove are both refused; the PM edits or
 *    regenerates instead).
 *  - Question text length follows the same limits as the AI output schema, so
 *    PM-written questions are as valid as AI-written ones.
 *
 * Audit (R-QW-3.10): editing or removing keeps the ORIGINAL text in the audit
 * entry. The audit row is written BEFORE the question list is saved: if the
 * save then fails, the PM retries and the audit simply records the same
 * (still unchanged) original again, whereas saving first could lose the
 * original forever if the audit write failed.
 *
 * IMPORTANT: this file runs inside resolvers (2 second budget). It never calls
 * the AI. It only imports the schema constants from the task definition.
 */
import { randomUUID } from 'crypto';
import { getRepository } from '../storage/repository';
import { RoundStatus, assertTransition } from '../storage/stateMachine';
import { writeAudit, ActorType, AuditAction } from './audit';
import { defaultEnqueue, QUESTION_GENERATION_QUEUE, GenerationState, roundService } from './roundService';
import { QUESTION_SCHEMA, MIN_QUESTIONS, MAX_QUESTIONS, MAX_OPTION_LENGTH } from '../ai/tasks/questionWriter';
import { AppError, ErrorCodes } from '../lib/errors';
import { settingsService } from './settingsService';
import { createNotificationService } from './notificationService';
import { notifyIssueUsers } from './jiraWriter';
import { createJiraClient } from './jiraClient';
import { MAX_REGENERATIONS } from '../lib/limits';

/** Marks a question the PM wrote (the AI worker uses 'AI' and 'CHECKLIST'). */
export const PM_ORIGIN = 'PM';

/** The PM may ask for a fresh question set at most this many times per round (R-QW-3.4). */
export { MAX_REGENERATIONS };

/** Quick choices in the picker: 15 min, 1 hour, 24 hours. Any whole number in range is also valid. */
export const TIME_LIMIT_OPTIONS_MINUTES = Object.freeze([15, 60, 1440]);
export const DEFAULT_TIME_LIMIT_MINUTES = 1440;
/** Allowed range for a round time limit: 5 minutes to 30 days (Requirement 7). */
export const MIN_TIME_LIMIT_MINUTES = 5;
export const MAX_TIME_LIMIT_MINUTES = 43200;

/** True when v is a whole number of minutes from MIN to MAX (inclusive). */
export function isValidTimeLimitMinutes(v) {
  return Number.isInteger(v) && v >= MIN_TIME_LIMIT_MINUTES && v <= MAX_TIME_LIMIT_MINUTES;
}

// Text limits come straight from the AI schema so there is one source of truth.
const TEXT_LIMITS = QUESTION_SCHEMA.properties.questions.items.properties.text;
const WHY_LIMITS = QUESTION_SCHEMA.properties.questions.items.properties.why_asked;
export const MIN_TEXT_LENGTH = TEXT_LIMITS.minLength;
export const MAX_TEXT_LENGTH = TEXT_LIMITS.maxLength;
export const MAX_WHY_LENGTH = WHY_LIMITS.maxLength;
export const MAX_OPTIONS = 5;

/** Trims and validates question text; returns the clean text. */
function validateText(text) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean.length < MIN_TEXT_LENGTH || clean.length > MAX_TEXT_LENGTH) {
    throw new AppError(
      ErrorCodes.INVALID_INPUT,
      `A question must be between ${MIN_TEXT_LENGTH} and ${MAX_TEXT_LENGTH} characters.`
    );
  }
  return clean;
}

/**
 * Validates optional answer choices when provided by the PM.
 * Returns `undefined` when omitted so callers that only edit text leave
 * existing options untouched.
 */
function validateOptions(options) {
  if (options === undefined) return undefined;
  if (!Array.isArray(options)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'Answer choices must be a list.');
  }
  const clean = [];
  for (const item of options) {
    if (typeof item !== 'string') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Each answer choice must be text.');
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_OPTION_LENGTH) {
      throw new AppError(
        ErrorCodes.INVALID_INPUT,
        `Each answer choice can be at most ${MAX_OPTION_LENGTH} characters.`
      );
    }
    clean.push(trimmed);
  }
  if (clean.length > MAX_OPTIONS) {
    throw new AppError(ErrorCodes.INVALID_INPUT, `A question can have at most ${MAX_OPTIONS} answer choices.`);
  }
  return clean;
}

function sameOptions(a = [], b = []) {
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  return listA.every((val, idx) => val === listB[idx]);
}

/** Returns a copy of the list sorted by position with positions renumbered 1..n. */
function renumber(questions) {
  return [...questions]
    .sort((a, b) => (a.position || 0) - (b.position || 0))
    .map((q, index) => ({ ...q, position: index + 1 }));
}

/**
 * @param {object} deps
 * @param {object} deps.repo   Repository (see storage/repository.js).
 * @param {Function} deps.audit (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now   () -> ISO time string.
 * @param {Function} deps.newId () -> new unique id string.
 * @param {Function} [deps.enqueue] (queueKey, payload) -> Promise. Producer only; used by regenerateQuestions.
 * @param {Function} [deps.invite]  ({ roundId, accountId, invitees }) -> Promise. Defaults to roundService.invitePlayers.
 */
export function createQuestionService({
  repo,
  audit,
  now,
  newId,
  enqueue = defaultEnqueue,
  // Resolved lazily so the real roundService is only touched when no fake is injected.
  invite = (args) => roundService.invitePlayers(args),
  notifyOpened = (payload) =>
    createNotificationService({
      getStoredSettings: () => settingsService.getStoredSettings(),
      notifyJiraUsers: notifyIssueUsers,
      getSiteUrl: async () => {
        const res = await createJiraClient().getServerInfo();
        return res && res.ok && res.data ? res.data.baseUrl : '';
      },
    }).notifyRoundOpened(payload),
}) {
  /**
   * The single PM + DRAFT guard (R-QW-3.9). Every PM review operation calls
   * this first. A rejected attempt is audited, like the roundService guards.
   *
   * @returns {Promise<object>} the round
   */
  async function loadEditableRound({ roundId, accountId }) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to edit questions.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    const reject = async (reason, code, message) => {
      await audit({
        action: AuditAction.QUESTION_EDIT_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason },
        createdAt: now(),
      });
      throw new AppError(code, message);
    };

    if (round.pmAccountId !== accountId) {
      await reject('NOT_PM', ErrorCodes.FORBIDDEN, 'Only the PM can edit the questions.');
    }
    if (round.status !== RoundStatus.DRAFT) {
      await reject('ROUND_NOT_DRAFT', ErrorCodes.INVALID_STATE, 'Questions can only be edited while the round is DRAFT.');
    }
    return round;
  }

  /** Loads the current questions in display order. */
  async function loadQuestions(roundId) {
    return renumber(await repo.getQuestions(roundId));
  }

  /**
   * PM edits the text of one question (R-QW-3.2, R-QW-3.10).
   * The question keeps its `origin` (AI / CHECKLIST / PM) and is flagged
   * `edited_by_pm`. The original text goes into the audit entry.
   *
   * @returns {Promise<{ question: object }>}
   */
  async function updateQuestion({ roundId, questionId, text, options, accountId } = {}) {
    const round = await loadEditableRound({ roundId, accountId });
    const clean = validateText(text);
    const cleanOptions = validateOptions(options);

    const questions = await loadQuestions(round.id);
    const target = questions.find((q) => q.id === questionId);
    if (!target) throw new AppError(ErrorCodes.NOT_FOUND, 'Question not found in this round.');

    const textUnchanged = target.text === clean;
    const optionsUnchanged = cleanOptions === undefined || sameOptions(target.options, cleanOptions);
    // Nothing changed: skip the write and the audit row.
    if (textUnchanged && optionsUnchanged) return { question: target };

    await audit({
      action: AuditAction.QUESTION_EDITED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      // Question text is not private (unlike answers), and R-QW-3.10 needs the original.
      detail: { questionId: target.id, origin: target.origin || null, originalText: target.text, newText: clean },
      createdAt: now(),
    });

    const updated = {
      ...target,
      text: clean,
      ...(cleanOptions !== undefined ? { options: cleanOptions } : {}),
      edited_by_pm: true,
    };
    await repo.saveQuestions(
      round.id,
      questions.map((q) => (q.id === target.id ? updated : q))
    );
    return { question: updated };
  }

  /**
   * PM adds a question (R-QW-3.2). Refused when MAX_QUESTIONS already exist (R-QW-3.3).
   * Added questions get origin 'PM' and cite the issue itself as source.
   *
   * @param {string} [args.why_asked] Optional short reason for the question.
   * @param {string[]} [args.options] Optional answer choices.
   * @returns {Promise<{ question: object, count: number }>}
   */
  async function addQuestion({ roundId, text, why_asked: whyAsked, options, accountId } = {}) {
    const round = await loadEditableRound({ roundId, accountId });
    const clean = validateText(text);
    const cleanOptions = validateOptions(options);
    const why = typeof whyAsked === 'string' ? whyAsked.trim() : '';
    if (why.length > MAX_WHY_LENGTH) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `The reason can be at most ${MAX_WHY_LENGTH} characters.`);
    }

    const questions = await loadQuestions(round.id);
    if (questions.length >= MAX_QUESTIONS) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `A round can have at most ${MAX_QUESTIONS} questions.`);
    }

    const generation = Number.isInteger(round.current_generation) ? round.current_generation : 1;
    const question = {
      id: `${round.id}:g${generation}:pm-${newId()}`,
      position: questions.length + 1,
      text: clean,
      why_asked: why || 'Added by the PM.',
      ...(cleanOptions && cleanOptions.length > 0 ? { options: cleanOptions } : {}),
      source_refs: [round.issueKey],
      origin: PM_ORIGIN,
      generation,
    };

    await audit({
      action: AuditAction.QUESTION_ADDED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { questionId: question.id, count: questions.length + 1 },
      createdAt: now(),
    });

    await repo.saveQuestions(round.id, [...questions, question]);
    return { question, count: questions.length + 1 };
  }

  /**
   * PM removes a question (R-QW-3.2). Refused when only 3 remain (R-QW-3.3),
   * so the PM can swap a question by adding first, then removing.
   * The removed text is kept in the audit entry.
   *
   * @returns {Promise<{ removed: string, count: number }>}
   */
  async function removeQuestion({ roundId, questionId, accountId } = {}) {
    const round = await loadEditableRound({ roundId, accountId });

    const questions = await loadQuestions(round.id);
    const target = questions.find((q) => q.id === questionId);
    if (!target) throw new AppError(ErrorCodes.NOT_FOUND, 'Question not found in this round.');
    if (questions.length <= MIN_QUESTIONS) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `A round needs at least ${MIN_QUESTIONS} questions.`);
    }

    await audit({
      action: AuditAction.QUESTION_REMOVED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { questionId: target.id, origin: target.origin || null, originalText: target.text, count: questions.length - 1 },
      createdAt: now(),
    });

    // Renumber so positions stay 1..n after the gap.
    await repo.saveQuestions(round.id, renumber(questions.filter((q) => q.id !== target.id)));
    return { removed: target.id, count: questions.length - 1 };
  }

  /**
   * PM asks for a fresh set of questions (R-QW-3.4). At most MAX_REGENERATIONS
   * times per round; `regeneration_count` on the round tracks it.
   *
   * No AI runs here (2 second resolver budget). We bump `current_generation`,
   * mark generation as QUEUED and push `{ roundId, generation }` to the same
   * queue startRound uses. The worker then writes the new list, which replaces
   * the old one, so PM edits to the current questions are lost on purpose.
   * Older queued jobs carry a lower generation and are ignored as stale.
   *
   * Retry safety: if the previous push failed (ENQUEUE_FAILED) the questions of
   * the current generation were never produced, so we just push again for the
   * SAME generation and do not spend another regeneration.
   *
   * @returns {Promise<{ roundId: string, generation: number, state: string, regenerationsLeft: number }>}
   */
  async function regenerateQuestions({ roundId, accountId } = {}) {
    const round = await loadEditableRound({ roundId, accountId });

    const used = Number.isInteger(round.regeneration_count) ? round.regeneration_count : 0;
    const currentGeneration = Number.isInteger(round.current_generation) ? round.current_generation : 1;
    const isRetry = Boolean(round.generation && round.generation.state === GenerationState.ENQUEUE_FAILED);

    if (!isRetry && used >= MAX_REGENERATIONS) {
      // Audited like the other rejected PM attempts.
      await audit({
        action: AuditAction.QUESTION_EDIT_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'REGENERATION_LIMIT' },
        createdAt: now(),
      });
      throw new AppError(
        ErrorCodes.INVALID_STATE,
        `Questions can be regenerated at most ${MAX_REGENERATIONS} times. Edit the current questions instead.`
      );
    }

    const generation = isRetry ? currentGeneration : currentGeneration + 1;
    const regenerationCount = isRetry ? used : used + 1;
    const requestedAt = now();

    // Save the new generation number BEFORE enqueueing, so the worker never sees
    // a job whose generation is ahead of the round.
    const updated = {
      ...round,
      current_generation: generation,
      regeneration_count: regenerationCount,
      generation: { state: GenerationState.QUEUED },
      updatedAt: requestedAt,
    };
    await repo.saveRound(updated);

    await audit({
      action: AuditAction.QUESTIONS_REGENERATION_REQUESTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { generation, regenerationCount, retry: isRetry },
      createdAt: requestedAt,
    });

    // Same handling as roundService: a queue outage is recorded on the round
    // (so the PM can retry) and never thrown; no story text is logged.
    try {
      await enqueue(QUESTION_GENERATION_QUEUE, { roundId: round.id, generation });
    } catch (error) {
      console.error(`Could not enqueue ${QUESTION_GENERATION_QUEUE} for round ${round.id}: ${error.message}`);
      updated.generation = { state: GenerationState.ENQUEUE_FAILED };
      updated.updatedAt = now();
      await repo.saveRound(updated);
    }

    return {
      roundId: round.id,
      generation,
      state: updated.generation.state,
      regenerationsLeft: Math.max(0, MAX_REGENERATIONS - regenerationCount),
    };
  }

  /**
   * PM invites players while reviewing questions (R-QW-3.6).
   *
   * Deliberately a thin delegate: roundService.invitePlayers already does
   * everything R-QW-3.6 needs (PM-only check, DEV/QA/AI roles, DRAFT or OPEN
   * only, dedupe by account+role, 5-player cap, audit of both invites and
   * rejections). Re-implementing it here would create two rule sets to keep in
   * sync. AI agents are invited exactly like humans: by their Atlassian account
   * id with role 'AI'.
   *
   * "At least one invited player besides the PM" is checked at approval time
   * (approveQuestions), because the PM may invite in several steps.
   *
   * Identity: `accountId` must come from req.context, never the payload.
   */
  async function invitePlayers({ roundId, accountId, invitees } = {}) {
    return invite({ roundId, accountId, invitees });
  }

  /**
   * PM approves the questions and opens the round (R-QW-3.3, 3.6, 3.7, 3.8).
   *
   * Steps: PM + DRAFT guard (so a second click on an already OPEN round gets a
   * clear INVALID_STATE and changes nothing), validate everything at once,
   * set `timerEndsAt` (the field submitAnswer and getRoundState already use for
   * the lazy deadline close), move DRAFT -> OPEN through the state machine,
   * save, then audit.
   *
   * Validation failures throw INVALID_INPUT with `details`, a list of every
   * reason, so the UI (task 4.6) can show them all in one go.
   *
   * @param {number} [args.timeLimitMinutes] 15, 60 or 1440. Defaults to 1440.
   * @returns {Promise<{ roundId: string, status: string, timerEndsAt: string, timeLimitMinutes: number, questionCount: number }>}
   */
  async function approveQuestions({ roundId, accountId, timeLimitMinutes } = {}) {
    const round = await loadEditableRound({ roundId, accountId });

    const defaultLimit = round.roundCloses === 'BEFORE_SPRINT_PLANNING' ? 4320 : DEFAULT_TIME_LIMIT_MINUTES;
    const limit = timeLimitMinutes === undefined || timeLimitMinutes === null ? defaultLimit : timeLimitMinutes;
    const minQuestions = Number.isInteger(round.targetQuestionCount) && round.targetQuestionCount >= 2
      ? Math.min(MIN_QUESTIONS, round.targetQuestionCount)
      : MIN_QUESTIONS;
    const questions = await loadQuestions(round.id);
    const players = await repo.getPlayers(round.id);

    // Collect every problem so the PM sees them all at once.
    const reasons = [];
    if (!isValidTimeLimitMinutes(limit)) {
      reasons.push('The time limit must be a whole number of minutes from 5 to 43200 (30 days).');
    }
    // Do not approve while the worker may still replace the question list.
    if (round.generation && round.generation.state === GenerationState.QUEUED) {
      reasons.push('Questions are still being generated. Wait until they are ready.');
    }
    if (questions.length < minQuestions || questions.length > MAX_QUESTIONS) {
      reasons.push(`A round needs ${minQuestions} to ${MAX_QUESTIONS} questions (it has ${questions.length}).`);
    }
    questions.forEach((q) => {
      const length = typeof q.text === 'string' ? q.text.trim().length : 0;
      if (length < MIN_TEXT_LENGTH || length > MAX_TEXT_LENGTH) {
        reasons.push(`Question ${q.position} must be between ${MIN_TEXT_LENGTH} and ${MAX_TEXT_LENGTH} characters.`);
      }
    });
    if (!players.some((p) => p.role !== 'PM')) {
      reasons.push('Invite at least one player besides yourself.');
    }

    if (reasons.length > 0) {
      await audit({
        action: AuditAction.QUESTIONS_APPROVAL_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reasonCount: reasons.length },
        createdAt: now(),
      });
      const error = new AppError(ErrorCodes.INVALID_INPUT, 'The questions cannot be approved yet.');
      // toSafeError passes `details` through as error.details for the UI.
      error.details = reasons;
      throw error;
    }

    const approvedAt = now();
    const timerEndsAt = new Date(new Date(approvedAt).getTime() + limit * 60 * 1000).toISOString();

    // Use the shared state machine, never set status directly.
    assertTransition(round.status, RoundStatus.OPEN);
    await repo.saveRound({
      ...round,
      status: RoundStatus.OPEN,
      timerEndsAt,
      timeLimitMinutes: limit,
      updatedAt: approvedAt,
    });

    await audit({
      action: AuditAction.QUESTIONS_APPROVED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      // Ids and counts only. No answers exist yet, and question text is not repeated.
      detail: { questionCount: questions.length, questionIds: questions.map((q) => q.id), timeLimitMinutes: limit, timerEndsAt },
      idempotencyKey: 'questions-approved',
      createdAt: approvedAt,
    });

    if (round.mode === 'LIVE' && typeof notifyOpened === 'function') {
      try {
        await notifyOpened({
          issueKey: round.issueKey,
          summary: round.context && round.context.story ? round.context.story.summary : '',
          roundId: round.id,
          timeLimitMinutes: limit,
          accountIds: players.filter((p) => p && !p.simulated && p.role !== 'PM').map((p) => p.accountId),
          round,
        });
      } catch (_err) {
        // Best-effort webhook: never fail question approval if webhook is unreachable.
      }
    }

    return { roundId: round.id, status: RoundStatus.OPEN, timerEndsAt, timeLimitMinutes: limit, questionCount: questions.length };
  }

  return { updateQuestion, addQuestion, removeQuestion, regenerateQuestions, invitePlayers, approveQuestions };
}

/** Default wiring with the real modules, used by resolvers. */
export const questionService = createQuestionService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
  newId: () => randomUUID(),
});
