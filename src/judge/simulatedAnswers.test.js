import { SIMULATED_PLAYERS, SIMULATED_ANSWERS, buildSimulatedPlayers } from './simulatedAnswers';
import { SCRIPTED_QUESTIONS } from './scriptedQuestions';
import { MAX_ANSWER_LENGTH } from '../services/roundService';

describe('simulated answers', () => {
  const roles = SIMULATED_PLAYERS.map((p) => p.role);

  test('there are four players with sim: account ids', () => {
    expect(roles).toEqual(['PM', 'DEV', 'QA', 'AI']);
    expect(SIMULATED_PLAYERS.map((p) => p.accountId)).toEqual(['sim:PM', 'sim:DEV', 'sim:QA', 'sim:AI']);
    expect(SIMULATED_PLAYERS.map((p) => p.displayLabel)).toEqual([
      'Sarah (PM)',
      'James (developer)',
      'Olivia (QA)',
      'AI coding agent',
    ]);
  });

  test('every scripted question has a valid answer for each role', () => {
    for (const q of SCRIPTED_QUESTIONS) {
      for (const role of roles) {
        const text = SIMULATED_ANSWERS[q.id] && SIMULATED_ANSWERS[q.id][role];
        expect(typeof text).toBe('string');
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text.length).toBeLessThan(MAX_ANSWER_LENGTH);
      }
    }
  });

  test('player rows have unique ids and the stored shape', () => {
    const rows = buildSimulatedPlayers('judge:acc-1');
    expect(new Set(rows.map((r) => r.id)).size).toBe(4);
    for (const row of rows) {
      expect(row).toMatchObject({ done: true, simulated: true });
      expect(row.id).toContain('judge:acc-1');
    }
  });
});
