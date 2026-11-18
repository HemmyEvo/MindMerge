/**
 * `get_round_result` Rovo action logic (mcp-tools spec, task 6.3).
 * Covers R-MCP-7.3, R-MCP-7.4, R-MCP-2.4, R-MCP-2.6 and R-MCP-2.7.
 *
 * Which round: the latest LIVE round of the issue, INCLUDING a finished (DONE)
 * one. R-MCP-7.3 says to return verdicts and examples when the status is
 * REVEALED, RESOLVING or DONE, so a DONE round must be reportable. Like
 * `get_agreed_examples`, we read the LIVE active-round index entry (it is not
 * cleared when a round finishes) and re-check `mode === 'LIVE'`. A Judge
 * sandbox round is therefore never reported.
 *
 * Privacy:
 *  - The round state comes from `roundService.getRoundState({ roundId,
 *    accountId })`: the same call as the panel. It enforces "PM or invited
 *    player only" and runs answers through `redactRoundForViewer`.
 *  - Before REVEALED (R-MCP-7.4) the result holds ONLY the status and the
 *    "X of Y players done" counts. No answers, verdicts, questions or examples.
 *  - From REVEALED on, only per-question verdict data and examples are
 *    returned, copied field by field. Answer text, grouped answers, player
 *    roles and account ids are never copied.
 *
 * Read only: no approval and no Jira write path (R-MCP-7.6).
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { getRepository } from '../storage/repository';
import { roundService as defaultRoundService } from '../services/roundService';
import { isRevealed } from '../storage/stateMachine';
import { withToolGuard } from '../mcp/withToolGuard';
import { issueKeySchema } from '../mcp/schemas';

/** Status reported when the issue has no LIVE round at all. */
export const NO_ROUND_STATUS = 'NONE';

/** Input schema: only `issueKey` (the manifest action declares the same single input). */
export const getRoundResultSchema = issueKeySchema;

function playersProgress(state) {
  const players = Array.isArray(state.players) ? state.players : [];
  return { playersDone: players.filter((p) => p.done === true).length, playersTotal: players.length };
}

/**
 * Builds the tool function. Collaborators are injected so tests need no Forge runtime.
 *
 * @param {object} [deps]
 * @param {Function} [deps.getRepo]       () -> repository with getActiveRoundId, getRound
 * @param {object}   [deps.roundService]  object with getRoundState
 * @returns {Function} `async ({ accountId, input, auditInfo }) => result`
 */
export function createGetRoundResultTool({ getRepo = getRepository, roundService = defaultRoundService } = {}) {
  return async function getRoundResult({ accountId, input, auditInfo }) {
    const { issueKey } = input;

    // Latest LIVE round, DONE included. The mode check keeps sandbox (Judge mode) rounds out.
    const repo = getRepo();
    const roundId = await repo.getActiveRoundId('LIVE', issueKey);
    const found = roundId ? await repo.getRound(roundId) : null;
    if (!found || found.mode !== 'LIVE') {
      return { issueKey, roundId: null, status: NO_ROUND_STATUS };
    }

    // Link the audit entry to the round (R-MCP-2.5).
    auditInfo.roundId = found.id;
    auditInfo.mode = 'LIVE';

    // Same invitation check as the panel (R-MCP-2.4): throws FORBIDDEN for outsiders.
    const state = await roundService.getRoundState({ roundId: found.id, accountId });
    if (!state || !state.round) return { issueKey, roundId: null, status: NO_ROUND_STATUS };

    const status = state.round.status;
    const base = { issueKey, roundId: state.round.id, status };

    // R-MCP-7.4: before reveal, status and counts only.
    if (!isRevealed(status)) return { ...base, ...playersProgress(state) };

    // R-MCP-7.3: per-question verdicts and reasons, copied field by field.
    // `reveal.questions` also holds grouped answer text and accounts: not copied.
    const reveal = state.reveal && Array.isArray(state.reveal.questions) ? state.reveal.questions : [];
    const questions = reveal.map((q) => ({
      questionId: q.questionId,
      position: q.position,
      text: q.text,
      verdict: q.verdict,
      reason: q.reason,
    }));

    // Examples exist in state only while RESOLVING or DONE.
    const examples = (Array.isArray(state.examples) ? state.examples : []).map((e) => ({
      questionId: e.questionId,
      given: e.given,
      when: e.when,
      then: e.then,
    }));

    return { ...base, questions, examples };
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const getRoundResultHandler = withToolGuard('get_round_result', getRoundResultSchema, createGetRoundResultTool());
