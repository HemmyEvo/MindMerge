import { SCRIPTED_QUESTIONS } from './scriptedQuestions.js';
import { comparisonFor, draftsFor } from './fixtures.js';
import { validateComparison } from '../ai/tasks/answerComparison.js';
import { EXAMPLES_SCHEMA } from '../ai/tasks/exampleDrafter.js';
import { validateAgainstSchema } from '../ai/schemaValidator.js';

// Viewer first, then the 3 simulated players (PM, DEV, QA).
const players = [{ id: 'p-you' }, { id: 'p-pm' }, { id: 'p-dev' }, { id: 'p-qa' }];
const LABELS = ['A', 'B', 'C', 'D'];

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

  test('default (first) picks cover AGREED, DIFFERENT and UNCLEAR', () => {
    const verdicts = new Set(
      SCRIPTED_QUESTIONS.map((q) => comparisonFor(q.id, q.picks[0].pickKey, players, 'r1').verdict),
    );
    expect(verdicts.has('AGREED')).toBe(true);
    expect(verdicts.has('DIFFERENT')).toBe(true);
    expect(verdicts.has('UNCLEAR')).toBe(true);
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
  // Documented number of distinct meanings among PM, DEV and QA per question.
  const EXPECTED_SIM_GROUPS = { q1: 1, q2: 3, q3: 3, q4: 1 };

  for (const [qid, expected] of Object.entries(EXPECTED_SIM_GROUPS)) {
    test(`${qid} has ${expected} simulated group(s)`, () => {
      const q = SCRIPTED_QUESTIONS.find((x) => x.id === qid);
      const rec = comparisonFor(qid, q.picks[0].pickKey, players, 'r1');
      const simGroups = rec.groups.filter((g) => g.labels.some((l) => ['B', 'C', 'D'].includes(l)));
      expect(simGroups).toHaveLength(expected);
    });
  }

  test('q1 and q4: PM, DEV and QA share one group', () => {
    for (const qid of ['q1', 'q4']) {
      const q = SCRIPTED_QUESTIONS.find((x) => x.id === qid);
      const rec = comparisonFor(qid, q.picks[0].pickKey, players, 'r1');
      const g = rec.groups.find((x) => x.labels.includes('B'));
      expect(g.labels).toEqual(expect.arrayContaining(['B', 'C', 'D']));
    }
  });

  test('q2 and q3: a viewer pick joins the simulated player with the same meaning', () => {
    // B = PM, C = DEV, D = QA.
    const same = {
      q2: { replace: 'B', stack: 'C', block: 'D' },
      q3: { 'remove-code': 'B', 'not-sure': 'C' },
    };
    for (const [qid, picks] of Object.entries(same)) {
      for (const [pickKey, label] of Object.entries(picks)) {
        const rec = comparisonFor(qid, pickKey, players, 'r1');
        expect(rec.groups.find((g) => g.labels.includes('A')).labels).toContain(label);
      }
    }
  });
});
