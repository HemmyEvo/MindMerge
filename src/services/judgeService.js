/**
 * Judge Mode service: a self-contained sandbox round (see .kiro/specs/judge-mode).
 *
 * A Judge round is a normal round record with mode 'JUDGE', so the real reveal
 * and resolution code runs on it unchanged. Everything it needs comes from
 * bundled fixtures (src/judge/), so starting one never calls Jira, Confluence
 * or an AI model.
 *
 * Rules this file follows:
 *  - It never imports `@forge/api` or `src/dev/`, and it never CALLS the AI.
 *    It imports the comparison worker (which pulls in src/ai/) only to run it
 *    when every question already has a stored comparison, so the worker skips
 *    the model. Questions without one are left to the async queue job.
 *  - It writes only through the repository (internal app storage).
 *  - It does not use roundService.startRound, because that queues the AI
 *    question writer.
 *
 * Why a factory (`createJudgeService`): collaborators are injected so tests can
 * pass an in-memory repository. `judgeService` at the bottom is the default wiring.
 */
import { getRepository } from '../storage/repository';
import { playerId, answerId } from '../storage/keys';
import { RoundStatus } from '../storage/stateMachine';
import { writeAudit, ActorType, AuditAction } from './audit';
import { computeRisk } from './riskService';
import { AppError, ErrorCodes } from '../lib/errors';
import { JUDGE_ISSUE_KEY } from '../judge/sampleStory';
import { getJudgeSampleContext } from '../judge/sampleContext';
import { roundService as defaultRoundService } from './roundService';
import { comparisonFor } from '../judge/fixtures';
import { processComparison as defaultProcessComparison } from '../workers/answerComparisonConsumer';
import { SCRIPTED_QUESTIONS, buildJudgeQuestions } from '../judge/scriptedQuestions';
import { SIMULATED_PLAYERS, SIMULATED_ANSWERS, buildSimulatedPlayers } from '../judge/simulatedAnswers';

/** How long a CLOSED Judge round waits for the AI before UNCLEAR fallbacks are used. */
export const JUDGE_COMPARISON_TIMEOUT_MS = 15000;

/** The sandbox round id is deterministic: one round per viewer. */
export function judgeRoundIdFor(accountId) {
  return `judge:${accountId}`;
}

/**
 * @param {object} deps
 * @param {object} deps.repo   Repository (see storage/repository.js).
 * @param {Function} deps.audit  (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now    () -> ISO time string.
 * @param {Function} [deps.getContext] () -> sample context. Defaults to the bundled sample.
 * @param {Function} [deps.computeRisk] (context) -> risk. Defaults to riskService.computeRisk.
 * @param {object} [deps.roundService] Needs `submitAnswer`. Defaults to the real round service.
 */
export function createJudgeService({
  repo,
  audit,
  now,
  getContext: loadContext = getJudgeSampleContext,
  computeRisk: scoreRisk = computeRisk,
  // Only submitAnswer is used. Tests can pass a fake or a real service on an in-memory repo.
  roundService: rs = defaultRoundService,
  // (payload) -> runs the comparison worker. Tests inject one built on the in-memory repo.
  processComparison: runComparison = defaultProcessComparison,
}) {
  /**
   * Starts the viewer's sandbox round, or returns the one they already have.
   *
   * The writes are ordered so a half-finished start is never visible: the
   * per-viewer index is written after the round and its child records. Every
   * write is an idempotent upsert, so a retry after a failure is safe.
   *
   * @param {object} args
   * @param {string} args.accountId  From req.context.accountId, never the payload.
   * @returns {Promise<{ roundId: string, status: string, reused: boolean }>}
   */
  async function startJudgeRound({ accountId } = {}) {
    if (!accountId || typeof accountId !== 'string') {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to start Judge Mode.');
    }

    // Reuse: only when the index points at a round that still exists.
    const storedId = await repo.getJudgeRoundId(accountId);
    if (storedId) {
      const existing = await repo.getRound(storedId);
      if (existing) return { roundId: existing.id, status: existing.status, reused: true };
    }

    const roundId = judgeRoundIdFor(accountId);
    const createdAt = now();
    const context = loadContext();

    // 1) Round. The repository flags it sandbox because mode is JUDGE.
    //    No timer in the sandbox, and generation is READY (no AI question job).
    await repo.saveRound({
      id: roundId,
      issueKey: JUDGE_ISSUE_KEY,
      mode: 'JUDGE',
      status: RoundStatus.OPEN,
      pmAccountId: accountId,
      context,
      risk: scoreRisk(context),
      timerEndsAt: null,
      generation: { state: 'READY' },
      createdAt,
      updatedAt: createdAt,
    });

    // 2) Players: the viewer first, then the three simulated teammates.
    const viewer = {
      id: playerId(roundId, accountId, 'PM'),
      accountId,
      role: 'PM',
      displayLabel: 'You',
      done: false,
      simulated: false,
    };
    await repo.savePlayers(roundId, [viewer, ...buildSimulatedPlayers(roundId)]);

    // 3) Scripted questions.
    const questions = await repo.saveQuestions(roundId, buildJudgeQuestions(roundId));

    // 4) Simulated answers, same record shape the real answer flow writes.
    for (const question of questions) {
      for (const sim of SIMULATED_PLAYERS) {
        const pid = playerId(roundId, sim.accountId, sim.role);
        await repo.saveAnswer({
          id: answerId(roundId, question.id, pid),
          roundId,
          questionId: question.id,
          playerId: pid,
          text: SIMULATED_ANSWERS[question.id][sim.role],
          submittedAt: createdAt,
        });
      }
    }

    // 5) Publish the round in the per-viewer index (the generic active-round
    //    index is deliberately not used for Judge rounds).
    await repo.setJudgeRoundId(accountId, roundId);

    // 6) Audit. mode JUDGE makes the writer tag the row as sandbox.
    await audit({
      action: AuditAction.JUDGE_ROUND_STARTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId,
      mode: 'JUDGE',
      detail: { issueKey: JUDGE_ISSUE_KEY },
      idempotencyKey: 'started',
      createdAt,
    });

    return { roundId, status: RoundStatus.OPEN, reused: false };
  }

  /**
   * Saves the viewer's answers to all scripted questions.
   *
   * Each answer goes through roundService.submitAnswer, so the normal
   * validation, audit rows and auto-close (when the last answer arrives) run
   * unchanged. The simulated players answered when the round started, so
   * nothing is revealed before this call.
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.accountId  From req.context.accountId, never the payload.
   * @param {Array<{ questionId: string, pickKey?: string, text?: string }>} args.answers
   * @returns {Promise<{ saved: true, status: string }>} Never includes other players' answers.
   */
  async function submitJudgeAnswers({ roundId, accountId, answers } = {}) {
    if (!accountId || typeof accountId !== 'string') {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to answer.');
    }
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');
    // Only the viewer who owns this sandbox round may answer in it.
    if (round.mode !== 'JUDGE' || round.pmAccountId !== accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'This is not your Judge Mode round.');
    }

    // Validate everything first so a bad payload saves nothing.
    if (!Array.isArray(answers)) throw new AppError(ErrorCodes.INVALID_INPUT, 'Answers must be a list.');
    const questions = await repo.getQuestions(round.id);
    const byQuestion = new Map();
    for (const entry of answers) {
      if (!entry || typeof entry.questionId !== 'string') {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Each answer needs a question id.');
      }
      if (byQuestion.has(entry.questionId)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Each question can be answered only once.');
      }
      byQuestion.set(entry.questionId, entry);
    }
    if (byQuestion.size !== questions.length || !questions.every((q) => byQuestion.has(q.id))) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Answer every question.');
    }

    const resolved = questions.map((q) => {
      const entry = byQuestion.get(q.id);
      const hasPick = entry.pickKey !== undefined && entry.pickKey !== null && entry.pickKey !== '';
      const hasText = typeof entry.text === 'string' && entry.text.trim() !== '';
      if (hasPick === hasText) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Give either a pick or a written answer for each question.');
      }
      if (hasPick) {
        const scripted = SCRIPTED_QUESTIONS.find((s) => s.id === q.id);
        const pick = scripted && scripted.picks.find((p) => p.pickKey === entry.pickKey);
        if (!pick) throw new AppError(ErrorCodes.INVALID_INPUT, 'Unknown pick.');
        return { questionId: q.id, text: pick.answerText, pickKey: pick.pickKey };
      }
      return { questionId: q.id, text: entry.text, pickKey: null };
    });

    // Quick-pick path: when every answer is a quick pick, store the fixture
    // comparisons BEFORE the answers. Comparisons are only read after reveal,
    // so blindness still holds.
    // Free-text questions get no fixture: the worker compares them with the AI.
    const quickPickItems = resolved.filter((item) => item.pickKey);
    if (quickPickItems.length > 0) {
      const ordered = await orderedPlayers(round.id);
      for (const item of quickPickItems) {
        await repo.saveComparison(comparisonFor(item.questionId, item.pickKey, ordered, round.id));
      }
    }

    let status = round.status;
    for (const item of resolved) {
      const result = await rs.submitAnswer({ roundId: round.id, questionId: item.questionId, text: item.text, accountId });
      status = result.status;
    }

    // Run the worker inline only when every question already has a comparison:
    // then it makes no AI call and just reveals. Otherwise (some free text) the
    // queue job enqueued by the auto-close does the AI comparison asynchronously,
    // and settleJudgeRound covers the case where it is too slow.
    const closed = await repo.getRound(round.id);
    if (closed && closed.status === RoundStatus.CLOSED) {
      const stored = await repo.listComparisons(round.id);
      if (stored.length === questions.length) await runComparison({ roundId: round.id });
    }

    const after = await repo.getRound(round.id);
    return { saved: true, status: after ? after.status : status };
  }

  /** Viewer first, then the simulated players. Sorted explicitly, not by storage order. */
  async function orderedPlayers(roundId) {
    const players = await repo.getPlayers(roundId);
    return [...players.filter((p) => !p.simulated), ...players.filter((p) => p.simulated)];
  }

  /**
   * Gives up waiting for the AI after JUDGE_COMPARISON_TIMEOUT_MS: a CLOSED
   * round gets UNCLEAR fallback comparisons for the questions that have none,
   * then the worker reveals. Every question has a comparison by then, so the
   * worker makes no AI call. Safe to call repeatedly (idempotent).
   *
   * @param {{ roundId: string }} args
   * @returns {Promise<{ settled: boolean }>}
   */
  async function settleJudgeRound({ roundId } = {}) {
    const round = roundId ? await repo.getRound(roundId) : null;
    if (!round || round.mode !== 'JUDGE' || round.status !== RoundStatus.CLOSED) return { settled: false };

    const closedAtMs = Date.parse(round.closedAt);
    if (!Number.isFinite(closedAtMs) || Date.parse(now()) - closedAtMs <= JUDGE_COMPARISON_TIMEOUT_MS) {
      return { settled: false };
    }

    const questions = await repo.getQuestions(round.id);
    const have = new Set((await repo.listComparisons(round.id)).map((c) => c.questionId));
    const ordered = await orderedPlayers(round.id);
    const labels = ordered.map((_p, i) => String.fromCharCode(65 + i));
    const labelMap = {};
    labels.forEach((label, i) => {
      labelMap[label] = ordered[i].id;
    });

    for (const q of questions) {
      if (have.has(q.id)) continue;
      await repo.saveComparison({
        roundId: round.id,
        questionId: q.id,
        aiVerdict: 'UNCLEAR',
        verdict: 'UNCLEAR',
        reason: 'Automatic comparison timed out',
        groups: [{ outcome: 'Not compared', labels }],
        labelMap,
        templateVersion: 'judge-fixture',
        fallback: true,
      });
    }
    await runComparison({ roundId: round.id });
    return { settled: true };
  }

  /**
   * The viewer's sandbox round state, after giving a slow comparison a chance
   * to time out. Same shape as roundService.getRoundState.
   */
  async function getJudgeRoundState({ accountId } = {}) {
    const none = { round: null, canStart: true, mode: 'JUDGE' };
    if (!accountId || typeof accountId !== 'string') return none;
    const roundId = await repo.getJudgeRoundId(accountId);
    if (!roundId || !(await repo.getRound(roundId))) return none;
    await settleJudgeRound({ roundId });
    const state = await rs.getRoundState({ roundId, mode: 'JUDGE', accountId });
    // Quick-pick buttons for the answer form: labels only, never answer text or fixture verdicts.
    const judgePicks = {};
    for (const q of SCRIPTED_QUESTIONS) {
      judgePicks[q.id] = q.picks.map((p) => ({ pickKey: p.pickKey, label: p.label }));
    }
    return { ...state, judgePicks };
  }

  /**
   * Throws the viewer's sandbox round away and starts a fresh one.
   * deleteJudgeRound refuses non-JUDGE rounds, so LIVE data is never touched.
   *
   * @param {{ accountId: string }} args  From req.context.accountId.
   * @returns {Promise<{ roundId: string, status: string, reused: boolean }>}
   */
  async function resetJudgeRound({ accountId } = {}) {
    if (!accountId || typeof accountId !== 'string') {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to reset Judge Mode.');
    }

    const storedId = await repo.getJudgeRoundId(accountId);
    if (storedId && (await repo.getRound(storedId))) {
      await repo.deleteJudgeRound(storedId);
    }
    await repo.deleteJudgeRoundId(accountId);

    const result = await startJudgeRound({ accountId });

    // Unique key per reset so repeated resets each leave an audit row.
    const createdAt = now();
    await audit({
      action: AuditAction.JUDGE_ROUND_RESET,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: result.roundId,
      mode: 'JUDGE',
      detail: { issueKey: JUDGE_ISSUE_KEY },
      idempotencyKey: `reset:${createdAt}`,
      createdAt,
    });
    return result;
  }

  return { startJudgeRound, submitJudgeAnswers, settleJudgeRound, getJudgeRoundState, resetJudgeRound };
}

/** Default wiring with the real modules, used by resolvers. */
export const judgeService = createJudgeService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
});
