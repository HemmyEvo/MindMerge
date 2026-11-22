/**
 * Issue key for the Test Check and Bug Check resolvers
 * (global-page-improvements, design D1, Requirement 3).
 *
 * The issue panel always has a signed issue context. The global page has none,
 * so it sends the key it selected in the payload. This file decides which key
 * to trust and, for a payload key, proves the caller may read that issue.
 *
 * Not wired into the resolvers yet (task 3.2).
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { assertCanViewIssue } from '../services/issueAccess';
import { createJiraClient } from '../services/jiraClient';

/** Same pattern as storySearchService and the frontend (R3.2). */
export const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,9}$/;

/**
 * Pure choice of key. No Jira or storage access.
 *  - A non-empty context key always wins; the payload key is ignored (R3.1).
 *  - Otherwise the payload key must match the pattern, else INVALID_INPUT (R3.5).
 * @returns {{ source: 'CONTEXT'|'PAYLOAD', key: string }}
 */
export function chooseIssueKey(contextKey, payloadKey) {
  if (typeof contextKey === 'string' && contextKey !== '') {
    return { source: 'CONTEXT', key: contextKey };
  }
  if (typeof payloadKey === 'string' && ISSUE_KEY_PATTERN.test(payloadKey)) {
    return { source: 'PAYLOAD', key: payloadKey };
  }
  throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid issue key is required.');
}

/**
 * Resolves the issue key for a check resolver.
 *
 * Why asUser(): the payload key is user-supplied, so we must not read or write
 * anything for it until Jira itself says this caller can see the issue.
 * `assertCanViewIssue` calls Jira as the caller and maps 401/403/404 to one
 * NOT_FOUND message, so the answer never reveals whether a private issue exists
 * (R3.3, R3.4).
 *
 * Why identity is not read here: the caller's account id comes only from the
 * signed `req.context` (through `guarded`), never from the payload (R3.6).
 * This function only returns an issue key.
 *
 * @param {object} req Forge resolver request ({ context, payload }).
 * @param {object} input Payload after `guarded` stripped identity fields.
 * @param {{ jiraClient?: object }} [deps] Test override for the Jira client.
 * @returns {Promise<string>}
 */
export async function resolveCheckIssueKey(req, input, { jiraClient } = {}) {
  const ext = req && req.context && req.context.extension;
  const contextKey = ext && ext.issue ? ext.issue.key : undefined;
  const payloadKey = input ? input.issueKey : undefined;

  // Throws INVALID_INPUT before any Jira call when the key is unusable.
  const { source, key } = chooseIssueKey(contextKey, payloadKey);

  // A context key is signed by Forge and was already permission-checked by the
  // panel behavior today, so only payload keys need the extra Jira check.
  if (source === 'PAYLOAD') {
    await assertCanViewIssue(key, jiraClient || createJiraClient());
  }
  return key;
}
