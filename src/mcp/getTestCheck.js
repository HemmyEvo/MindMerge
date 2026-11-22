/**
 * `get_test_check` tool logic (test-and-bug-check spec, task 2.4; mcp-tools 5.3).
 *
 * Returns the same shape as the issue panel (`testCheckService.getResult`).
 * withToolGuard checks view permission only when `issueKey` is given. When just
 * `testCheckId` is given we load the check and check its issue ourselves, so an
 * id alone can never expose a story the caller cannot see.
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { testCheckService as defaultService } from '../services/testCheckService';
import { createJiraClient } from '../services/jiraClient';
import { assertCanViewIssue } from './withToolGuard';
import { withMcpGuard } from './withMcpGuard';
import { defineSchema, issueKeyField } from './schemas';

export const getTestCheckSchema = defineSchema({
  testCheckId: { type: 'string', required: false, maxLength: 200 },
  issueKey: { ...issueKeyField, required: false },
});

const NOT_FOUND_MESSAGE = 'That test check was not found, or you cannot view it.';

export function createGetTestCheckTool({ service = defaultService, getJiraClient = createJiraClient } = {}) {
  return async function getTestCheck({ input }) {
    const { testCheckId, issueKey } = input;
    if (!testCheckId && !issueKey) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Provide testCheckId or issueKey.');
    }

    const result = await service.getResult({ testCheckId, issueKey });
    if (!result) throw new AppError(ErrorCodes.NOT_FOUND, NOT_FOUND_MESSAGE);

    // The guard already checked `issueKey` when it was given. Otherwise check the
    // issue the check belongs to (asUser, through the Jira client).
    if (!issueKey) {
      try {
        await assertCanViewIssue(result.issueKey, getJiraClient());
      } catch (error) {
        if (error instanceof AppError && error.code === ErrorCodes.NOT_FOUND) {
          throw new AppError(ErrorCodes.NOT_FOUND, NOT_FOUND_MESSAGE);
        }
        throw error;
      }
    }
    return result;
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const getTestCheckHandler = withMcpGuard('get_test_check', getTestCheckSchema, createGetTestCheckTool());
