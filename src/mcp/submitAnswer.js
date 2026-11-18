/**
 * `submit_answer` tool logic (mcp-tools spec, task 4.3).
 * Covers R-MCP-4.1 to R-MCP-4.5.
 *
 * Why this is thin: all rules (invitation, OPEN-only, deadline, length limit,
 * "done" tracking, auto-close and the comparison enqueue) live in
 * `roundService.submitAnswer`, the same function the issue panel uses. That is
 * how an agent gets exactly the same checks as a human (R-MCP-2.4).
 *
 * Why `playerRole: 'AI'` is passed explicitly: one account can hold a human
 * role and an AI role (task 4.2). Without a role the service would pick the
 * human row. An agent call must never write the human's answer.
 *
 * Privacy (R-MCP-4.4): the service returns `{ saved, done, status }`, which only
 * describes the caller. We copy those three fields by name, so nothing else
 * (other players' answers or progress) can leak through this file.
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { getRepository } from '../storage/repository';
import { roundService as defaultRoundService, MAX_ANSWER_LENGTH } from '../services/roundService';
import { AppError, ErrorCodes } from '../lib/errors';
import { withToolGuard } from './withToolGuard';
import { defineSchema, issueKeyField } from './schemas';

/** Role recorded for every agent submission (R-MCP-4.1). */
export const AI_ROLE = 'AI';

/**
 * Input schema. The answer limit equals the round engine limit, so an
 * oversized answer is rejected here with INVALID_INPUT before any storage
 * call. (The shared guard cap of 4,000 characters still applies on top.)
 */
export const submitAnswerSchema = defineSchema({
  issueKey: issueKeyField,
  questionId: { type: 'string', required: true, maxLength: 255 },
  answer: { type: 'string', required: true, maxLength: MAX_ANSWER_LENGTH },
});

/**
 * Builds the tool function. Collaborators are injected so tests need no Forge runtime.
 *
 * @param {object} [deps]
 * @param {Function} [deps.getRepo]       () -> repository with findActiveLiveRound
 * @param {object}   [deps.roundService]  object with submitAnswer
 * @returns {Function} `async ({ accountId, input, auditInfo }) => result`
 */
export function createSubmitAnswerTool({ getRepo = getRepository, roundService = defaultRoundService } = {}) {
  return async function submitAnswer({ accountId, input, auditInfo }) {
    // findActiveLiveRound only returns LIVE rounds, so Judge rounds are invisible (R-MCP-2.7).
    const round = await getRepo().findActiveLiveRound(input.issueKey);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'There is no active round for this issue.');

    // Link the audit entry to the round (R-MCP-2.5).
    auditInfo.roundId = round.id;
    auditInfo.mode = 'LIVE';

    // The service throws FORBIDDEN (not invited as AI, R-MCP-4.3), INVALID_STATE
    // (round not OPEN, R-MCP-4.2) and INVALID_INPUT. The guard maps them to the
    // structured error. A completing submission closes the round and enqueues
    // the comparison inside the service (R-MCP-4.5).
    const result = await roundService.submitAnswer({
      roundId: round.id,
      questionId: input.questionId,
      text: input.answer,
      accountId,
      playerRole: AI_ROLE,
    });

    return { saved: result.saved === true, done: result.done === true, status: result.status };
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const submitAnswerHandler = withToolGuard('submit_answer', submitAnswerSchema, createSubmitAnswerTool());
