import { SCRIPTED_QUESTIONS } from './scriptedQuestions.js';
import { comparisonFor, draftsFor } from './fixtures.js';

// Viewer first, then the 3 simulated players.
const players = [{ id: 'p-you' }, { id: 'p-pm' }, { id: 'p-dev' }, { id: 'p-qa' }];

describe('judge fixtures (basic)', () => {
  for (const q of SCRIPTED_QUESTIONS) {
    for (const pick of q.picks) {
      test(`${q.id}/${pick.pickKey} uses labels A-D exactly once`, () => {
        const rec = comparisonFor(q.id, pick.pickKey, players, 'r1');
        const used = rec.groups.flatMap((g) => g.labels).sort();
        expect(used).toEqual(['A', 'B', 'C', 'D']);
        expect(rec.labelMap).toEqual({ A: 'p-you', B: 'p-pm', C: 'p-dev', D: 'p-qa' });
        expect(rec.roundId).toBe('r1');
        expect(rec.fallback).toBe(false);
      });
    }
  }

  test('verdicts per question', () => {
    expect(comparisonFor('q1', 'reject', players, 'r').verdict).toBe('AGREED');
    expect(comparisonFor('q2', 'stack', players, 'r').verdict).toBe('DIFFERENT');
    expect(comparisonFor('q3', 'not-sure', players, 'r').verdict).toBe('UNCLEAR');
    expect(comparisonFor('q4', 'exclude-sale', players, 'r').verdict).toBe('AGREED');
    expect(comparisonFor('q4', 'stack-sale', players, 'r').verdict).toBe('DIFFERENT');
  });

  test('drafts exist for q1-q4', () => {
    const drafts = draftsFor(['q1', 'q2', 'q3', 'q4']);
    for (const id of ['q1', 'q2', 'q3', 'q4']) {
      const n = drafts.filter((d) => d.questionId === id).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(2);
    }
    expect(drafts.every((d) => d.origin === 'TEMPLATE')).toBe(true);
  });
});
