/**
 * Test check resolvers for the issue panel (test-and-bug-check, task 4.3).
 *
 * Thin wrappers: identity comes from the signed `req.context` (never the
 * payload) and the issue key comes from `req.context.extension.issue.key`
 * only, so the panel cannot be pointed at another issue by editing the
 * request. No AI is called here; `reportTests` only saves and enqueues.
 *
 * Permissions: the services read Jira with asUser() and use app storage only.
 */
import { guarded } from './guarded';
import { testCheckService } from '../services/testCheckService';
import { AppError, ErrorCodes } from '../lib/errors';

/** Issue key from the signed Forge context. The payload key is ignored. */
function contextIssueKey(req) {
  const ext = req && req.context && req.context.extension;
  const key = ext && ext.issue ? ext.issue.key : undefined;
  if (typeof key !== 'string' || key === '') {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'This action needs an issue.');
  }
  return key;
}

/** Panel user reports tests for the current issue. */
const reportTests = guarded(({ req, accountId, input }) =>
  testCheckService.createReport({
    issueKey: contextIssueKey(req),
    tests: input.tests,
    accountId,
    source: 'PANEL',
  })
);

/**
 * Reads one check: by id, else the latest of this issue. The service returns
 * null for a check that belongs to another issue, which maps to NOT_FOUND.
 */
const getTestCheck = guarded(async ({ req, input }) => {
  const issueKey = contextIssueKey(req);
  const testCheckId = typeof input.testCheckId === 'string' && input.testCheckId ? input.testCheckId : undefined;
  const result = await testCheckService.getResult({ testCheckId, issueKey });
  if (!result) {
    // No check yet is a normal state for the panel, not an error.
    if (!testCheckId) return null;
    throw new AppError(ErrorCodes.NOT_FOUND, 'Test check not found.');
  }
  // Same shape as MCP get_test_check (R-TB-3.5).
  return result;
});

/** Earlier checks of this issue, newest first. */
const listTestChecks = guarded(async ({ req }) => ({
  checks: await testCheckService.listHistory({ issueKey: contextIssueKey(req) }),
}));

/** Human override of one label. The edit permission check lives in the service. */
const overrideTestLabel = guarded(({ req, accountId, input }) =>
  testCheckService.overrideLabel({
    testCheckId: input.testCheckId,
    targetType: input.targetType,
    targetId: input.targetId,
    label: input.label,
    accountId,
    issueKey: contextIssueKey(req),
  })
);

export const testCheckResolverDefinitions = { reportTests, getTestCheck, listTestChecks, overrideTestLabel };
