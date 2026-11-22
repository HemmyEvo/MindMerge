/**
 * Test check resolvers for the issue panel and the global page
 * (test-and-bug-check, task 4.3; global-page-improvements D1).
 *
 * Thin wrappers: identity comes from the signed `req.context` (never the
 * payload). The issue key comes from the signed issue context when there is
 * one (issue panel). Without it (global page) the payload `issueKey` is used,
 * but only after an asUser() check that the caller can view that issue
 * (`resolveCheckIssueKey`). No AI is called here; `reportTests` only saves and
 * enqueues.
 *
 * Permissions: the services read Jira with asUser() and use app storage only.
 */
import { guarded } from './guarded';
import { testCheckService } from '../services/testCheckService';
import { AppError, ErrorCodes } from '../lib/errors';
import { resolveCheckIssueKey } from './checkIssueKey';

/** User reports tests for the current issue. */
const reportTests = guarded(async ({ req, accountId, input }) =>
  testCheckService.createReport({
    issueKey: await resolveCheckIssueKey(req, input),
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
  const issueKey = await resolveCheckIssueKey(req, input);
  const testCheckId = typeof input.testCheckId === 'string' && input.testCheckId ? input.testCheckId : undefined;
  // includeTestNames: the page shows test names, not ids (design D3). MCP
  // get_test_check does not pass it, so the MCP result shape is unchanged.
  const result = await testCheckService.getResult({ testCheckId, issueKey, includeTestNames: true });
  if (!result) {
    // No check yet is a normal state for the panel, not an error.
    if (!testCheckId) return null;
    throw new AppError(ErrorCodes.NOT_FOUND, 'Test check not found.');
  }
  return result;
});

/** Earlier checks of this issue, newest first. */
const listTestChecks = guarded(async ({ req, input }) => ({
  checks: await testCheckService.listHistory({ issueKey: await resolveCheckIssueKey(req, input) }),
}));

/** Human override of one label. The edit permission check lives in the service. */
const overrideTestLabel = guarded(async ({ req, accountId, input }) =>
  testCheckService.overrideLabel({
    testCheckId: input.testCheckId,
    targetType: input.targetType,
    targetId: input.targetId,
    label: input.label,
    accountId,
    issueKey: await resolveCheckIssueKey(req, input),
  })
);

export const testCheckResolverDefinitions = { reportTests, getTestCheck, listTestChecks, overrideTestLabel };
