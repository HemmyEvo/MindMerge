/**
 * Blindness for comparison results (R-CE-2.1).
 *
 * Until the round is REVEALED / RESOLVING / DONE, getRoundState must return
 * no `comparisons` key, no other player's answer, and must not even read
 * comparisons from storage. The server-only `labelMap` never leaves the server.
 */
import { createRoundService } from './roundService';
import { redactRoundForViewer } from './privacy';

const NOW = '2024-01-01T12:00:00.000Z';
const FUTURE = '2024-01-01T13:00:00.000Z';

const HIDDEN = ['DRAFT', 'OPEN', 'CLOSED'];
const SHOWN = ['REVEALED', 'RESOLVING', 'DONE'];

// Distinctive values so a leak is easy to spot in the serialized response.
const PLAYERS = [
  { id: 'p-pm', accountId: 'acct-pm', role: 'PM', done: true },
  { id: 'p-dev', accountId: 'acct-dev', role: 'DEV', done: true },
  { id: 'p-sim', accountId: null, role: 'QA', done: true, simulated: true },
];

const STORED_COMPARISON = {
  id: 'r1:q1',
  roundId: 'r1',
  questionId: 'q1',
  aiVerdict: 'DIFFERENT',
  verdict: 'DIFFERENT',
  reason: 'Outcomes differ',
  groups: [
    { outcome: 'Reject', labels: ['A'] },
    { outcome: 'Accept', labels: ['B', 'C'] },
  ],
  labelMap: { A: 'p-dev', B: 'p-pm', C: 'p-sim' },
  overriddenBy: null,
  templateVersion: 'v1',
  fallback: false,
  sandbox: false,
};

const answer = (playerId, text) => ({
  id: `${playerId}:q1`,
  roundId: 'r1',
  questionId: 'q1',
  playerId,
  text,
  submittedAt: NOW,
});

function setup(status, mode = 'LIVE') {
  const listComparisons = jest.fn(async () => [{ ...STORED_COMPARISON }]);
  const repo = {
    getRound: async () => ({ id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'acct-pm', timerEndsAt: FUTURE }),
    saveRound: async (r) => r,
    getPlayers: async () => PLAYERS,
    getQuestions: async () => [{ id: 'q1', position: 1, text: 'What if?' }],
    getAnswers: async () => [
      answer('p-pm', 'PM-SECRET-TEXT'),
      answer('p-dev', 'DEV-SECRET-TEXT'),
      answer('p-sim', 'SIM-SECRET-TEXT'),
    ],
    getActiveRoundId: async () => 'r1',
    listComparisons,
    listExamples: async () => [],
    listDecisions: async () => [],
  };
  const service = createRoundService({
    repo,
    enqueue: jest.fn(async () => 'job'),
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  });
  return { service, listComparisons };
}

describe.each(['LIVE', 'JUDGE'])('getRoundState comparison blindness (%s rounds)', (mode) => {
  describe.each(['acct-pm', 'acct-dev'])('viewer %s', (viewer) => {
    test.each(HIDDEN)('%s: no comparisons key, no foreign answers, no storage read', async (status) => {
      const { service, listComparisons } = setup(status, mode);
      const result = await service.getRoundState({ roundId: 'r1', accountId: viewer });
      const json = JSON.stringify(result);

      expect(result).not.toHaveProperty('comparisons');
      expect(listComparisons).not.toHaveBeenCalled();
      expect(json).not.toContain('labelMap');
      expect(json).not.toContain('Outcomes differ');
      // Simulated teammate answers are foreign to every real viewer.
      expect(json).not.toContain('SIM-SECRET-TEXT');
      const foreign = viewer === 'acct-pm' ? 'DEV-SECRET-TEXT' : 'PM-SECRET-TEXT';
      expect(json).not.toContain(foreign);
      expect(result.answersRevealed).toBe(false);
    });

    test.each(SHOWN)('%s: comparisons and all answers, never labelMap', async (status) => {
      const { service, listComparisons } = setup(status, mode);
      const result = await service.getRoundState({ roundId: 'r1', accountId: viewer });
      const json = JSON.stringify(result);

      expect(listComparisons).toHaveBeenCalledTimes(1);
      expect(result.comparisons).toHaveLength(1);
      expect(result.comparisons[0]).toMatchObject({ id: 'r1:q1', verdict: 'DIFFERENT', reason: 'Outcomes differ' });
      expect(result.answersRevealed).toBe(true);
      expect(result.answers.map((a) => a.text).sort()).toEqual(
        ['DEV-SECRET-TEXT', 'PM-SECRET-TEXT', 'SIM-SECRET-TEXT']
      );
      expect(json).not.toContain('labelMap');
      expect(json).not.toContain('sandbox');
      // After reveal, account ids appear ONLY inside `reveal` (for <User>,
      // R-CE-2.3); never in players[], answers[] or comparisons[].
      const { reveal, ...withoutReveal } = result;
      expect(reveal).toBeDefined();
      expect(JSON.stringify(withoutReveal)).not.toContain('acct-dev');
      expect(JSON.stringify(reveal)).toContain('acct-dev');
      expect(JSON.stringify(result.comparisons)).not.toContain('p-dev');
      expect(JSON.stringify(result.comparisons)).not.toContain('p-pm');
      expect(JSON.stringify(result.comparisons)).not.toContain('p-sim');
    });
  });

  test.each([...HIDDEN, ...SHOWN])('%s: a non-invited user is FORBIDDEN', async (status) => {
    const { service, listComparisons } = setup(status, mode);
    await expect(service.getRoundState({ roundId: 'r1', accountId: 'outsider' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(listComparisons).not.toHaveBeenCalled();
  });
});

describe('redactRoundForViewer comparisons', () => {
  test.each(HIDDEN)('%s: key absent even when comparisons are passed in', (status) => {
    const out = redactRoundForViewer({ id: 'r1', status }, [], 'acct-pm', PLAYERS, [STORED_COMPARISON]);
    expect(out).not.toHaveProperty('comparisons');
    expect(JSON.stringify(out)).not.toContain('labelMap');
  });

  test.each(SHOWN)('%s: comparisons pass through toClientComparison (allow-list)', (status) => {
    const withExtra = { ...STORED_COMPARISON, futureServerField: 'internal-only' };
    const out = redactRoundForViewer({ id: 'r1', status }, [], 'acct-pm', PLAYERS, [withExtra]);
    expect(out.comparisons).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain('labelMap');
    expect(JSON.stringify(out)).not.toContain('internal-only');
  });

  test('revealed with no comparisons yet gives an empty list', () => {
    expect(redactRoundForViewer({ id: 'r1', status: 'REVEALED' }, [], 'acct-pm', PLAYERS).comparisons).toEqual([]);
  });
});
