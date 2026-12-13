import { SCRIPTED_QUESTIONS } from './scriptedQuestions.js';
import { comparisonFor, draftsFor } from './fixtures.js';
import { validateComparison } from '../ai/tasks/answerComparison.js';
import { EXAMPLES_SCHEMA } from '../ai/tasks/exampleDrafter.js';
import { validateAgainstSchema } from '../ai/schemaValidator.js';

// Viewer first, then the 4 simulated players (PM, DEV, QA, AI).
const players = [{ id: 'p-you' }, { id: 'p-pm' }, { id: 'p-dev' }, { id: 'p-qa' }, { id: 'p-ai' }];
const LABELS = ['A', 'B', 'C', 'D', 'E'];

describe('judge fixtures match the AI schemas', () => {
  for (const q of SCRIPTED_QUESTIONS) {
    for (const pick of q.picks) {
      test(`${q.id}/${pick.pickKey} passes validateComparison`, () => {
        const rec = comparisonFor(q.id, pick.pickKey, players, 'r1');
        const result = validateComparison(
          { verdict: rec.verdict, groups: rec.groups, reason: rec.reason },
          LABELS,
        );
        expect(result.errors).toEqual([]);
        expect(result.valid).toBe(true);
      });
    }
  }

  test('default (first) picks cover AGREED and DIFFERENT', () => {
    const verdicts = new Set(
      SCRIPTED_QUESTIONS.map((q) => comparisonFor(q.id, q.picks[0].pickKey, players, 'r1').verdict),
    );
    expect(verdicts.has('AGREED')).toBe(true);
    expect(verdicts.has('DIFFERENT')).toBe(true);
  });

  test('drafts pass EXAMPLES_SCHEMA after mapping to question_id', () => {
    const drafts = draftsFor(SCRIPTED_QUESTIONS.map((q) => q.id));
    const examples = drafts.map((d) => ({
      question_id: d.questionId,
      given: d.given,
      when: d.when,
      then: d.then,
    }));
    const result = validateAgainstSchema(EXAMPLES_SCHEMA, { examples });
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });
});

describe('judge fixtures agree with the simulated answers', () => {
  // Documented number of distinct meanings among PM, DEV, QA and AI per question.
  const EXPECTED_SIM_GROUPS = { q1: 3, q2: 3, q3: 3, q4: 1, q5: 3 };

  for (const [qid, expected] of Object.entries(EXPECTED_SIM_GROUPS)) {
    test(`${qid} has ${expected} simulated group(s)`, () => {
      const q = SCRIPTED_QUESTIONS.find((x) => x.id === qid);
      const rec = comparisonFor(qid, q.picks[0].pickKey, players, 'r1');
      const simGroups = rec.groups.filter((g) => g.labels.some((l) => ['B', 'C', 'D', 'E'].includes(l)));
      expect(simGroups).toHaveLength(expected);
    });
  }

  test('q4: PM, DEV, QA and AI share one group', () => {
    const q = SCRIPTED_QUESTIONS.find((x) => x.id === 'q4');
    const rec = comparisonFor('q4', q.picks[0].pickKey, players, 'r1');
    const g = rec.groups.find((x) => x.labels.includes('B'));
    expect(g.labels).toEqual(expect.arrayContaining(['B', 'C', 'D', 'E']));
  });
});
