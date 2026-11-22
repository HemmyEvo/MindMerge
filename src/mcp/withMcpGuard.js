/**
 * Guard for the five MCP tools (global-page-improvements, task 6.2).
 *
 * It is withToolGuard plus one extra step: each call records that the account
 * reached us through MCP, so the app can show "Connected" and allow AI invitees.
 * The Rovo handlers keep plain withToolGuard on purpose, so Rovo Chat never
 * marks an account as MCP connected.
 */
import { withToolGuard } from './withToolGuard';
import { mcpConnectionService } from '../services/mcpConnectionService';

/** Records the call. withToolGuard swallows any failure from this. */
function recordMcpCall({ accountId }) {
  return mcpConnectionService.recordCall({ accountId });
}

/** Same signature as withToolGuard, minus `deps` (tests use withToolGuard directly). */
export function withMcpGuard(toolName, schema, fn) {
  return withToolGuard(toolName, schema, fn, { onCall: recordMcpCall });
}
