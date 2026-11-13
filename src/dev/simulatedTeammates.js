/**
 * Simulated-teammates helper: adds fake DEV / QA / AI players to a LIVE round
 * so one developer can test the whole blind-round pipeline alone
 * (R-RE-7.3, R-RE-7.4, R-RE-7.10, R-RE-7.11).
 *
 * DEV GATE NOTE: this service does NOT check the dev gate itself. The dev
 * resolvers (task 7.4) must call `assertDevToolsEnabled(req.context)` from
 * ./devGate BEFORE calling anything here. MCP tools and Rovo actions must
 * never import this folder (R-RE-7.12).
 *
 * Simulated players are normal `player` rows (account id `sim:<ROLE>`,
 * `simulated: true`), so blindness, the A to E anonymization and the
 * comparison worker run unchanged. Real accounts can never match them
 * because every real-player lookup filters on `!p.simulated`.
 */
import { getRepository } from '../storage/repository';
import { playerId } from '../storage/keys';
import { RoundStatus } from '../storage/stateMachine';
import { MAX_PLAYERS, roundService } from '../services/roundService';
import { personaAnswer } from './personaTemplates';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { AppError, ErrorCodes } from '../lib/errors';

/** Roles a simulated teammate may have. PM is never simulated. */
export const SIMULATED_ROLES = ['DEV', 'QA', 'AI'];

/** Roles added when the caller does not pick any (R-RE-7.3). */
const DEFAULT_ROLES = ['DEV', 'QA'];

/**
 * Pure builder for one simulated player row.
 * @param {string} roundId
 * @param {'DEV'|'QA'|'AI'} role
 */
export function buildSimulatedPlayer(roundId, role) {
  if (!SIMULATED_ROLES.includes(role)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'Simulated role must be DEV, QA or AI.');
  }
  const accountId = `sim:${role}`;
  return {
    id: playerId(roundId, accountId, role),
    accountId,
    role,
    displayLabel: `Sim ${role}`,
    done: false,
    simulated: true,
  };
}

/**
 * @param {object} deps
 * @param {object} deps.repo   Repository (storage/repository.js).
 * @param {Function} deps.submitSimulatedAnswer roundService.submitSimulatedAnswer.
 * @param {Function} deps.audit (auditEntry) -> Promise.
 * @param {Function} deps.now   () -> ISO time string.
 */
export function createSimulatedTeammates({ repo, audit, now, submitSimulatedAnswer }) {
  /**
   * PM adds simulated teammates to a LIVE round in DRAFT or OPEN status.
   * Idempotent: a role that already has a simulated player is skipped.
   *
   * @param {object} args
   * @param {string} args.roundId
   * @param {string} args.accountId  From req.context.accountId, never the payload.
   * @param {string[]} [args.roles]  Subset of DEV / QA / AI. Defaults to DEV and QA.
   * @returns {Promise<{ roundId: string, added: number, total: number, roles: string[] }>}
   *          Counts and roles only. Never answers.
   */
  async function addSimulatedPlayers({ roundId, accountId, roles } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');

    // Validate roles first: a bad request should fail before any storage read.
    const requested = roles === undefined || roles === null ? DEFAULT_ROLES : roles;
    if (!Array.isArray(requested) || requested.length === 0 || !requested.every((r) => SIMULATED_ROLES.includes(r))) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Roles must be a non-empty subset of DEV, QA and AI.');
    }
    const uniqueRoles = [...new Set(requested)];

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Only the PM may use the helper (design: "checks that the caller is the round's PM").
    if (round.pmAccountId !== accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM can add simulated teammates.');
    }
    // Judge Mode has its own scripted teammates (R-RE-7.11).
    if (round.mode !== 'LIVE') {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Simulated teammates are only available on LIVE rounds.');
    }
    if (round.status !== RoundStatus.DRAFT && round.status !== RoundStatus.OPEN) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'Simulated teammates can only be added while the round is DRAFT or OPEN.');
    }

    const existing = await repo.getPlayers(round.id);
    const haveSimulated = new Set(existing.filter((p) => p.simulated).map((p) => p.role));
    const toAdd = uniqueRoles.filter((role) => !haveSimulated.has(role)).map((role) => buildSimulatedPlayer(round.id, role));

    // Simulated players use the same 5-seat cap as real ones (R-RE-7.4).
    if (existing.length + toAdd.length > MAX_PLAYERS) {
      // Whole request rejected, nothing saved; audited like the invite cap.
      await audit({
        action: AuditAction.PLAYER_INVITE_REJECTED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId: round.id,
        mode: round.mode,
        detail: { reason: 'PLAYER_CAP', requestedBy: accountId, simulated: true, max: MAX_PLAYERS },
        createdAt: now(),
      });
      throw new AppError(ErrorCodes.INVALID_INPUT, `A round can have at most ${MAX_PLAYERS} players.`);
    }

    if (toAdd.length > 0) {
      await repo.savePlayers(round.id, [...existing, ...toAdd]);
      // Actor is the app acting on the PM's request (R-RE-7.10).
      await audit({
        action: AuditAction.SIMULATED_PLAYERS_ADDED,
        actorType: ActorType.APP,
        actorAccountId: null,
        roundId: round.id,
        mode: round.mode,
        detail: { requestedBy: accountId, simulated: true, roles: toAdd.map((p) => p.role) },
        createdAt: now(),
      });
    }

    return {
      roundId: round.id,
      added: toAdd.length,
      total: existing.length + toAdd.length,
      roles: toAdd.map((p) => p.role),
    };
  }

  /**
   * Shared guard for the two answer helpers: PM only, LIVE only, OPEN only.
   * Returns the round, or throws an AppError.
   */
  async function loadRoundForAnswering(roundId, accountId, what) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');
    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');
    if (round.pmAccountId !== accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, `Only the PM can ${what}.`);
    }
    // Judge Mode has its own scripted teammates (R-RE-7.11).
    if (round.mode !== 'LIVE') {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Simulated teammates are only available on LIVE rounds.');
    }
    if (round.status !== RoundStatus.OPEN) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'Simulated answers can only be written while the round is OPEN.');
    }
    return round;
  }

  /** How many players (real or simulated) are not done yet. Counts only (R-RE-7.9). */
  async function countRemaining(roundId) {
    const players = await repo.getPlayers(roundId);
    return players.filter((p) => !p.done).length;
  }

  /** One audit row per helper call (R-RE-7.10). Never contains answer text. */
  function auditWritten(round, accountId, written) {
    return audit({
      action: AuditAction.SIMULATED_ANSWERS_WRITTEN,
      actorType: ActorType.APP,
      actorAccountId: null,
      roundId: round.id,
      mode: round.mode,
      detail: { requestedBy: accountId, simulated: true, written, roundId: round.id },
      createdAt: now(),
    });
  }

  /**
   * Fills every missing answer of every simulated player with a persona answer.
   * Answers go through submitSimulatedAnswer, so validation, audit, "done" and
   * auto-close behave exactly like real play (R-RE-7.8). Re-running writes 0.
   *
   * @returns {Promise<{ written: number, remainingPlayers: number }>} Counts only.
   */
  async function simulateAnswers({ roundId, accountId } = {}) {
    const round = await loadRoundForAnswering(roundId, accountId, 'simulate answers');
    const players = await repo.getPlayers(round.id);
    const simulated = players.filter((p) => p.simulated);
    const questions = await repo.getQuestions(round.id);
    const existing = await repo.getAnswers(round.id, questions, players);
    const answered = new Set(existing.map((a) => `${a.playerId}|${a.questionId}`));

    let written = 0;
    let closed = false;
    // Sequential on purpose: each write recomputes "done" from stored answers.
    for (const player of simulated) {
      for (const question of questions) {
        if (closed) break;
        if (answered.has(`${player.id}|${question.id}`)) continue;
        const result = await submitSimulatedAnswer({
          roundId: round.id,
          questionId: question.id,
          text: personaAnswer({ role: player.role, question }),
          playerId: player.id,
        });
        written += 1;
        // The last answer auto-closes the round; nothing more can be written.
        if (result && result.status !== RoundStatus.OPEN) closed = true;
      }
      if (closed) break;
    }

    await auditWritten(round, accountId, written);
    return { written, remainingPlayers: await countRemaining(round.id) };
  }

  /**
   * Writes one custom answer as the simulated player of a ROLE. The target is
   * resolved here, never from a payload player or account id.
   *
   * @returns {Promise<{ written: 1, remainingPlayers: number }>} Counts only.
   */
  async function answerAs({ roundId, accountId, role, text, questionId } = {}) {
    const round = await loadRoundForAnswering(roundId, accountId, 'answer as a simulated teammate');
    if (!SIMULATED_ROLES.includes(role)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Role must be DEV, QA or AI.');
    }
    const players = await repo.getPlayers(round.id);
    const target = players.find((p) => p.simulated && p.role === role);
    if (!target) throw new AppError(ErrorCodes.NOT_FOUND, `No simulated ${role} player in this round.`);

    // Question and text validation happen inside submitSimulatedAnswer.
    await submitSimulatedAnswer({ roundId: round.id, questionId, text, playerId: target.id });

    await auditWritten(round, accountId, 1);
    return { written: 1, remainingPlayers: await countRemaining(round.id) };
  }

  /** Active LIVE round id for an issue (server-side lookup for the dev resolvers). */
  async function resolveActiveLiveRoundId(issueKey) {
    if (!issueKey || typeof issueKey !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'An issue key is required.');
    const id = await repo.getActiveRoundId('LIVE', issueKey);
    if (!id) throw new AppError(ErrorCodes.NOT_FOUND, 'No active round for this issue.');
    return id;
  }

  return { addSimulatedPlayers, simulateAnswers, answerAs, resolveActiveLiveRoundId };
}

/** Default wiring with the real modules, used by the dev resolvers (task 7.4). */
export const simulatedTeammates = createSimulatedTeammates({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  submitSimulatedAnswer: (args) => roundService.submitSimulatedAnswer(args),
  audit: writeAudit,
  now: () => new Date().toISOString(),
});
