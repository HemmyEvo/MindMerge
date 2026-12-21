/**
 * Round service: the business rules behind the round resolvers.
 *
 * This file currently holds `startRound` (task 4.3) and `invitePlayers`
 * (task 4.4). `getRoundState`, `submitAnswer` and `closeRound` are added by later tasks.
 *
 * Why a service layer: resolvers (and later MCP/Rovo handlers) stay thin and
 * call the same rules, so every caller passes the same checks (design.md).
 *
 * Why a factory (`createRoundService`): every collaborator (storage, context
 * gathering, queue, audit, clock, id generator) is injected. Tests pass fakes
 * and need no Forge runtime. `roundService` at the bottom is the default
 * wiring with the real modules.
 *
 * IMPORTANT (R-RE-4.2): this file must never import anything from `src/ai/`.
 * Resolvers have a 2 second budget, so slow AI work is only *queued* here and
 * done later by the queue consumer.
 */
import { randomUUID } from 'crypto';
import { Queue } from '@forge/events';
import { getRepository } from '../storage/repository';
import { playerId, answerId } from '../storage/keys';
import { RoundStatus, assertTransition, isRevealed } from '../storage/stateMachine';
import { redactRoundForViewer } from './privacy';
import { orderExamples, toClientExample } from '../storage/exampleRecords';
import { buildRevealView } from './comparisonService';
import { getContext, fetchStory } from './contextService';
import { computeStoryHash, hasStoryChanged } from '../lib/storyHash';
import { mcpConnectionService } from './mcpConnectionService';
import { settingsService, normalizeSettings } from './settingsService';
import { createNotificationService } from './notificationService';
import { notifyIssueUsers } from './jiraWriter';
import { createJiraClient } from './jiraClient';
import { computeRisk } from './riskService';
import { writeAudit, ActorType, AuditAction } from './audit';
import { AppError, ErrorCodes } from '../lib/errors';
import { MAX_REGENERATIONS } from '../lib/limits';

/** Queue key for the question-writer job. The consumer is built in a later spec. */
export const QUESTION_GENERATION_QUEUE = 'question-generation';

/** Queue key for the blind answer-comparison job (consumer built in a later spec). */
export const ANSWER_COMPARISON_QUEUE = 'answer-comparison';

/**
 * Tracks whether the question job was handed to the queue. It lives on the
 * round so a failed enqueue is visible and can be retried (R-RE-4.2).
 */
export const GenerationState = Object.freeze({
  QUEUED: 'QUEUED',
  READY: 'READY', // set by the question-generation worker once the questions are saved
  ENQUEUE_FAILED: 'ENQUEUE_FAILED', // round is saved; calling startRound again retries the enqueue
});

/** Minimum gap between two "Retry comparison" requests for the same round. */
export const COMPARISON_RETRY_COOLDOWN_MS = 30 * 1000;

const VALID_MODES = ['LIVE', 'JUDGE'];

/** Jira project key: starts with a letter, then letters, digits or "_" (2 to 10 chars is Jira's default). */
const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;

/** Roles an invitee may have, and the A to Z anonymization limit. */
const INVITE_ROLES = ['PM', 'DEV', 'QA', 'AI'];
export const MAX_PLAYERS = 26;

/** Longest answer accepted, in characters, after trimming. */
export const MAX_ANSWER_LENGTH = 2000;

/**
 * Default producer: pushes a job to the `question-generation` queue.
 *
 * Why the payload is only `{ roundId }`: the consumer reloads everything from
 * storage, so retries are idempotent (keyed by round id) and no story text or
 * account data travels through the queue.
 */
export async function defaultEnqueue(queueKey, payload) {
  const queue = new Queue({ key: queueKey });
  // @forge/events v2+ requires each event to be shaped { body: {...} }.
  // Pushing the payload directly fails with "Event body must be an object".
  // The consumer reads it back from `event.body`.
  return queue.push({ body: payload });
}

/**
 * @param {object} deps
 * @param {object} deps.repo         Repository (see storage/repository.js).
 * @param {Function} deps.getContext  (issueKey, { mode, cloudId }) -> context object.
 * @param {Function} deps.computeRisk (context) -> { level, flags }.
 * @param {Function} deps.enqueue     (queueKey, payload) -> Promise. Producer only.
 * @param {Function} deps.audit       (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now         () -> ISO time string.
 * @param {Function} deps.newId       () -> new unique id string.
 */
export function createRoundService({
  repo,
  getContext: loadContext,
  getStory: loadStory = null,
  computeRisk: scoreRisk,
  enqueue,
  audit,
  now,
  newId,
  // Lazy default: looks the connection record up only when an AI invitee exists.
  isMcpConnected = (aiAccountId) => mcpConnectionService.isConnected(aiAccountId),
  notifyInvite = (payload) =>
    createNotificationService({
      notifyJiraUsers: notifyIssueUsers,
      getSiteUrl: async () => {
        const res = await createJiraClient().getServerInfo();
        return res && res.ok && res.data ? res.data.baseUrl : '';
      },
    }).notifyRoundInvited(payload),
  getCustomRoles = async () => {
    try {
      const settings = await settingsService.getStoredSettings();
      return Array.isArray(settings && settings.customRoles) ? settings.customRoles : [];
    } catch {
      return [];
    }
  },
  canHostRound = null,
}) {
  /**
   * Hands the question job to the queue and records the outcome on the round.
   * Never throws: a queue outage must not lose a round that is already saved.
   */
  async function enqueueQuestionJob(round, accountId) {
    try {
      await enqueue(QUESTION_GENERATION_QUEUE, { roundId: round.id });
      round.generation = { state: GenerationState.QUEUED };
    } catch (error) {
      // Log only the error message: it holds no story text or account data.
      console.error(`Could not enqueue ${QUESTION_GENERATION_QUEUE} for round ${round.id}: ${error.message}`);
      round.generation = { state: GenerationState.ENQUEUE_FAILED };
    }
    round.updatedAt = now();
    await repo.saveRound(round);

    if (round.generation.state === GenerationState.ENQUEUE_FAILED) {
      // Audit is best effort here: the failed state on the round is the source of truth.
      try {
        await audit({
          action: AuditAction.ROUND_CREATED,
          actorType: ActorType.APP,
          actorAccountId: null,
          roundId: round.id,
          mode: round.mode,
          detail: { event: 'QUESTION_JOB_ENQUEUE_FAILED', requestedBy: accountId },
          idempotencyKey: 'enqueue-failed',
          createdAt: round.updatedAt,
        });
      } catch (auditError) {
        console.error(`Could not audit enqueue failure for round ${round.id}: ${auditError.message}`);
      }
    }
    return round.generation.state;
  }

  /**
   * Starts a round for an issue, or returns the one already running.
   *
   * @param {object} args
   * @param {string} args.issueKey
   * @param {'LIVE'|'JUDGE'} [args.mode]
   * @param {string} args.accountId  From req.context.accountId (R-RE-4.12), never the payload.
   * @param {string} [args.cloudId]  From req.context.cloudId; used by Teamwork Graph.
   * @returns {Promise<{ roundId: string, status: string, risk: object, generation: string, reused: boolean }>}
   */
  async function startRound({ issueKey, mode = 'LIVE', accountId, cloudId } = {}) {
    // The caller identity is mandatory: it becomes the PM (R-RE-4.1).
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to start an alignment.');
    if (!issueKey || typeof issueKey !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'An issue key is required.');
    if (!VALID_MODES.includes(mode)) throw new AppError(ErrorCodes.INVALID_INPUT, 'Mode must be LIVE or JUDGE.');

    // 1) Duplicate check (R-RE-4.3). The index is mode-aware, so a JUDGE
    //    sandbox round never blocks or reuses a LIVE round.
    const activeId = await repo.getActiveRoundId(mode, issueKey);
    if (activeId) {
      const existing = await repo.getRound(activeId);
      if (existing && existing.status !== RoundStatus.DONE) {
        // Self-heal: a DRAFT round whose queue push failed earlier gets another try.
        // (Only the PM may do this, so strangers can't trigger repeated pushes.)
        if (
          existing.status === RoundStatus.DRAFT &&
          existing.generation &&
          existing.generation.state === GenerationState.ENQUEUE_FAILED &&
          existing.pmAccountId === accountId
        ) {
          await enqueueQuestionJob(existing, accountId);
        }
        return {
          roundId: existing.id,
          status: existing.status,
          risk: existing.risk,
          generation: existing.generation ? existing.generation.state : GenerationState.QUEUED,
          reused: true,
        };
      }
    }

    // 2) Gather context. LIVE uses asUser() Jira reads; JUDGE returns bundled
    //    sample data and never calls Jira (R-RE-2.7). Only an unreadable story throws.
    if (mode === 'LIVE' && typeof canHostRound === 'function') {
      const allowedHost = await canHostRound(accountId);
      if (!allowedHost) {
        throw new AppError(
          ErrorCodes.FORBIDDEN,
          'Only Jira site administrators or designated alignment hosts in Settings can start an alignment.',
        );
      }
    }
    const context = await loadContext(issueKey, { mode, cloudId });

    // Load saved site/project settings for LIVE rounds (falls back to defaults in tests).
    const storedSettings = mode === 'LIVE' && typeof repo.getSettings === 'function'
      ? await repo.getSettings('default')
      : null;
    const settings = normalizeSettings(storedSettings);

    // 3) Deterministic risk rules, no AI (R-RE-3.1, R-RE-3.5).
    const risk = scoreRisk(context, {
      threshold: settings.riskThreshold,
      enabledSignals: settings.enabledSignals,
      suggestOnRiskyStories: settings.suggestOnRiskyStories,
    });

    // 4) Create the DRAFT round (R-RE-1.2). The repository adds the JUDGE
    //    sandbox marker (R-RE-1.4). timerEndsAt is set later, when the round opens.
    const createdAt = now();
    const storyHash = mode === 'LIVE' ? computeStoryHash(context && context.story) : null;
    const round = {
      id: newId(),
      issueKey,
      mode,
      status: RoundStatus.DRAFT,
      pmAccountId: accountId,
      context,
      risk,
      ...(mode === 'LIVE' ? { roundCloses: settings.roundCloses, targetQuestionCount: settings.questionsPerRound } : {}),
      ...(storyHash ? { storyHash, stale: null } : {}),
      timerEndsAt: null,
      createdAt,
      updatedAt: createdAt,
    };
    await repo.saveRound(round);

    // 5) The caller becomes the PM player. The id is deterministic, so a retry overwrites.
    await repo.savePlayers(round.id, [
      {
        id: playerId(round.id, accountId, 'PM'),
        accountId,
        role: 'PM',
        displayLabel: 'PM',
        done: false,
        simulated: false,
      },
    ]);

    // 6) Publish the round as the issue's active round last, so a half-created
    //    round is never returned to someone else by the duplicate check.
    await repo.setActiveRoundId(mode, issueKey, round.id);

    // 7) Audit (R-RE-1.6). The actor is the human PM who clicked "Start round".
    await audit({
      action: AuditAction.ROUND_CREATED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode,
      detail: { issueKey, riskLevel: risk.level },
      idempotencyKey: 'created',
      createdAt,
    });

    // 8) Queue the AI work (R-RE-4.2). Producer only: no AI call happens here.
    const generation = await enqueueQuestionJob(round, accountId);

    return { roundId: round.id, status: round.status, risk, generation, reused: false };
  }

  /**
   * PM invites players (R-RE-4.4).
   *
   * Players are keyed by (round, account, role) through playerId(), so inviting
   * the same person with the same role twice changes nothing (idempotent).
   * Simulated players already in the round count toward the cap (R-RE-7.4).
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.accountId  From req.context.accountId (R-RE-4.12), never the payload.
   * @param {Array<{accountId: string, role: string}>} args.invitees
   * @returns {Promise<{ roundId: string, added: number, total: number, roles: string[] }>}
   *          Counts and roles only. Never answers (R-RE-4.6).
   */
  async function invitePlayers({ roundId, accountId, invitees } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to invite players.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Only the PM may invite. A rejected attempt is audited.
    if (round.pmAccountId !== accountId) {
      await audit({
        action: AuditAction.PLAYER_INVITE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'NOT_PM' },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can invite players.');
    }

    // Validate input before touching state.
    if (!Array.isArray(invitees) || invitees.length === 0) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'At least one invitee is required.');
    }
    const customRoles = await getCustomRoles();
    const allowedCustom = new Set(Array.isArray(customRoles) ? customRoles : []);
    for (const invitee of invitees) {
      if (!invitee || typeof invitee.accountId !== 'string' || !invitee.accountId) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Each invitee needs an account id.');
      }
      const rawRole = typeof invitee.role === 'string' ? invitee.role.trim() : '';
      if (!INVITE_ROLES.includes(rawRole) && !allowedCustom.has(rawRole)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Role must be PM, DEV, QA, AI, or a configured company role.');
      }
      invitee.role = rawRole;
    }

    if (round.status !== RoundStatus.DRAFT && round.status !== RoundStatus.OPEN) {
      // Wrong-state attempts are audited too, like the NOT_PM rejection above.
      await audit({
        action: AuditAction.PLAYER_INVITE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'ROUND_NOT_EDITABLE' },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_STATE, 'Players can only be invited while the round is DRAFT or OPEN.');
    }

    // AI invitees must have connected an AI agent to Symmetry MCP (R-8.3).
    // Only AI invitees are checked, never PM/DEV/QA. The whole batch is rejected
    // before anything is saved if any AI invitee is not connected.
    const aiIds = [...new Set(invitees.filter((i) => i.role === 'AI').map((i) => i.accountId))];
    for (const aiId of aiIds) {
      if (!(await isMcpConnected(aiId))) {
        await audit({
          action: AuditAction.PLAYER_INVITE_REJECTED,
          actorType: ActorType.HUMAN,
          actorAccountId: accountId,
          roundId: round.id,
          mode: round.mode,
          detail: { reason: 'AI_NOT_CONNECTED' },
          createdAt: now(),
        });
        throw new AppError(
          ErrorCodes.INVALID_STATE,
          'That person has not connected an AI agent to MindMerge MCP yet. Set up MCP on the Connections page first.'
        );
      }
    }

    // Merge by deterministic id: duplicates (in storage or in the request) collapse.
    // One person may only hold one human role (plus optionally one AI agent slot).
    const existing = await repo.getPlayers(round.id);
    const byId = new Map(existing.map((player) => [player.id, player]));
    const hasHumanRole = (accId) => {
      for (const player of byId.values()) {
        if (player.accountId === accId && player.role !== 'AI') return true;
      }
      return false;
    };
    const newPlayers = [];
    for (const { accountId: inviteeId, role } of invitees) {
      const id = playerId(round.id, inviteeId, role);
      if (byId.has(id)) continue;
      if (role !== 'AI' && hasHumanRole(inviteeId)) continue;
      const player = { id, accountId: inviteeId, role, displayLabel: role, done: false, simulated: false };
      byId.set(id, player);
      newPlayers.push(player);
    }

    if (byId.size > MAX_PLAYERS) {
      // The whole batch is rejected (nothing is saved) so labels A to E always
      // cover every player. The rejection is audited like the other invite failures.
      await audit({
        action: AuditAction.PLAYER_INVITE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'PLAYER_CAP', max: MAX_PLAYERS, attempted: byId.size },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_INPUT, `A round can have at most ${MAX_PLAYERS} players.`);
    }

    let notification = null;
    if (newPlayers.length > 0) {
      await repo.savePlayers(round.id, [...byId.values()]);
      await audit({
        action: AuditAction.PLAYER_INVITED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { invited: newPlayers.map((p) => ({ accountId: p.accountId, role: p.role })) },
        createdAt: now(),
      });
      if (round.mode === 'LIVE' && typeof notifyInvite === 'function') {
        try {
          notification = await notifyInvite({
            issueKey: round.issueKey,
            summary: round.context && round.context.story ? round.context.story.summary : '',
            roundId: round.id,
            invitees: newPlayers,
            round,
          });
        } catch (_err) {
          notification = { sent: false, reason: 'ERROR' };
        }
      }
    }

    return {
      roundId: round.id,
      added: newPlayers.length,
      total: byId.size,
      roles: [...byId.values()].map((p) => p.role),
      ...(notification ? { notification } : {}),
    };
  }

  /**
   * Shared internal helper: moves an OPEN round to CLOSED and queues the
   * blind comparison. Reused by lazy timer close, auto-close on the last
   * answer, and (later tasks) the PM's manual close.
   *
   * Idempotent: the round is re-read first, and if somebody else already
   * closed it we do nothing (no second audit row, no second queue job).
   * `assertTransition` guarantees only OPEN -> CLOSED can happen here.
   *
   * @returns {Promise<{ round: object, closedNow: boolean }>}
   */
  async function transitionToClosed(round, { reason, actorType = ActorType.APP, actorAccountId = null }) {
    const fresh = (await repo.getRound(round.id)) || round;
    if (fresh.status !== RoundStatus.OPEN) return { round: fresh, closedNow: false };

    assertTransition(fresh.status, RoundStatus.CLOSED);
    const closedAt = now();
    const closed = { ...fresh, status: RoundStatus.CLOSED, closedAt, updatedAt: closedAt };
    await repo.saveRound(closed);

    // Fixed idempotency key: a retry overwrites the same audit row (R-RE-1.3).
    await audit({
      action: AuditAction.ROUND_STATUS_CHANGED,
      actorType,
      actorAccountId,
      roundId: closed.id,
      mode: closed.mode,
      detail: { from: RoundStatus.OPEN, to: RoundStatus.CLOSED, reason },
      idempotencyKey: 'OPEN_TO_CLOSED',
      createdAt: closedAt,
    });

    // Hand the AI comparison to the queue. Payload is only the round id; the
    // consumer is idempotent by round id. A queue failure is logged, never
    // thrown: the round is already CLOSED and the PM can retry from the UI.
    try {
      await enqueue(ANSWER_COMPARISON_QUEUE, { roundId: closed.id });
    } catch (error) {
      console.error(`Could not enqueue ${ANSWER_COMPARISON_QUEUE} for round ${closed.id}: ${error.message}`);
    }
    return { round: closed, closedNow: true };
  }

  /**
   * R-RE-4.9: closes the round once every player has answered every question.
   * Returns the (possibly updated) round. Only acts on OPEN rounds.
   */
  async function closeIfComplete(round, questions, players, answers) {
    if (round.status !== RoundStatus.OPEN || questions.length === 0 || players.length === 0) return round;
    const answered = new Set(answers.map((a) => `${a.playerId}|${a.questionId}`));
    const complete = players.every((p) => questions.every((q) => answered.has(`${p.id}|${q.id}`)));
    if (!complete) return round;
    const result = await transitionToClosed(round, { reason: 'ALL_ANSWERED' });
    return result.round;
  }

  /**
   * Returns the viewer-specific state of a round (R-RE-4.5, 4.6, 4.9, 4.10).
   * Looks the round up by id, or by the issue's active round.
   *
   * @param {object} args
   * @param {string} [args.roundId]
   * @param {string} [args.issueKey]
   * @param {'LIVE'|'JUDGE'} [args.mode]
   * @param {string} args.accountId  From req.context.accountId (R-RE-4.12).
   */
  async function getRoundState({ roundId, issueKey, mode = 'LIVE', accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view a round.');
    if (!VALID_MODES.includes(mode)) throw new AppError(ErrorCodes.INVALID_INPUT, 'Mode must be LIVE or JUDGE.');

    let round = null;
    if (roundId) {
      round = await repo.getRound(roundId);
      if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');
    } else {
      if (!issueKey || typeof issueKey !== 'string') {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id or issue key is required.');
      }
      const activeId = await repo.getActiveRoundId(mode, issueKey);
      round = activeId ? await repo.getRound(activeId) : null;
      // A finished round no longer counts as active: show the "start" state.
      if (round && round.status === RoundStatus.DONE) round = null;
    }

    // No round yet: the UI shows "Start round". Anyone may see this; the PM
    // check happens in startRound. No round data is exposed.
    if (!round) {
      return { round: null, issueKey: issueKey || null, mode, canStart: true };
    }

    // Only invited players and the PM may look (R-RE-4.12).
    const players = await repo.getPlayers(round.id);
    const own = players.filter((p) => !p.simulated && p.accountId === accountId);
    const isPm = round.pmAccountId === accountId;
    if (own.length === 0 && !isPm) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You are not part of this round.');
    }

    // Task 3.3: compare stored storyHash against live Jira story (best effort, never fails reads).
    if (
      round.mode === 'LIVE' &&
      round.status !== RoundStatus.DONE &&
      round.storyHash &&
      typeof loadStory === 'function'
    ) {
      const activeHash =
        round.stale && round.stale.state === 'CONFIRMED' && round.stale.confirmedHash
          ? round.stale.confirmedHash
          : round.storyHash;
      let currentStory = null;
      try {
        currentStory = await loadStory(round.issueKey);
      } catch {
        currentStory = null;
      }
      if (currentStory && hasStoryChanged(activeHash, currentStory)) {
        const detectedAt = now();
        const detectedHash = computeStoryHash(currentStory);
        if (!round.stale || round.stale.state !== 'STALE' || round.stale.detectedHash !== detectedHash) {
          round = {
            ...round,
            stale: {
              state: 'STALE',
              detectedAt,
              detectedHash,
              confirmedAt: null,
              confirmedBy: null,
              confirmedHash: null,
            },
            updatedAt: detectedAt,
          };
          await repo.saveRound(round);
          await audit({
            action: AuditAction.ROUND_STALE_DETECTED,
            actorType: ActorType.APP,
            actorAccountId: null,
            roundId: round.id,
            mode: round.mode,
            detail: { status: round.status },
            createdAt: detectedAt,
          });
        }
      }
    }

    // Lazy timer close (R-RE-4.5): no scheduler, so the first read after the deadline closes it.
    if (round.status === RoundStatus.OPEN && round.timerEndsAt && new Date(round.timerEndsAt) <= new Date(now())) {
      round = (await transitionToClosed(round, { reason: 'TIMER_EXPIRED' })).round;
    }

    const questions = await repo.getQuestions(round.id);
    const answers = round.status === RoundStatus.DRAFT ? [] : await repo.getAnswers(round.id, questions, players);
    round = await closeIfComplete(round, questions, players, answers);

    // The ONLY place answer data enters the response (R-RE-4.6).
    // Comparisons are only read from storage once revealed (R-CE-2.1); before
    // that we do not even touch them. The records hold the server-only
    // labelMap, so they go through redactRoundForViewer (toClientComparison).
    const comparisons = isRevealed(round.status) ? await repo.listComparisons(round.id) : [];
    const safe = redactRoundForViewer(round, answers, accountId, players, comparisons);
    const ownIds = new Set(own.map((p) => p.id));

    // Reveal view model (R-CE-2.2 to 2.5): built server-side from the stored
    // labelMap, which never leaves this function. Null before reveal.
    const reveal = buildRevealView({
      revealed: isRevealed(round.status),
      questions,
      comparisons,
      answers,
      players,
      viewerAccountId: accountId,
    });

    // Agreed examples and the drafting state (R-CE-4.6), only while RESOLVING or
    // DONE, and only for the PM and invited players (checked above). Example
    // text is agreed behaviour, not private answers. Built field by field.
    const showExamples = round.status === RoundStatus.RESOLVING || round.status === RoundStatus.DONE;
    const examples = showExamples ? orderExamples(questions, await repo.listExamples(round.id)) : [];

    // The PM's saved decisions (task 5.6) so the resolution form can be
    // pre-filled after a refresh. PM only: players see the agreed examples but
    // not the PM's working choices. Built field by field (no stored extras).
    const decisions =
      showExamples && isPm
        ? (await repo.listDecisions(round.id)).map((d) => ({
            questionId: d.questionId,
            chosenAnswerId: d.chosenAnswerId || null,
            customText: typeof d.customText === 'string' ? d.customText : '',
          }))
        : null;

    return {
      ...(decisions ? { decisions } : {}),
      ...(showExamples
        ? {
            examples: examples.map((e) => toClientExample(e)),
            drafting: {
              state: round.drafting && round.drafting.state ? round.drafting.state : null,
              origin: round.drafting && round.drafting.origin ? round.drafting.origin : null,
            },
          }
        : {}),
      round: {
        id: round.id,
        issueKey: round.issueKey,
        mode: round.mode,
        status: round.status,
        timerEndsAt: round.timerEndsAt || null,
        // Lets the waiting view offer "Retry comparison" if CLOSED lasts too long.
        closedAt: round.closedAt || null,
        risk: round.risk || null,
        generation: round.generation ? round.generation.state : null,
        ...(round.stale && round.stale.state === 'STALE'
          ? { stale: true, staleStatus: 'STALE' }
          : { stale: false, staleStatus: (round.stale && round.stale.state) || null }),
        // Approver and date, only once the round is DONE (R-CE-6.1). Account
        // id and ISO time are not secret: every invited player sees the
        // approved examples anyway. Built field by field.
        ...(round.status === RoundStatus.DONE && typeof round.approvedBy === 'string'
          ? {
              approvedBy: round.approvedBy,
              approvedAt: typeof round.approvedAt === 'string' ? round.approvedAt : null,
            }
          : {}),
        // PM only (R-CE-5.5): lets the approve control show "the last save to
        // Jira failed" after a reload. Built field by field: state + time only.
        ...(isPm && round.writeBack && round.writeBack.state
          ? { writeBack: { state: round.writeBack.state, at: round.writeBack.at || null } }
          : {}),
      },
      questions: questions.map((q) => ({
        id: q.id,
        position: q.position,
        text: q.text,
        why_asked: q.why_asked,
        source_refs: q.source_refs || q.sourceRefs || [],
        // Suggested answers shown as radio choices on the answer form. Older
        // rounds (and PM-added questions) have none: the form then shows only
        // the free-text box. Same for every player, so no privacy concern.
        options: Array.isArray(q.options) ? q.options.filter((o) => typeof o === 'string') : [],
        // Shown on the PM review list (R-QW-3.1). Not sensitive: no answers here.
        origin: q.origin || null,
        edited_by_pm: q.edited_by_pm === true,
      })),
      answersRevealed: safe.answersRevealed,
      answers: safe.answers,
      // Key present only when revealed; absent otherwise.
      ...(safe.comparisons ? { comparisons: safe.comparisons } : {}),
      ...(reveal ? { reveal } : {}),
      players: safe.players.map((p) => ({ ...p, isYou: ownIds.has(p.playerId) })),
      viewerRoles: own.map((p) => p.role),
      isPm,
      // PM-only: how many "Regenerate" requests remain (R-QW-3.4). Players
      // never receive this field.
      ...(isPm
        ? {
            regenerationsLeft: Math.max(
              0,
              MAX_REGENERATIONS - (Number.isInteger(round.regeneration_count) ? round.regeneration_count : 0)
            ),
          }
        : {}),
      canStart: false,
    };
  }

  /**
   * Shared implementation behind `submitAnswer` and `submitSimulatedAnswer`.
   * `simulatedPlayerId` is only ever set by the dev-only wrapper below.
   */
  async function saveAnswerFor({ roundId, questionId, text, accountId, playerRole, simulatedPlayerId }) {
    const simulated = Boolean(simulatedPlayerId);
    if (!simulated && !accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to answer.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Who is writing? Real callers: identity comes ONLY from accountId (R-RE-4.12).
    // Simulated players are never matched by a real account id.
    const actor = simulated
      ? { actorType: ActorType.APP, actorAccountId: null }
      : { actorType: ActorType.HUMAN, actorAccountId: accountId };

    // Rejections are audited (R-RE-4.8). The detail holds reason codes only, never answer text.
    const reject = async (reason, code, message) => {
      await audit({
        action: AuditAction.ANSWER_REJECTED,
        ...actor,
        roundId: round.id,
        mode: round.mode,
        detail: { reason, questionId: typeof questionId === 'string' ? questionId : null },
        createdAt: now(),
      });
      throw new AppError(code, message);
    };

    // 1) Invitation check (R-RE-4.7).
    const players = await repo.getPlayers(round.id);
    let player;
    if (simulated) {
      player = players.find((p) => p.simulated && p.id === simulatedPlayerId);
      if (!player) throw new AppError(ErrorCodes.NOT_FOUND, 'Simulated player not found.');
    } else {
      const own = players.filter((p) => !p.simulated && p.accountId === accountId);
      if (own.length === 0) await reject('NOT_INVITED', ErrorCodes.FORBIDDEN, 'You are not a player in this round.');
      if (playerRole) {
        player = own.find((p) => p.role === playerRole);
        if (!player) await reject('ROLE_NOT_INVITED', ErrorCodes.FORBIDDEN, 'You are not invited with that role.');
      } else if (own.length === 1) {
        player = own[0];
      } else if (own.filter((p) => p.role !== 'AI').length === 1) {
        // One account holding a human role plus an AI role (R-MCP-4.1): the
        // panel sends no role and means the human one. Agent calls pass
        // playerRole 'AI' explicitly, so they never land here.
        player = own.find((p) => p.role !== 'AI');
      } else {
        // A viewer with several roles must say which one is answering.
        throw new AppError(ErrorCodes.INVALID_INPUT, 'You have several roles in this round. Say which role is answering.');
      }
    }

    // 2a) Deadline: there is no scheduler, so an expired OPEN round is closed
    //     lazily here, and the late answer is then rejected (R-RE-4.5, 4.8).
    if (round.status === RoundStatus.OPEN && round.timerEndsAt && new Date(round.timerEndsAt) <= new Date(now())) {
      await transitionToClosed(round, { reason: 'TIMER_EXPIRED' });
      await reject('DEADLINE_PASSED', ErrorCodes.INVALID_STATE, 'The round timer has ended. Answers are no longer accepted.');
    }

    // 2b) Only an OPEN round accepts answers (R-RE-4.8).
    if (round.status !== RoundStatus.OPEN) {
      await reject('ROUND_NOT_OPEN', ErrorCodes.INVALID_STATE, 'This round is not open for answers.');
    }

    // 3) Input validation.
    const questions = await repo.getQuestions(round.id);
    if (!questionId || typeof questionId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A question id is required.');
    if (!questions.some((q) => q.id === questionId)) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Question not found in this round.');
    }
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) throw new AppError(ErrorCodes.INVALID_INPUT, 'An answer cannot be empty.');
    if (clean.length > MAX_ANSWER_LENGTH) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `An answer can be at most ${MAX_ANSWER_LENGTH} characters.`);
    }

    // 4) Save. The id is deterministic (round, question, player), so a re-submit overwrites (R-RE-4.7).
    const submittedAt = now();
    await repo.saveAnswer({
      id: answerId(round.id, questionId, player.id),
      roundId: round.id,
      questionId,
      playerId: player.id,
      text: clean,
      submittedAt,
    });
    await audit({
      action: AuditAction.ANSWER_SUBMITTED,
      ...actor,
      roundId: round.id,
      mode: round.mode,
      detail: { questionId, playerId: player.id, length: clean.length },
      createdAt: submittedAt,
    });

    // 5) Recompute "done" from stored answers and save players.
    const answers = await repo.getAnswers(round.id, questions, players);
    const answeredBy = new Set(answers.map((a) => `${a.playerId}|${a.questionId}`));
    const updatedPlayers = players.map((p) =>
      p.id === player.id ? { ...p, done: questions.every((q) => answeredBy.has(`${p.id}|${q.id}`)) } : p
    );
    await repo.savePlayers(round.id, updatedPlayers);
    const done = updatedPlayers.find((p) => p.id === player.id).done;

    // 6) Auto-close when everyone has answered everything (R-RE-4.9).
    const after = await closeIfComplete(round, questions, updatedPlayers, answers);

    // Own status only: never other players' data (R-RE-4.6).
    return { saved: true, done, status: after.status };
  }

  /**
   * A player submits (or overwrites) their private answer (R-RE-4.7, 4.8).
   * Resolvers and MCP tools call this one. It has no way to act as another player.
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.questionId
   * @param {string} args.text
   * @param {string} args.accountId   From req.context.accountId, never the payload.
   * @param {string} [args.playerRole] Needed only if the caller has several roles.
   * @returns {Promise<{ saved: true, done: boolean, status: string }>}
   */
  function submitAnswer({ roundId, questionId, text, accountId, playerRole } = {}) {
    return saveAnswerFor({ roundId, questionId, text, accountId, playerRole });
  }

  /**
   * DEV-SERVICE ONLY (task 7.4): writes a simulated player's answer through the
   * same validation, audit, done and auto-close path. Must NOT be wired to any
   * resolver or MCP tool. Audited as an APP action.
   */
  function submitSimulatedAnswer({ roundId, questionId, text, playerId: simulatedPlayerId } = {}) {
    if (!simulatedPlayerId) throw new AppError(ErrorCodes.INVALID_INPUT, 'A simulated player id is required.');
    return saveAnswerFor({ roundId, questionId, text, simulatedPlayerId });
  }

  /**
   * PM closes the answering phase early (R-RE-4.10, 4.11).
   *
   * Identity comes only from accountId. Closing twice is safe: a round that is
   * already CLOSED returns success without a second queue job.
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.accountId  From req.context.accountId, never the payload.
   * @returns {Promise<{ status: string }>}
   */
  async function closeRound({ roundId, accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to close a round.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Only the PM may close. A rejected attempt is audited (R-RE-4.11).
    if (round.pmAccountId !== accountId) {
      await audit({
        action: AuditAction.ROUND_CLOSE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'NOT_PM' },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can close the round.');
    }

    // Already closed: idempotent success, no second audit row or queue job.
    if (round.status === RoundStatus.CLOSED) return { status: RoundStatus.CLOSED };
    if (round.status !== RoundStatus.OPEN) {
      // Wrong-state attempts are audited too, like the NOT_PM rejection above.
      await audit({
        action: AuditAction.ROUND_CLOSE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'ROUND_NOT_OPEN' },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_STATE, 'Only an OPEN round can be closed.');
    }

    // Shared helper: assertTransition, save, audit and a single enqueue.
    const result = await transitionToClosed(round, {
      reason: 'PM_CLOSED',
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
    });
    return { status: result.round.status };
  }

  /**
   * PM re-queues the answer comparison of a CLOSED round that never finished
   * (task 8.2). transitionToClosed enqueues only once, so a dropped job (for
   * example, closed while an old consumer was deployed) would leave the round
   * stuck. Safe to repeat: the worker only acts on CLOSED rounds and skips
   * questions that already have a comparison.
   *
   * Unlike transitionToClosed, an enqueue failure is thrown here: the PM asked
   * for this action and needs to know it did not work. Round status is never
   * changed by a retry.
   *
   * @returns {Promise<{ status: string, requestedAt: string }>}
   */
  async function retryComparison({ roundId, accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to retry the comparison.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Every rejected attempt is audited (reason only), like closeRound.
    const reject = (reason) =>
      audit({
        action: AuditAction.COMPARISON_RETRY_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason },
        createdAt: now(),
      });

    if (round.pmAccountId !== accountId) {
      await reject('NOT_PM');
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can retry the comparison.');
    }
    if (round.status !== RoundStatus.CLOSED) {
      await reject('ROUND_NOT_CLOSED');
      throw new AppError(ErrorCodes.INVALID_STATE, 'Only a closed round can retry the comparison.');
    }
    // Light rate limit so repeated clicks do not flood the queue.
    const requestedAt = now();
    const lastRetry = round.comparisonRetryAt ? new Date(round.comparisonRetryAt).getTime() : NaN;
    if (Number.isFinite(lastRetry) && new Date(requestedAt).getTime() - lastRetry < COMPARISON_RETRY_COOLDOWN_MS) {
      await reject('TOO_SOON');
      throw new AppError(ErrorCodes.INVALID_STATE, 'The comparison was restarted a moment ago. Please wait a little.');
    }

    // Save the retry time BEFORE enqueueing: once the job is queued the worker
    // may move the round to REVEALED, and a later save of this stale copy
    // would undo that. Status is left untouched.
    await repo.saveRound({ ...round, comparisonRetryAt: requestedAt });

    // Payload is only the round id, same as transitionToClosed.
    try {
      await enqueue(ANSWER_COMPARISON_QUEUE, { roundId: round.id });
    } catch (error) {
      // Message only: it holds no story text or account data.
      console.error(`Could not enqueue ${ANSWER_COMPARISON_QUEUE} for round ${round.id}: ${error.message}`);
      // Nothing was queued, so undo the rate-limit stamp and let the PM try again now.
      await repo.saveRound({ ...round, comparisonRetryAt: round.comparisonRetryAt || null });
      throw new AppError(ErrorCodes.INTERNAL, 'Could not restart the comparison. Please try again.');
    }

    await audit({
      action: AuditAction.COMPARISON_RETRY_REQUESTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { status: round.status },
      createdAt: requestedAt,
    });
    return { status: RoundStatus.CLOSED, requestedAt };
  }

  /**
   * Lists the caller's own LIVE rounds in one project, for the full-page
   * view's fallback list (R-CE-2.7, R-CE-2.9).
   *
   * Privacy: a round is listed only when the caller is its PM or a
   * NON-simulated invited player (same rule as getRoundState). Each item has
   * summary fields only: no answers, comparisons, questions, players or
   * round ids. The project key is a lookup hint and grants nothing.
   * Finished (DONE) rounds are left out because getRoundState treats a DONE
   * round as "not active", so opening one from the list would not work.
   *
   * @param {object} args
   * @param {string} args.projectKey  e.g. "SYM" (context project, or payload fallback).
   * @param {string} args.accountId   From req.context.accountId, never the payload.
   * @returns {Promise<{ rounds: Array<{ issueKey: string, status: string, mode: string, updatedAt: string|null }> }>}
   */
  async function listMyRounds({ projectKey, accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view rounds.');
    if (typeof projectKey !== 'string' || !PROJECT_KEY_PATTERN.test(projectKey)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid project key is required.');
    }

    // Only LIVE rounds: Judge Mode sandbox rounds never belong to a project.
    const entries = await repo.listActiveRounds('LIVE', projectKey);
    const prefix = `${projectKey}-`;
    const visible = [];

    for (const entry of entries) {
      // Defensive: the repository already filters by prefix, but never trust it blindly.
      if (!entry || typeof entry.issueKey !== 'string' || !entry.issueKey.startsWith(prefix)) continue;
      const round = await repo.getRound(entry.roundId); // strictly consistent read
      if (!round || round.mode !== 'LIVE' || round.status === RoundStatus.DONE) continue;

      const players = await repo.getPlayers(round.id);
      const isMember =
        round.pmAccountId === accountId || players.some((p) => !p.simulated && p.accountId === accountId);
      if (!isMember) continue;

      visible.push({
        issueKey: round.issueKey,
        status: round.status,
        mode: round.mode,
        updatedAt: round.updatedAt || null,
      });
    }

    visible.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return { rounds: visible };
  }

  /**
   * Lists the caller's own LIVE rounds across ALL projects, for the global
   * page's Home screen (R-GP-18.1 to 18.3). listMyRounds is left unchanged.
   *
   * Privacy: same membership rule as listMyRounds (PM, or a NON-simulated
   * invited player). JUDGE and DONE rounds are skipped. Each item is built
   * field by field: no round id, answers, comparisons, questions, or other
   * players. `viewerRoles` holds only the caller's own roles.
   *
   * Cost: at most 200 index entries are scanned (repository cap), read in
   * parallel batches so the resolver stays fast.
   *
   * @param {object} args
   * @param {string} args.accountId  From req.context.accountId, never the payload.
   * @returns {Promise<{ rounds: object[], truncated: boolean }>}
   */
  async function listAllMyRounds({ accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view rounds.');

    const listing = (await repo.listAllActiveRounds('LIVE')) || {};
    const entries = Array.isArray(listing.entries) ? listing.entries : [];
    const BATCH_SIZE = 25;

    // Reads one index entry; returns a summary item or null. Never throws for a stale entry.
    async function toItem(entry) {
      if (!entry || typeof entry.issueKey !== 'string' || !entry.roundId) return null;
      const round = await repo.getRound(entry.roundId); // strictly consistent read
      if (!round || round.mode !== 'LIVE' || round.status === RoundStatus.DONE) return null;

      const players = (await repo.getPlayers(round.id)) || [];
      const own = players.filter((p) => !p.simulated && p.accountId === accountId);
      const isPm = round.pmAccountId === accountId;
      if (!isPm && own.length === 0) return null;

      const cut = round.issueKey.lastIndexOf('-');
      return {
        issueKey: round.issueKey,
        projectKey: cut > 0 ? round.issueKey.slice(0, cut) : '',
        status: round.status,
        mode: round.mode,
        updatedAt: round.updatedAt || null,
        timerEndsAt: round.timerEndsAt || null,
        isPm,
        viewerRoles: [...new Set(own.map((p) => p.role).filter(Boolean))],
        needsMyAnswer: round.status === RoundStatus.OPEN && own.some((p) => p.done !== true),
      };
    }

    const visible = [];
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = await Promise.all(entries.slice(i, i + BATCH_SIZE).map(toItem));
      for (const item of batch) if (item) visible.push(item);
    }

    visible.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return { rounds: visible, truncated: listing.truncated === true };
  }

  /**
   * Minimal story round summary for the Start page (global-page-improvements D5).
   * Reads the story's LIVE active round, then its players only when a round exists.
   * The caller must already have passed the asUser() view check in the resolver.
   * Returns only { phase, status, isMember }: no ids, players or answers.
   */
  async function getStoryRoundSummary({ issueKey, accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view a round.');
    if (!issueKey || typeof issueKey !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'An issue key is required.');
    const activeId = await repo.getActiveRoundId('LIVE', issueKey);
    const round = activeId ? await repo.getRound(activeId) : null;
    const players = round && round.mode === 'LIVE' ? (await repo.getPlayers(round.id)) || [] : [];
    return summarizeStoryRound(round, accountId, players);
  }

  /**
   * PM resolution for a round flagged STALE after the Jira story changed
   * (Task 3.3): either 'CONTINUE' anyway or 'RESTART' as a fresh round.
   */
  async function confirmStaleRound({ roundId, decision = 'CONTINUE', accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');
    if (decision !== 'CONTINUE' && decision !== 'RESTART') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Decision must be CONTINUE or RESTART.');
    }

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');
    if (round.pmAccountId !== accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM who started the round can confirm or restart it.');
    }
    if (round.mode !== 'LIVE' || round.status === RoundStatus.DONE) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'Only an active live round can be confirmed or restarted.');
    }

    const confirmedAt = now();
    if (decision === 'RESTART') {
      const archived = {
        ...round,
        status: RoundStatus.DONE,
        closedAt: round.closedAt || confirmedAt,
        abandonedReason: 'STORY_CHANGED',
        stale: {
          ...(round.stale || {}),
          state: 'RESTARTED',
          confirmedAt,
          confirmedBy: accountId,
        },
        updatedAt: confirmedAt,
      };
      await repo.saveRound(archived);
      await audit({
        action: AuditAction.ROUND_STALE_CONFIRMED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { decision: 'RESTART', previousStatus: round.status },
        createdAt: confirmedAt,
      });
      const restarted = await startRound({ issueKey: round.issueKey, mode: 'LIVE', accountId });
      return { decision: 'RESTART', previousRoundId: round.id, ...restarted };
    }

    const confirmedHash = (round.stale && round.stale.detectedHash) || round.storyHash || null;
    const updated = {
      ...round,
      stale: {
        ...(round.stale || {}),
        state: 'CONFIRMED',
        confirmedAt,
        confirmedBy: accountId,
        confirmedHash,
      },
      updatedAt: confirmedAt,
    };
    await repo.saveRound(updated);
    await audit({
      action: AuditAction.ROUND_STALE_CONFIRMED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: round.id,
      mode: round.mode,
      detail: { decision: 'CONTINUE', status: round.status },
      createdAt: confirmedAt,
    });
    return { decision: 'CONTINUE', roundId: round.id, stale: false, staleStatus: 'CONFIRMED' };
  }

  /**
   * Lets an invited player accept or decline a round invitation.
   * Declining removes the caller's non-simulated player entries from the round.
   */
  async function respondToInvite({ roundId, accountId, decision } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to respond to an invite.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');
    const normalized = typeof decision === 'string' ? decision.trim().toUpperCase() : '';
    if (normalized !== 'ACCEPT' && normalized !== 'DECLINE') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Decision must be ACCEPT or DECLINE.');
    }

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');
    const players = (await repo.getPlayers(round.id)) || [];
    const mine = players.filter((p) => p && !p.simulated && p.accountId === accountId);
    if (mine.length === 0) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You are not invited to this round.');
    }

    if (normalized === 'DECLINE') {
      if (round.pmAccountId === accountId) {
        throw new AppError(ErrorCodes.FORBIDDEN, 'The round host cannot decline their own round.');
      }
      const remaining = players.filter((p) => !(p && !p.simulated && p.accountId === accountId));
      await repo.savePlayers(round.id, remaining);
      return { roundId: round.id, issueKey: round.issueKey, decision: 'DECLINE', removed: true };
    }

    const updated = players.map((p) =>
      p && !p.simulated && p.accountId === accountId ? { ...p, inviteAccepted: true } : p
    );
    await repo.savePlayers(round.id, updated);
    return { roundId: round.id, issueKey: round.issueKey, decision: 'ACCEPT', accepted: true };
  }

  return {
    startRound,
    invitePlayers,
    respondToInvite,
    getRoundState,
    listMyRounds,
    listAllMyRounds,
    submitAnswer,
    submitSimulatedAnswer,
    closeRound,
    retryComparison,
    confirmStaleRound,
    getStoryRoundSummary,
  };
}

/**
 * Pure core of the story round summary (Requirements 13.13, 14.1).
 * A missing round or a JUDGE sandbox round counts as NONE, so a sandbox round
 * never changes what the Start page shows for a real story.
 * `isMember` is true for the PM or a non-simulated player.
 * Builds the result field by field so no stored extras can leak.
 */
export function summarizeStoryRound(round, accountId, players) {
  if (!round || round.mode !== 'LIVE') return { phase: 'NONE', status: null, isMember: false };
  const list = Array.isArray(players) ? players : [];
  const isMember =
    Boolean(accountId) &&
    (round.pmAccountId === accountId || list.some((p) => p && !p.simulated && p.accountId === accountId));
  return {
    phase: round.status === RoundStatus.DONE ? 'DONE' : 'ACTIVE',
    status: typeof round.status === 'string' ? round.status : null,
    isMember,
  };
}

/** Default wiring with the real modules, used by resolvers. */
export const roundService = createRoundService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  getContext,
  getStory: (issueKey) => fetchStory(issueKey),
  computeRisk,
  enqueue: defaultEnqueue,
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
  newId: () => randomUUID(),
  canHostRound: (accountId) => settingsService.canUserHostRound(accountId),
});
