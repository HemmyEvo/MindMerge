/**
 * `get_open_questions` tool logic (mcp-tools spec, task 4.1).
 * Covers R-MCP-3.1 to R-MCP-3.4 and R-MCP-2.4.
 *
 * Why this lives in src/mcp/ and not in symmetry-mcp-tools.js: the handler file
 * must stay a thin list of exports (static tests forbid it from touching
 * storage or services). This file holds the logic and is wrapped by
 * `withToolGuard`, which has already checked identity, input and issue access.
 *
 * Privacy (R-MCP-2.6):
 *  - The round state comes from `roundService.getRoundState`, the same call the
 *    issue panel uses. It enforces "invited players and the PM only" and runs
 *    answers through `redactRoundForViewer`.
 *  - On top of that we return ONLY the answers of the caller's own `AI` player
 *    row, and only while the round is OPEN. Nothing else is copied across, so
 *    no other player's text can leave this file.
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { getRepository } from '../storage/repository';
import { roundService as defaultRoundService } from '../services/roundService';
import { RoundStatus } from '../storage/stateMachine';
import { AppError, ErrorCodes } from '../lib/errors';
import { withMcpGuard } from './withMcpGuard';
import { issueKeySchema } from './schemas';

/** Status reported when the issue has no active LIVE round. */
export const NO_ROUND_STATUS = 'NONE';

function noRound(issueKey) {
  return { issueKey, roundId: null, status: NO_ROUND_STATUS, timerEndsAt: null, questions: [], myAnswers: [] };
}

/**
 * Builds the tool function. Collaborators are injected so tests need no Forge
 * runtime. Defaults are the real repository and round service.
 *
 * @param {object} [deps]
 * @param {Function} [deps.getRepo]       () -> repository with findActiveLiveRound
 * @param {object}   [deps.roundService]  object with getRoundState
 * @returns {Function} `async ({ accountId, input, auditInfo }) => result`
 */
export function createGetOpenQuestionsTool({ getRepo = getRepository, roundService = defaultRoundService } = {}) {
  return async function getOpenQuestions({ accountId, input, auditInfo }) {
    const { issueKey } = input;

    // findActiveLiveRound only returns LIVE rounds that are not DONE, so Judge
    // sandbox rounds are invisible here (R-MCP-2.7).
    const round = await getRepo().findActiveLiveRound(issueKey);
    if (!round) return noRound(issueKey);

    // Link the audit entry to the round (R-MCP-2.5).
    auditInfo.roundId = round.id;
    auditInfo.mode = 'LIVE';

    // Same invitation check as the panel (R-MCP-2.4). It throws FORBIDDEN for
    // anyone who is neither the PM nor an invited player.
    const state = await roundService.getRoundState({ roundId: round.id, accountId });
    if (!state || !state.round) return noRound(issueKey);

    // The caller must hold an `AI` role in this round (R-MCP-3.3). `isYou`
    // marks the caller's own player rows; a person with a human role and an
    // AI role has two rows, and only the AI row counts here.
    const players = Array.isArray(state.players) ? state.players : [];
    const aiPlayer = players.find((p) => p.isYou === true && p.role === 'AI');
    if (!aiPlayer) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You are not invited to this round as an AI player.');
    }

    const status = state.round.status;
    const base = { issueKey, roundId: state.round.id, status, timerEndsAt: state.round.timerEndsAt || null };

    // Questions are only handed out while answering is possible (R-MCP-3.4).
    if (status !== RoundStatus.OPEN) return { ...base, questions: [], myAnswers: [] };

    // Whitelist the fields one by one (R-MCP-3.1).
    const questions = (Array.isArray(state.questions) ? state.questions : []).map((q) => ({
      id: q.id,
      text: q.text,
      why_asked: q.why_asked,
      source_refs: Array.isArray(q.source_refs) ? q.source_refs : [],
      // Same suggested answers human players see. An agent may answer with
      // one of them word for word, or write its own answer.
      options: Array.isArray(q.options) ? q.options : [],
    }));

    // Own AI answers only (R-MCP-3.2). Filtering by playerId is a second
    // safety net on top of the redaction inside getRoundState.
    const myAnswers = (Array.isArray(state.answers) ? state.answers : [])
      .filter((a) => a.playerId === aiPlayer.playerId)
      .map((a) => ({ questionId: a.questionId, text: a.text, submittedAt: a.submittedAt }));

    return { ...base, questions, myAnswers };
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const getOpenQuestionsHandler = withMcpGuard('get_open_questions', issueKeySchema, createGetOpenQuestionsTool());
