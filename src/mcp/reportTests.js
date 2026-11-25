/**
 * `report_tests` tool logic (test-and-bug-check spec, task 2.4; mcp-tools 5.1).
 *
 * An AI agent or QA tool sends its tests as a JSON string (Forge action inputs
 * are flat), and we hand them to the same service the issue panel uses.
 * withToolGuard already checks the caller can view the issue (asUser) and audits
 * the call. No round invitation is needed. No AI call happens here: matching is
 * queued by the service.
 *
 * This file must not import dev or resolver modules (static tests check that).
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { testCheckService as defaultService } from '../services/testCheckService';
import { withMcpGuard } from './withMcpGuard';
import { defineSchema, issueKeyField } from './schemas';

export const reportTestsSchema = defineSchema({
  issueKey: issueKeyField,
  // JSON array text. allowLong lets it exceed the usual 4,000 character cap.
  tests: { type: 'string', required: true, maxLength: 60000, allowLong: true },
  // Optional version number from get_agreed_examples; older versions are marked stale.
  example_version: { type: 'integer', required: false },
});

export function createReportTestsTool({ service = defaultService } = {}) {
  return async function reportTests({ accountId, input }) {
    let tests;
    try {
      tests = JSON.parse(input.tests);
    } catch (error) {
      // Never echo the text back: it may hold customer data.
      throw new AppError(ErrorCodes.INVALID_INPUT, 'tests must be a JSON array.');
    }
    if (!Array.isArray(tests)) throw new AppError(ErrorCodes.INVALID_INPUT, 'tests must be a JSON array.');

    const payload = { issueKey: input.issueKey, tests, accountId, source: 'MCP' };
    if (input.example_version !== undefined) {
      payload.exampleVersion = input.example_version;
    }
    return service.createReport(payload);
  };
}

/** Production handler: the tool wrapped in the shared guard. */
export const reportTestsHandler = withMcpGuard('report_tests', reportTestsSchema, createReportTestsTool());
