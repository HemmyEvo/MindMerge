/**
 * Shared Jira view check for resolvers, services and MCP tools.
 *
 * Why it lives in services and not in src/mcp: panel code (resolvers,
 * services) must never import the MCP or Rovo adapters, so the panel keeps
 * working if those modules are removed (R-MCP-7.5). src/mcp/withToolGuard.js
 * re-exports this function, so MCP tools can keep importing it from there.
 */
import { AppError, ErrorCodes } from '../lib/errors';

/**
 * Confirms the caller may see the issue. The jiraClient calls Jira with
 * asUser(), so Jira applies the caller's own permissions and we never read a
 * story they cannot open (R-MCP-2.3).
 * 401/403/404 all map to NOT_FOUND so the answer does not reveal whether a
 * private issue exists. Anything else is an upstream problem (INTERNAL).
 */
export async function assertCanViewIssue(issueKey, jiraClient) {
  const result = await jiraClient.getIssue(issueKey, ['summary']);
  if (result.ok) return;
  if (result.status === 401 || result.status === 403 || result.status === 404) {
    throw new AppError(ErrorCodes.NOT_FOUND, 'That issue was not found, or you cannot view it.');
  }
  throw new AppError(ErrorCodes.INTERNAL, 'Could not check access to the issue. Please try again.');
}
