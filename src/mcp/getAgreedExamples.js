/**
 * `get_agreed_examples` tool logic (mcp-tools spec, task 4.4).
 * Covers R-MCP-5.1 to R-MCP-5.4.
 *
 * Where the examples come from: the `symmetry.agreedExamples` Jira issue
 * property, read with `asUser()` by the existing `agreedExamplesReader` (which
 * calls `jiraWriter.readAgreedExamples`). We reuse it so the property key and
 * the stored format are defined in exactly one place. The reader copies the
 * stored fields one by one and does not rewrite them (R-MCP-5.4).
 *
 * How we know the round status: `findActiveLiveRound` hides DONE rounds, so it
 * cannot tell us "DONE". Instead we read the LIVE active-round index entry
 * (`getActiveRoundId('LIVE', key)`). That entry is not cleared when a round
 * finishes, so it points at the latest LIVE round of the issue, DONE or not.
 * We then re-check `mode === 'LIVE'` so a Judge round can never be reported
 * (R-MCP-2.7).
 *
 * Privacy: no answers, players or comparisons are loaded or returned. Only the
 * round status (a single word) comes from app storage.
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { getRepository } from '../storage/repository';
import { getAgreedExamples as defaultReadExamples } from '../services/agreedExamplesReader';
import { RoundStatus } from '../storage/stateMachine';
import { withMcpGuard } from './withMcpGuard';
import { issueKeySchema } from './schemas';

/** Status reported when the issue has no LIVE round at all. */
export const NO_ROUND_STATUS = 'NONE';

/** Warning text required by R-MCP-5.2. */
export const NOT_DONE_WARNING = 'The alignment is not finished. Examples may be missing or out of date.';

/** Warning text for R-MCP-5.3 (nothing approved yet). */
export const NOT_ALIGNED_WARNING = 'No approved examples exist. This story has not been aligned yet.';

/**
 * Builds the tool function. Collaborators are injected so tests need no Forge runtime.
 *
 * @param {object} [deps]
 * @param {Function} [deps.getRepo]       () -> repository with getActiveRoundId, getRound
 * @param {Function} [deps.readExamples]  ({ issueKey }) -> client-safe property shape
 * @returns {Function} `async ({ accountId, input, auditInfo }) => result`
 */
export function createGetAgreedExamplesTool({ getRepo = getRepository, readExamples = defaultReadExamples } = {}) {
  return async function getAgreedExamples({ input, auditInfo }) {
    const { issueKey } = input;

    // Latest LIVE round of the issue, including a finished one.
    const repo = getRepo();
    const roundId = await repo.getActiveRoundId('LIVE', issueKey);
    const found = roundId ? await repo.getRound(roundId) : null;
    const round = found && found.mode === 'LIVE' ? found : null;
    const roundStatus = round ? round.status : NO_ROUND_STATUS;

    if (round) {
      // Link the audit entry to the round (R-MCP-2.5).
      auditInfo.roundId = round.id;
      auditInfo.mode = 'LIVE';
    }

    // asUser() read of the issue property (R-MCP-5.1, R-MCP-2.2).
    const property = await readExamples({ issueKey });

    // R-MCP-5.3: nothing approved (absent or unreadable property).
    if (!property || property.found !== true) {
      return {
        issueKey,
        roundId: round ? round.id : null,
        roundStatus,
        warning: NOT_ALIGNED_WARNING,
        examples: [],
      };
    }

    const result = {
      issueKey,
      roundId: property.roundId,
      roundStatus,
      approvedBy: property.approvedBy,
      approvedAt: property.approvedAt,
      schemaVersion: property.schemaVersion,
      version: Number.isInteger(property.version) && property.version >= 1 ? property.version : 1,
      examples: property.examples,
    };

    // R-MCP-5.2: warn whenever the latest round is not DONE (or does not exist).
    if (roundStatus !== RoundStatus.DONE) result.warning = NOT_DONE_WARNING;
    // A newer app version may have changed the format: tell the agent.
    if (property.unsupportedSchemaVersion) result.unsupportedSchemaVersion = true;

    return result;
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const getAgreedExamplesHandler = withMcpGuard('get_agreed_examples', issueKeySchema, createGetAgreedExamplesTool());
