/**
 * Shared guard for every MCP and Rovo tool handler (mcp-tools spec, task 3.1).
 *
 * Why one wrapper: identity, validation, the Jira view check, error mapping and
 * audit are security rules. Applying them in one place means no tool can skip
 * them, and agents get the same checks as human players (tech.md section 7).
 *
 * Order of work for each call:
 *   1. Identity: `context.accountId` or `context.principal.accountId` only (R-MCP-2.1). The payload is filled in
 *      by an LLM and may be wrong or hostile, so it is never used for identity.
 *   2. Validate the payload against the tool schema (R-MCP-2.2).
 *   3. Check the caller can view the issue, using asUser() (R-MCP-2.3).
 *   4. Run the tool.
 *   5. Audit the outcome, success or failure (R-MCP-2.5).
 *   Failures return `{ error: { code, message } }` and never a stack (R-MCP-2.8).
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { AppError, ErrorCodes, toSafeError } from '../lib/errors';
import { writeAudit, ActorType, AuditAction } from '../services/audit';
import { createJiraClient } from '../services/jiraClient';
import { parseInput } from './schemas';
import { assertCanViewIssue } from '../services/issueAccess';

// The view check lives in services/issueAccess.js so panel code can use it
// without importing src/mcp (R-MCP-7.5). Re-exported for the MCP tools.
export { assertCanViewIssue };

/**
 * Appends the audit entry. An audit failure must not turn a finished tool call
 * into an error (the tool may already have changed data), so it is logged by
 * code only and swallowed. Input text is never logged.
 */
async function recordAudit({ writeAuditFn, accountId, toolName, outcome, code, started, issueKey, auditInfo }) {
  // The audit entry type requires an account id for AI actors. Without one
  // (FORBIDDEN for missing context) there is nobody to attribute it to.
  if (!accountId) return;
  try {
    await writeAuditFn({
      action: AuditAction.MCP_TOOL_CALLED,
      actorType: ActorType.AI,
      actorAccountId: accountId,
      roundId: auditInfo.roundId || null,
      mode: auditInfo.mode || 'LIVE',
      detail: {
        tool: toolName,
        outcome,
        ...(code ? { code } : {}),
        ...(issueKey ? { issueKey } : {}),
        ms: Date.now() - started,
      },
    });
  } catch (auditError) {
    console.error(`MCP audit write failed for ${toolName}: ${auditError && auditError.code ? auditError.code : 'unknown'}`);
  }
}

/**
 * Wraps a tool function into a Forge action handler `(payload, context)`.
 *
 * @param {string} toolName   Snake_case tool name, written to the audit log.
 * @param {{ fields: object }|object} schema  Result of defineSchema (or a plain field map).
 * @param {Function} fn       `async ({ accountId, input, auditInfo, cloudId }) => result`.
 *                            `auditInfo` is an object the tool may fill with
 *                            `roundId` and `mode` so the audit entry is linked to the round.
 * @param {object} [deps]     Test hooks: { jiraClient, writeAudit, onCall }.
 *                            `onCall({ accountId })` is optional and runs once per call
 *                            with a signed-in user, before validation.
 */
export function withToolGuard(toolName, schema, fn, deps = {}) {
  const fields = schema && schema.fields ? schema.fields : schema;

  return async function guardedHandler(payload, context) {
    const started = Date.now();
    // Identity comes from the platform context only, never from the payload.
    const accountId = callerAccountId(context);
    if (!accountId) logContextShape(toolName, context);
    const auditInfo = {};
    let issueKey;

    try {
      if (!accountId) {
        throw new AppError(ErrorCodes.FORBIDDEN, 'No signed-in Atlassian user was found for this call.');
      }

      // Optional hook (used only by withMcpGuard). It runs before validation so even
      // a call with bad input proves the agent reached us. A failure is logged by
      // code only and swallowed: bookkeeping must never break the tool.
      if (typeof deps.onCall === 'function') {
        try {
          await deps.onCall({ accountId });
        } catch (hookError) {
          console.error(`MCP onCall hook failed for ${toolName}: ${hookError && hookError.code ? hookError.code : 'unknown'}`);
        }
      }

      const input = parseInput(fields, payload);
      issueKey = input.issueKey;

      // Every tool that takes an issueKey must pass the caller's own view permission.
      if (issueKey) await assertCanViewIssue(issueKey, deps.jiraClient || createJiraClient());

      // cloudId is platform-supplied (like accountId), so it is safe to pass on.
      // Only tools that need it (start_round, for Teamwork Graph) read it.
      const cloudId = callerCloudId(context, payload);
      const result = await fn({ accountId, input, auditInfo, cloudId });
      await recordAudit({
        writeAuditFn: deps.writeAudit || writeAudit,
        accountId, toolName, outcome: 'OK', started, issueKey, auditInfo,
      });
      return result;
    } catch (error) {
      // toSafeError turns unknown errors into a generic INTERNAL message.
      const safe = toSafeError(error);
      if (!(error instanceof AppError)) {
        console.error(`MCP tool ${toolName} failed unexpectedly.`); // no error details: they may hold customer data
      }
      await recordAudit({
        writeAuditFn: deps.writeAudit || writeAudit,
        accountId, toolName, outcome: 'ERROR', code: safe.error.code, started, issueKey, auditInfo,
      });
      return safe;
    }
  };
}

/** First non-empty string in the list, else null. */
function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value) return value;
  }
  return null;
}

/**
 * Finds the signed-in caller in the Forge function context.
 *
 * Both shapes are supplied by the platform, never by the caller:
 *  - Rovo Chat sends `context.accountId`.
 *  - The external MCP endpoint (mcp.atlassian.com/forge/<appId>) sends
 *    `context.principal.accountId` (see Forge "function arguments" docs).
 * The payload is never read for identity (R-MCP-2.1).
 *
 * @param {object} [context]  Second argument of the action handler.
 * @returns {string|null}
 */
export function callerAccountId(context) {
  if (!context || typeof context !== 'object') return null;
  return firstString(context.accountId, context.principal && context.principal.accountId);
}

/**
 * Finds the site cloudId. Optional: only start_round uses it (Teamwork Graph).
 * Order: context.cloudId, then payload.context.cloudId (the platform fills this
 * for Rovo actions), then the installation contexts. Returns undefined if absent.
 *
 * @param {object} [context]
 * @param {object} [payload]
 * @returns {string|undefined}
 */
export function callerCloudId(context, payload) {
  const fromContext = context && typeof context === 'object' ? context : {};
  const fromPayload = payload && typeof payload === 'object' && payload.context && typeof payload.context === 'object' ? payload.context : {};
  const installContexts = fromContext.installation && Array.isArray(fromContext.installation.contexts)
    ? fromContext.installation.contexts
    : [];
  const fromInstall = installContexts.map((c) => (c && c.cloudId)).find((id) => typeof id === 'string' && id);
  return firstString(fromContext.cloudId, fromPayload.cloudId, fromInstall) || undefined;
}

/**
 * TEMPORARY debug aid: logs only the KEY NAMES of the context (never values) so
 * the real shape can be confirmed in `forge logs`. Remove once confirmed.
 */
function logContextShape(toolName, context) {
  const keysOf = (value) => (value && typeof value === 'object' ? Object.keys(value) : []);
  console.warn(
    `MCP ${toolName}: no caller found. context keys=${JSON.stringify(keysOf(context))} ` +
    `principal keys=${JSON.stringify(keysOf(context && context.principal))}`,
  );
}
