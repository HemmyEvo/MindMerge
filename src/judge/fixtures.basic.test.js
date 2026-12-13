import { SCRIPTED_QUESTIONS } from './scriptedQuestions.js';
import { comparisonFor, draftsFor } from './fixtures.js';

// Viewer first, then the 4 simulated players (PM, DEV, QA, AI).
const players = [{ id: 'p-you' }, { id: 'p-pm' }, { id: 'p-dev' }, { id: 'p-qa' }, { id: 'p-ai' }];

describe('judge fixtures (basic)', () => {
  for (const q of SCRIPTED_QUESTIONS) {
    for (const pick of q.picks) {
      test(`${q.id}/${pick.pickKey} uses labels A-E exactly once`, () => {
        const rec = comparisonFor(q.id, pick.pickKey, players, 'r1');
        const used = rec.groups.flatMap((g) => g.labels).sort();
        expect(used).toEqual(['A', 'B', 'C', 'D', 'E']);
        expect(rec.labelMap).toEqual({
          A: 'p-you',
          B: 'p-pm',
          C: 'p-dev',
          D: 'p-qa',
          E: 'p-ai',
        });
        expect(rec.roundId).toBe('r1');
        expect(rec.fallback).toBe(false);
      });
    }
  }

  test('verdicts per question', () => {
    expect(comparisonFor('q1', 'keep-no-refund', players, 'r').verdict).toBe('DIFFERENT');
    expect(comparisonFor('q2', 'show-pending', players, 'r').verdict).toBe('DIFFERENT');
    expect(comparisonFor('q3', 'recovery-period', players, 'r').verdict).toBe('DIFFERENT');
    expect(comparisonFor('q4', 'restore-same', players, 'r').verdict).toBe('AGREED');
    expect(comparisonFor('q4', 'new-subscription', players, 'r').verdict).toBe('DIFFERENT');
    expect(comparisonFor('q5', 'keep-until-end', players, 'r').verdict).toBe('DIFFERENT');
  });

  test('drafts exist for q1-q5', () => {
    const drafts = draftsFor(['q1', 'q2', 'q3', 'q4', 'q5']);
    for (const id of ['q1', 'q2', 'q3', 'q4', 'q5']) {
      const n = drafts.filter((d) => d.questionId === id).length;
      expect(n).toBe(1);
    }
    expect(drafts.every((d) => d.origin === 'TEMPLATE')).toBe(true);
  });
});
