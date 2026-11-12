/**
 * Dev resolver tests (task 7.4): gate first, server-side round lookup,
 * identity from context, counts-only results.
 */
import fs from 'fs';
import path from 'path';
import { simulatedTeammates } from '../dev/simulatedTeammates';
import { devAddSimulatedPlayers, devSimulateAnswers, devAnswerAs } from './index';

jest.mock('../services/roundService', () => ({ roundService: {}, MAX_PLAYERS: 5 }));
jest.mock('../services/riskPreview', () => ({ getRiskPreview: jest.fn() }));
jest.mock('../dev/simulatedTeammates', () => ({
  simulatedTeammates: {
    resolveActiveLiveRoundId: jest.fn(),
    addSimulatedPlayers: jest.fn(),
    simulateAnswers: jest.fn(),
    answerAs: jest.fn(),
  },
}));

const devContext = {
  accountId: 'pm-1',
  environmentType: 'DEVELOPMENT',
  extension: { issue: { key: 'KAN-1' } },
};

const originalFlag = process.env.SYMMETRY_DEV_TOOLS;
afterEach(() => {
  if (originalFlag === undefined) delete process.env.SYMMETRY_DEV_TOOLS;
  else process.env.SYMMETRY_DEV_TOOLS = originalFlag;
});
beforeEach(() => {
  jest.clearAllMocks();
  simulatedTeammates.resolveActiveLiveRoundId.mockResolvedValue('r-live');
});

describe.each([
  ['devAddSimulatedPlayers', devAddSimulatedPlayers],
  ['devSimulateAnswers', devSimulateAnswers],
  ['devAnswerAs', devAnswerAs],
])('%s gate off', (_name, resolverFn) => {
  test('returns a generic FORBIDDEN and calls nothing', async () => {
    delete process.env.SYMMETRY_DEV_TOOLS;
    const result = await resolverFn({ context: devContext, payload: { role: 'DEV' } });
    expect(result).toEqual({ error: { code: 'FORBIDDEN', message: 'This action is not available.' } });
    expect(simulatedTeammates.resolveActiveLiveRoundId).not.toHaveBeenCalled();
    expect(simulatedTeammates.addSimulatedPlayers).not.toHaveBeenCalled();
    expect(simulatedTeammates.simulateAnswers).not.toHaveBeenCalled();
    expect(simulatedTeammates.answerAs).not.toHaveBeenCalled();
  });

  test('PRODUCTION is blocked even with the flag set', async () => {
    process.env.SYMMETRY_DEV_TOOLS = 'true';
    const result = await resolverFn({ context: { ...devContext, environmentType: 'PRODUCTION' }, payload: {} });
    expect(result.error.code).toBe('FORBIDDEN');
    expect(simulatedTeammates.resolveActiveLiveRoundId).not.toHaveBeenCalled();
  });
});

describe('gate on', () => {
  beforeEach(() => {
    process.env.SYMMETRY_DEV_TOOLS = 'true';
  });

  test('devAddSimulatedPlayers uses the server-side round and context identity', async () => {
    simulatedTeammates.addSimulatedPlayers.mockResolvedValue({ added: 1 });
    const result = await devAddSimulatedPlayers({
      context: devContext,
      payload: { roles: ['AI'], roundId: 'evil', accountId: 'evil' },
    });
    expect(result).toEqual({ added: 1 });
    expect(simulatedTeammates.resolveActiveLiveRoundId).toHaveBeenCalledWith('KAN-1');
    expect(simulatedTeammates.addSimulatedPlayers).toHaveBeenCalledWith({ roundId: 'r-live', accountId: 'pm-1', roles: ['AI'] });
  });

  test('devSimulateAnswers returns the counts from the service', async () => {
    simulatedTeammates.simulateAnswers.mockResolvedValue({ written: 4, remainingPlayers: 0 });
    await expect(devSimulateAnswers({ context: devContext, payload: { roundId: 'evil' } })).resolves.toEqual({
      written: 4,
      remainingPlayers: 0,
    });
    expect(simulatedTeammates.simulateAnswers).toHaveBeenCalledWith({ roundId: 'r-live', accountId: 'pm-1' });
  });

  test('devAnswerAs passes role, question and text only (no player id)', async () => {
    simulatedTeammates.answerAs.mockResolvedValue({ written: 1, remainingPlayers: 1 });
    await devAnswerAs({
      context: devContext,
      payload: { role: 'QA', questionId: 'q1', text: 'hi', playerId: 'evil', roundId: 'evil' },
    });
    expect(simulatedTeammates.answerAs).toHaveBeenCalledWith({
      roundId: 'r-live',
      accountId: 'pm-1',
      role: 'QA',
      questionId: 'q1',
      text: 'hi',
    });
  });

  test('service errors are mapped to { error }', async () => {
    simulatedTeammates.simulateAnswers.mockRejectedValue(Object.assign(new Error('boom'), { code: 'INVALID_STATE' }));
    const result = await devSimulateAnswers({ context: devContext, payload: {} });
    expect(result.error).toBeDefined();
  });
});

test('the MCP tools module does not reach the dev code', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');
  expect(source).not.toMatch(/dev\/|resolvers\//);
});
