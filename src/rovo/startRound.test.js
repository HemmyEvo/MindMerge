/**
 * Unit tests for the start_round Rovo action (mcp-tools spec, task 6.2).
 * Covers R-MCP-7.2, R-MCP-2.1, R-MCP-2.5, R-MCP-2.7 and R-MCP-7.6.
 *
 * Round service, Jira client and audit writer are fakes, so no Forge runtime is needed.
 */
import fs from 'fs';
import path from 'path';
import { createStartRoundTool, startRoundSchema, START_ROUND_HINT, START_ROUND_REUSED_HINT } from './startRound';
import { withToolGuard } from '../mcp/withToolGuard';
import { AppError, ErrorCodes } from '../lib/errors';

const CREATED = {
  roundId: 'r1',
  status: 'DRAFT',
  risk: { level: 'HIGH', flags: [{ code: 'NO_AC', detail: {} }] },
  generation: 'QUEUED',
  reused: false,
};

function setup({ result = CREATED, serviceError } = {}) {
  const roundService = {
    startRound: serviceError ? jest.fn().mockRejectedValue(serviceError) : jest.fn().mockResolvedValue(result),
  };
  const tool = createStartRoundTool({ roundService });
  const deps = {
    jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
    writeAudit: jest.fn().mockResolvedValue({}),
  };
  const handler = withToolGuard('start_round', startRoundSchema, tool, deps);
  return { roundService, tool, deps, handler };
}

describe('start_round tool', () => {
  test('calls roundService.startRound with LIVE mode, the caller and the cloudId (R-MCP-7.2)', async () => {
    const { tool, roundService } = setup();
    const auditInfo = {};
    await tool({ accountId: 'acct-1', cloudId: 'cloud-1', input: { issueKey: 'SHOP-1' }, auditInfo });

    expect(roundService.startRound).toHaveBeenCalledWith({
      issueKey: 'SHOP-1',
      accountId: 'acct-1',
      cloudId: 'cloud-1',
      mode: 'LIVE',
    });
    expect(auditInfo).toEqual({ roundId: 'r1', mode: 'LIVE' });
  });

  test('returns a whitelisted result for a new round', async () => {
    const { tool } = setup();
    const result = await tool({ accountId: 'a', input: { issueKey: 'SHOP-1' }, auditInfo: {} });
    expect(result).toEqual({
      roundId: 'r1',
      status: 'DRAFT',
      reused: false,
      generation: 'QUEUED',
      riskLevel: 'HIGH',
      riskFlags: ['NO_AC'],
      issueLink: '/browse/SHOP-1',
      hint: START_ROUND_HINT,
    });
    expect(result.hint).toMatch(/panel/i);
  });

  test('flags a reused round and uses the reused hint', async () => {
    const { tool } = setup({ result: { ...CREATED, reused: true, status: 'OPEN' } });
    const result = await tool({ accountId: 'a', input: { issueKey: 'SHOP-1' }, auditInfo: {} });
    expect(result).toMatchObject({ reused: true, status: 'OPEN', hint: START_ROUND_REUSED_HINT });
  });

  test('drops anything else the service returns (no answers, players or questions)', async () => {
    const leaky = { ...CREATED, answers: [{ text: 'SECRET' }], players: [{ accountId: 'x' }], questions: ['q'] };
    const result = await setup({ result: leaky }).tool({ accountId: 'a', input: { issueKey: 'SHOP-1' }, auditInfo: {} });
    expect(Object.keys(result).sort()).toEqual([
      'generation', 'hint', 'issueLink', 'reused', 'riskFlags', 'riskLevel', 'roundId', 'status',
    ]);
    expect(JSON.stringify(result)).not.toMatch(/SECRET|accountId/);
  });
});

describe('start_round through withToolGuard', () => {
  test('uses the context identity and ignores accountId and mode in the payload (R-MCP-2.1, R-MCP-2.7)', async () => {
    const { handler, roundService, deps } = setup();
    const result = await handler(
      { issueKey: 'shop-1', accountId: 'attacker', mode: 'JUDGE' },
      { accountId: 'acct-1', cloudId: 'cloud-1' },
    );

    expect(result.roundId).toBe('r1');
    expect(roundService.startRound).toHaveBeenCalledWith({
      issueKey: 'SHOP-1',
      accountId: 'acct-1',
      cloudId: 'cloud-1',
      mode: 'LIVE',
    });
    expect(deps.jiraClient.getIssue).toHaveBeenCalledWith('SHOP-1', ['summary']);
  });

  test('works without a cloudId in the context (service falls back to Jira search)', async () => {
    const { handler, roundService } = setup();
    await handler({ issueKey: 'SHOP-1' }, { accountId: 'acct-1' });
    expect(roundService.startRound.mock.calls[0][0].cloudId).toBeUndefined();
  });

  test('audits the call as AI, linked to the round (R-MCP-2.5)', async () => {
    const { handler, deps } = setup();
    await handler({ issueKey: 'SHOP-1' }, { accountId: 'acct-1' });

    expect(deps.writeAudit).toHaveBeenCalledTimes(1);
    expect(deps.writeAudit.mock.calls[0][0]).toMatchObject({
      actorType: 'AI',
      actorAccountId: 'acct-1',
      roundId: 'r1',
      mode: 'LIVE',
      detail: { tool: 'start_round', outcome: 'OK', issueKey: 'SHOP-1' },
    });
  });

  test('missing context identity is FORBIDDEN and nothing starts', async () => {
    const { handler, roundService } = setup();
    const result = await handler({ issueKey: 'SHOP-1' }, {});
    expect(result.error.code).toBe('FORBIDDEN');
    expect(roundService.startRound).not.toHaveBeenCalled();
  });

  test.each([['missing', {}], ['malformed', { issueKey: 'not a key' }]])(
    '%s issueKey is INVALID_INPUT and nothing starts',
    async (_name, payload) => {
      const { handler, roundService } = setup();
      const result = await handler(payload, { accountId: 'acct-1' });
      expect(result.error.code).toBe('INVALID_INPUT');
      expect(roundService.startRound).not.toHaveBeenCalled();
    },
  );

  test('a caller who cannot view the issue gets NOT_FOUND and nothing starts (R-MCP-2.3)', async () => {
    const { handler, roundService, deps } = setup();
    deps.jiraClient.getIssue.mockResolvedValue({ ok: false, status: 403 });
    const result = await handler({ issueKey: 'SHOP-1' }, { accountId: 'acct-1' });
    expect(result.error.code).toBe('NOT_FOUND');
    expect(roundService.startRound).not.toHaveBeenCalled();
  });

  test('a service error becomes a structured error and an audit entry (R-MCP-2.8)', async () => {
    const { handler, deps } = setup({ serviceError: new AppError(ErrorCodes.NOT_FOUND, 'Issue not found.') });
    const result = await handler({ issueKey: 'SHOP-1' }, { accountId: 'acct-1' });
    expect(result).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
    expect(deps.writeAudit.mock.calls[0][0].detail).toMatchObject({ outcome: 'ERROR', code: 'NOT_FOUND' });
  });
});

describe('rovo-agent.js wiring and isolation', () => {
  const agentSource = fs.readFileSync(path.join(__dirname, '..', 'rovo-agent.js'), 'utf8');
  const toolSource = fs.readFileSync(path.join(__dirname, 'startRound.js'), 'utf8');

  test('rovo-agent.js re-exports startRoundHandler from rovo/startRound, not the stub', () => {
    expect(agentSource).toMatch(/export \{ startRoundHandler \} from '\.\/rovo\/startRound'/);
    expect(agentSource).not.toMatch(/startRoundHandler = createStubHandler/);
  });

  test('rovo-agent.js imports no dev or resolver module', () => {
    expect(agentSource).not.toMatch(/from\s+'\.\/(dev|resolvers)/);
  });

  test('startRound.js never uses JUDGE mode, dev code, resolvers or Jira writes', () => {
    expect(toolSource).not.toMatch(/mode:\s*'JUDGE'/);
    expect(toolSource).not.toMatch(/from\s+'\.\.\/(dev|resolvers)/);
    expect(toolSource).not.toMatch(/asApp|requestJira/);
  });
});
