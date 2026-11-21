/**
 * Tests for report_tests (test-and-bug-check task 2.4). Fake service, fake Jira client.
 */
import { createReportTestsTool, reportTestsSchema } from './reportTests';
import { withToolGuard } from './withToolGuard';
import { AppError, ErrorCodes } from '../lib/errors';

function setup({ viewStatus = 200 } = {}) {
  const service = { createReport: jest.fn().mockResolvedValue({ testCheckId: 'tc1', status: 'PENDING' }) };
  const jiraClient = { getIssue: jest.fn().mockResolvedValue({ ok: viewStatus === 200, status: viewStatus }) };
  const writeAudit = jest.fn().mockResolvedValue(undefined);
  const handler = withToolGuard('report_tests', reportTestsSchema, createReportTestsTool({ service }), {
    jiraClient,
    writeAudit,
  });
  const call = (payload) => handler({ issueKey: 'SHOP-1', ...payload }, { accountId: 'agent-1' });
  return { service, jiraClient, call };
}

const oneTest = [{ name: 'n', description: 'd' }];

describe('report_tests', () => {
  test('passes parsed tests and the caller to the service with source MCP', async () => {
    const { service, call } = setup();
    const result = await call({ tests: JSON.stringify(oneTest) });
    expect(result).toEqual({ testCheckId: 'tc1', status: 'PENDING' });
    expect(service.createReport).toHaveBeenCalledWith({
      issueKey: 'SHOP-1', tests: oneTest, accountId: 'agent-1', source: 'MCP',
    });
  });

  test('invalid JSON and non-array JSON give INVALID_INPUT without echoing the text', async () => {
    const { service, call } = setup();
    for (const tests of ['{not json secret', '{"a":1}']) {
      const result = await call({ tests });
      expect(result.error.code).toBe('INVALID_INPUT');
      expect(result.error.message).toBe('tests must be a JSON array.');
    }
    expect(service.createReport).not.toHaveBeenCalled();
  });

  test('text over 60,000 characters is refused by the schema', async () => {
    const { service, call } = setup();
    const result = await call({ tests: 'x'.repeat(60001) });
    expect(result.error.code).toBe('INVALID_INPUT');
    expect(service.createReport).not.toHaveBeenCalled();
  });

  test('a long but valid report (over 4,000 characters) is accepted', async () => {
    const { service, call } = setup();
    const tests = [{ name: 'n', description: 'd'.repeat(3000), steps: 's'.repeat(3000) }];
    await call({ tests: JSON.stringify(tests) });
    expect(service.createReport).toHaveBeenCalledTimes(1);
  });

  test('service validation errors (51 tests) pass through as INVALID_INPUT', async () => {
    const { service, call } = setup();
    service.createReport.mockRejectedValue(new AppError(ErrorCodes.INVALID_INPUT, 'tests can hold at most 50 tests.'));
    const result = await call({ tests: JSON.stringify(oneTest) });
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  test('the no-examples warning from the service is returned to the agent', async () => {
    const { service, call } = setup();
    const waiting = { testCheckId: 'tc2', status: 'WAITING_FOR_EXAMPLES', warning: 'No approved examples yet. Matching will start when the examples are approved.' };
    service.createReport.mockResolvedValue(waiting);
    expect(await call({ tests: JSON.stringify(oneTest) })).toEqual(waiting);
  });

  test('a caller who cannot view the issue gets NOT_FOUND and nothing is stored', async () => {
    const { service, call } = setup({ viewStatus: 403 });
    const result = await call({ tests: JSON.stringify(oneTest) });
    expect(result.error.code).toBe('NOT_FOUND');
    expect(service.createReport).not.toHaveBeenCalled();
  });
});

describe('symmetry-mcp-tools.js wiring for the test check tools', () => {
  // eslint-disable-next-line global-require
  const fs = require('fs');
  // eslint-disable-next-line global-require
  const path = require('path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');

  test('exports both handlers from the mcp modules, not the stub', () => {
    expect(source).toMatch(/export \{ reportTestsHandler \} from '\.\/mcp\/reportTests'/);
    expect(source).toMatch(/export \{ getTestCheckHandler \} from '\.\/mcp\/getTestCheck'/);
    expect(source).not.toMatch(/(reportTestsHandler|getTestCheckHandler) = createStubHandler/);
  });
});
