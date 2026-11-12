/**
 * getRoundState dev-tools flags (R-RE-7.2, 7.5, 7.13): `devTools` is true only
 * when the gate passes AND the viewer is the PM AND the round is LIVE.
 */
import { roundService } from '../services/roundService';
import { getRoundState } from './index';

jest.mock('../services/roundService', () => ({
  roundService: { getRoundState: jest.fn() },
}));

const ORIGINAL = process.env.SYMMETRY_DEV_TOOLS;
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.SYMMETRY_DEV_TOOLS;
  else process.env.SYMMETRY_DEV_TOOLS = ORIGINAL;
});
beforeEach(() => jest.clearAllMocks());

const ctx = (environmentType) => ({
  accountId: 'u1',
  environmentType,
  extension: { issue: { key: 'KAN-7' } },
});

const state = ({ isPm, mode = 'LIVE', players = [] }) => ({
  round: { id: 'r1', mode, status: 'OPEN' },
  isPm,
  players,
});

async function flags({ gate, env = 'DEVELOPMENT', isPm, mode, players }) {
  if (gate) process.env.SYMMETRY_DEV_TOOLS = 'true';
  else delete process.env.SYMMETRY_DEV_TOOLS;
  roundService.getRoundState.mockResolvedValue(state({ isPm, mode, players }));
  return getRoundState({ context: ctx(env), payload: {} });
}

describe('getRoundState devTools flag', () => {
  test.each([
    // gate, env, isPm, mode, expected
    [true, 'DEVELOPMENT', true, 'LIVE', true],
    [true, 'DEVELOPMENT', false, 'LIVE', false],
    [true, 'DEVELOPMENT', true, 'JUDGE', false],
    [false, 'DEVELOPMENT', true, 'LIVE', false],
    [true, 'PRODUCTION', true, 'LIVE', false],
  ])('gate=%p env=%s isPm=%p mode=%s -> %p', async (gate, env, isPm, mode, expected) => {
    const result = await flags({ gate, env, isPm, mode });
    expect(result.devTools).toBe(expected);
  });

  test('no-round state has devTools false', async () => {
    process.env.SYMMETRY_DEV_TOOLS = 'true';
    roundService.getRoundState.mockResolvedValue({ round: null, canStart: true });
    const result = await getRoundState({ context: ctx('DEVELOPMENT'), payload: {} });
    expect(result).toMatchObject({ round: null, devTools: false, hasSimulatedPlayers: false });
  });

  test('hasSimulatedPlayers reflects the players simulated flags', async () => {
    const withSim = await flags({ gate: false, isPm: true, players: [{ role: 'PM' }, { role: 'DEV', simulated: true }] });
    const without = await flags({ gate: false, isPm: true, players: [{ role: 'PM' }] });
    expect(withSim.hasSimulatedPlayers).toBe(true);
    expect(without.hasSimulatedPlayers).toBe(false);
  });
});
