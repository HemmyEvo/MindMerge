/**
 * `start_round` Rovo action logic (mcp-tools spec, task 6.2).
 * Covers R-MCP-7.2, R-MCP-2.7 and R-MCP-7.6.
 *
 * Why this is thin: every rule (duplicate round check, context gathering, risk
 * scoring, PM player, question job) lives in `roundService.startRound`, the
 * same function the issue panel resolver calls. The Rovo caller becomes the PM
 * exactly like a panel user would.
 *
 * Identity: `accountId` comes from the Forge context through withToolGuard,
 * never from the payload (R-MCP-2.1). `cloudId` also comes from the context and
 * lets the context service try Teamwork Graph; without it the service falls
 * back to Jira links and JQL.
 *
 * Mode: always 'LIVE'. The payload has no mode field, so a Rovo caller can never
 * start or touch a Judge sandbox round (R-MCP-2.7).
 *
 * Audit actor type: R-MCP-2.5 says every tool or Rovo action is audited with
 * actor type `AI`, so withToolGuard is used unchanged. (The service also writes
 * its own ROUND_CREATED entry with the PM as HUMAN.)
 *
 * Privacy: the result is built field by field. No answers, players or
 * questions can leak through this file. There is no approval or Jira write
 * path here (R-MCP-7.6).
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { roundService as defaultRoundService } from '../services/roundService';
import { withToolGuard } from '../mcp/withToolGuard';
import { issueKeySchema } from '../mcp/schemas';

/** Input schema: only `issueKey` (the manifest action declares the same single input). */
export const startRoundSchema = issueKeySchema;

/** Short next-step text for the agent to relay. Answering happens in the panel. */
export const START_ROUND_HINT =
  'Intent alignment created. Players answer privately in the MindMerge panel on the Jira issue.';
export const START_ROUND_REUSED_HINT =
  'An intent alignment is already running for this issue. Players answer privately in the MindMerge panel on the Jira issue.';

/**
 * Builds the tool function. Collaborators are injected so tests need no Forge runtime.
 *
 * @param {object} [deps]
 * @param {object} [deps.roundService]  object with startRound
 * @returns {Function} `async ({ accountId, input, auditInfo, cloudId }) => result`
 */
export function createStartRoundTool({ roundService = defaultRoundService } = {}) {
  return async function startRound({ accountId, input, auditInfo, cloudId }) {
    // The service throws FORBIDDEN / INVALID_INPUT / NOT_FOUND-style AppErrors.
    // The guard maps them to `{ error: { code, message } }`.
    const result = await roundService.startRound({
      issueKey: input.issueKey,
      accountId,
      cloudId,
      mode: 'LIVE',
    });

    // Link the audit entry to the round (R-MCP-2.5).
    auditInfo.roundId = result.roundId;
    auditInfo.mode = 'LIVE';

    const reused = result.reused === true;
    const risk = result.risk || {};
    // Whitelist: copy named fields only. `risk` is reduced to its level plus
    // the fixed flag codes (e.g. NO_AC). The flag `detail` is dropped because it
    // may hold Jira text.
    const riskFlags = Array.isArray(risk.flags)
      ? risk.flags.map((flag) => flag && flag.code).filter((code) => typeof code === 'string')
      : [];
    return {
      roundId: result.roundId,
      status: result.status,
      reused,
      generation: result.generation,
      riskLevel: typeof risk.level === 'string' ? risk.level : undefined,
      riskFlags,
      // Relative link: Jira resolves `/browse/KEY` on the customer's own site,
      // the same convention the panel uses (questionReviewHelpers.js).
      issueLink: `/browse/${input.issueKey}`,
      hint: reused ? START_ROUND_REUSED_HINT : START_ROUND_HINT,
    };
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const startRoundHandler = withToolGuard('start_round', startRoundSchema, createStartRoundTool());
