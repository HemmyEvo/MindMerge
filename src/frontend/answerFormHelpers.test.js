import {
  CUSTOM_ANSWER_CHOICE,
  CUSTOM_ANSWER_LABEL,
  buildInitialChoices,
  buildInitialDrafts,
  buildInitialTexts,
  buildSubmitPayload,
  changedQuestionIds,
  describeValidation,
  formatRemaining,
  questionOptions,
  selectAnswerChoice,
  sortQuestions,
  sourceRefLabel,
  validateAnswers,
} from './answerFormHelpers';

const qs = [
  { id: 'q2', position: 2 },
  { id: 'q1', position: 1 },
];

describe('answerFormHelpers', () => {
  test('buildSubmitPayload includes roundId and trimmed text, no playerRole for one role', () => {
    const p = buildSubmitPayload({ roundId: 'r1', questionId: 'q1', text: '  hi  ', playerRole: 'DEV', needsRole: false });
    expect(p).toEqual({ roundId: 'r1', questionId: 'q1', text: 'hi' });
  });

  test('buildSubmitPayload adds playerRole only when needsRole', () => {
    const p = buildSubmitPayload({ roundId: 'r1', questionId: 'q1', text: 'x', playerRole: 'QA', needsRole: true });
    expect(p.playerRole).toBe('QA');
    expect(p.roundId).toBe('r1');
  });

  test('buildSubmitPayload never includes identity fields', () => {
    for (const needsRole of [true, false]) {
      const p = buildSubmitPayload({ roundId: 'r1', questionId: 'q1', text: 'x', playerRole: 'QA', needsRole });
      for (const key of ['accountId', 'pmAccountId', 'actorAccountId']) {
        expect(p).not.toHaveProperty(key);
      }
    }
  });

  test('sortQuestions orders by position without mutating', () => {
    expect(sortQuestions(qs).map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(qs[0].id).toBe('q2');
  });

  test('buildInitialTexts prefills own answers and filters by player', () => {
    const answers = [
      { questionId: 'q1', playerId: 'p1', text: 'mine' },
      { questionId: 'q2', playerId: 'p2', text: 'other role' },
    ];
    expect(buildInitialTexts(qs, answers)).toEqual({ q1: 'mine', q2: 'other role' });
    expect(buildInitialTexts(qs, answers, 'p1')).toEqual({ q1: 'mine', q2: '' });
  });

  test('validateAnswers flags empty, whitespace and too-long answers', () => {
    const v = validateAnswers(qs, { q1: '   ', q2: 'x'.repeat(11) }, 10);
    expect(v).toEqual({ valid: false, empty: ['q1'], tooLong: ['q2'] });
    expect(validateAnswers(qs, { q1: 'a', q2: 'b' }).valid).toBe(true);
    expect(describeValidation(v)).toMatch(/every question/);
    expect(describeValidation({ valid: true, empty: [], tooLong: [] })).toBeNull();
  });

  test('changedQuestionIds returns only new or edited non-empty answers', () => {
    const ids = changedQuestionIds(qs, { q1: 'a', q2: 'b ' }, { q1: 'a', q2: 'old' });
    expect(ids).toEqual(['q2']);
  });

  test('formatRemaining formats and handles edge cases', () => {
    const now = Date.parse('2024-01-01T00:00:00Z');
    expect(formatRemaining(null, now)).toBeNull();
    expect(formatRemaining('nope', now)).toBeNull();
    expect(formatRemaining('2023-12-31T23:59:00Z', now)).toBe('Time is up');
    expect(formatRemaining('2024-01-01T00:00:45Z', now)).toBe('45s left');
    expect(formatRemaining('2024-01-01T00:12:05Z', now)).toBe('12m 05s left');
    expect(formatRemaining('2024-01-01T02:03:00Z', now)).toBe('2h 03m left');
  });

  test('sourceRefLabel handles strings and objects', () => {
    expect(sourceRefLabel('KAN-1')).toBe('KAN-1');
    expect(sourceRefLabel({ title: 'Spec' })).toBe('Spec');
    expect(sourceRefLabel(null)).toBe('');
  });

  test('questionOptions trims non-empty strings and returns [] when absent', () => {
    expect(questionOptions({ options: ['  Opt A  ', '', '   ', null, 'Opt B'] })).toEqual(['Opt A', 'Opt B']);
    expect(questionOptions({ options: [] })).toEqual([]);
    expect(questionOptions({})).toEqual([]);
    expect(questionOptions(null)).toEqual([]);
  });

  test('buildInitialChoices selects matching option, custom for other text, or blank', () => {
    const questions = [
      { id: 'q1', options: ['A', 'B', 'C'] },
      { id: 'q2', options: ['A', 'B', 'C'] },
      { id: 'q3', options: ['A', 'B', 'C'] },
      { id: 'q4', options: [] },
    ];
    const choices = buildInitialChoices(questions, {
      q1: 'B',
      q2: 'My custom answer',
      q3: '',
      q4: '',
    });
    expect(choices).toEqual({
      q1: '1',
      q2: CUSTOM_ANSWER_CHOICE,
      q3: '',
      q4: CUSTOM_ANSWER_CHOICE,
    });
    expect(CUSTOM_ANSWER_LABEL).toBe('Write your own answer');
  });

  test('selectAnswerChoice switches between option text and custom draft', () => {
    const q = { id: 'q1', options: ['Opt 1', 'Opt 2', 'Opt 3'] };
    const s1 = selectAnswerChoice({
      texts: { q1: '' },
      choices: { q1: '' },
      drafts: { q1: 'my draft' },
      question: q,
      value: '2',
    });
    expect(s1).toEqual({ texts: { q1: 'Opt 3' }, choices: { q1: '2' } });

    const s2 = selectAnswerChoice({
      texts: s1.texts,
      choices: s1.choices,
      drafts: { q1: 'my draft' },
      question: q,
      value: CUSTOM_ANSWER_CHOICE,
    });
    expect(s2).toEqual({ texts: { q1: 'my draft' }, choices: { q1: CUSTOM_ANSWER_CHOICE } });
  });

  test('buildInitialDrafts preserves saved custom answers only', () => {
    const questions = [{ id: 'q1' }, { id: 'q2' }];
    expect(
      buildInitialDrafts(questions, { q1: 'Opt 1', q2: 'Custom' }, { q1: '0', q2: CUSTOM_ANSWER_CHOICE }),
    ).toEqual({ q2: 'Custom' });
  });
});
