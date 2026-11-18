/**
 * Shared rule for "the active LIVE round of an issue" (mcp-tools spec, R-MCP-2.7).
 *
 * "Active" matches the rest of the app (see roundService): a round is active
 * until it reaches DONE. Every other status (DRAFT, OPEN, CLOSED, REVEALED,
 * RESOLVING) counts as active.
 *
 * Both repositories use this one predicate so they cannot drift apart.
 */
import { RoundStatus } from './stateMachine';

/**
 * True only for a LIVE round that is not DONE. JUDGE sandbox rounds always
 * return false, so MCP and Rovo tools can never see them.
 */
export function isActiveLiveRound(round) {
  return Boolean(round) && round.mode === 'LIVE' && round.status !== RoundStatus.DONE;
}
