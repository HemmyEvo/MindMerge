import { checklistQuestions } from './checklistQuestions';
import { QUESTION_SCHEMA, MIN_QUESTIONS, MAX_QUESTIONS, collectSourceRefs } from '../ai/tasks/questionWriter';
import { validateAgainstSchema } from '../ai/schemaValidator';

const context = {
  story: { key: 'SYM-1', source_ref: 'SYM-1', summary: 'Pay', acceptanceCriteria: '- User can pay\n- Receipt sent' },
  pages: [],
  pastBugs: [{ key: 'SYM-9', source_ref: 'SYM-9' }],
};

describe('checklistQuestions', () => {
  test('is deterministic and shaped as CHECKLIST questions with 3 options each', () => {
    const risk = { level: 'LOW', flags: [] };
    const a = checklistQuestions(context, risk);
    expect(a).toEqual(checklistQuestions(context, risk));
    a.forEach((q) => {
      expect(q.origin).toBe('CHECKLIST');
      expect(q.text.startsWith('What happens if')).toBe(true);
      expect(q.source_refs).toContain('SYM-1');
      expect(Array.isArray(q.options)).toBe(true);
      expect(q.options).toHaveLength(3);
      q.options.forEach((opt) => expect(typeof opt).toBe('string'));
    });
    // Exactly 3 questions; when a risk-driven extra exists it goes first.
    expect(a).toHaveLength(3);
    expect(a[0].text).toContain('User can pay');
  });

  test('missing acceptance criteria adds the specific question first and output fits the AI schema', () => {
    const out = checklistQuestions(
      { ...context, story: { key: 'SYM-1', source_ref: 'SYM-1' } },
      { level: 'MEDIUM', flags: [{ code: 'MISSING_ACCEPTANCE_CRITERIA', detail: {} }] },
    );
    expect(out.length).toBeGreaterThanOrEqual(MIN_QUESTIONS);
    expect(out.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    expect(out).toHaveLength(3);
    expect(out[0].text).toContain('no acceptance criteria');
    // Strip `origin` (not part of the model schema) before validating.
    const result = validateAgainstSchema(QUESTION_SCHEMA, {
      questions: out.map(({ origin, ...rest }) => rest), // eslint-disable-line no-unused-vars
    });
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  test('only cites bug keys that exist in the context', () => {
    const risk = { level: 'MEDIUM', flags: [{ code: 'PAST_BUGS_IN_COMPONENT', detail: { bugKeys: ['SYM-9', 'FAKE-1'] } }] };
    const out = checklistQuestions(context, risk);
    expect(out[0].source_refs).toEqual(['SYM-1', 'SYM-9']);
    const allowed = collectSourceRefs(context);
    out.forEach((q) => q.source_refs.forEach((ref) => expect(allowed.has(ref)).toBe(true)));
  });

  test('returns [] when the context has nothing to cite', () => {
    expect(checklistQuestions({}, null)).toEqual([]);
  });
});
