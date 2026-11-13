/**
 * Tests for the resolution screen helpers (comparison-engine task 5.6).
 */
import * as clientLimits from './constants';
import { MAX_ANSWER_LENGTH as SERVER_MAX_ANSWER_LENGTH } from '../services/roundService';
import {
  MAX_GIVEN_LENGTH,
  MAX_WHEN_LENGTH,
  MAX_THEN_LENGTH,
  MAX_EXAMPLES,
} from '../ai/tasks/exampleDrafter';
import {
  CUSTOM_CHOICE,
  answerOptions,
  buildDecisions,
  canAddExample,
  counterText,
  draftingMode,
  examplesFor,
  initialForm,
  isExampleChanged,
  originLabel,
  resolutionControls,
  showTemplateNotice,
  validateDecisions,
  validateExampleDraft,
  validationMessage,
} from './resolutionHelpers';

const questions = [
  { id: 'q1', position: 1, text: 'First?' },
  { id: 'q2', position: 2, text: 'Second?' },
];
const base = {
  round: { status: 'RESOLVING' },
  isPm: true,
  questions,
  players: [
    { playerId: 'p1', role: 'PM' },
    { playerId: 'p2', role: 'DEV' },
  ],
  answers: [
    { id: 'p1:q1', questionId: 'q1', playerId: 'p1', text: 'Reject it' },
    { id: 'p2:q1', questionId: 'q1', playerId: 'p2', text: 'Accept it' },
    { id: 'p1:q2', questionId: 'q2', playerId: 'p1', text: 'Retry' },
  ],
  drafting: { state: 'READY', origin: 'AI' },
};

describe('limits mirror the server', () => {
  test('answer and example limits are equal to the server values', () => {
    expect(clientLimits.MAX_ANSWER_LENGTH).toBe(SERVER_MAX_ANSWER_LENGTH);
    expect(clientLimits.MAX_GIVEN_LENGTH).toBe(MAX_GIVEN_LENGTH);
    expect(clientLimits.MAX_WHEN_LENGTH).toBe(MAX_WHEN_LENGTH);
    expect(clientLimits.MAX_THEN_LENGTH).toBe(MAX_THEN_LENGTH);
    expect(clientLimits.MAX_EXAMPLES).toBe(MAX_EXAMPLES);
  });
});

describe('answerOptions', () => {
  test('lists only that question answers with the role, then "Write my own"', () => {
    const options = answerOptions(base, 'q1');
    expect(options.map((o) => o.value)).toEqual(['p1:q1', 'p2:q1', CUSTOM_CHOICE]);
    expect(options[0].label).toMatch(/Reject it$/);
    expect(options[1].label).toMatch(/^.*Accept it$/);
    expect(options[1].label).toMatch(/:/);
    expect(options[2].label).toBe('Write my own');
  });

  test('skips empty answers and cuts very long labels', () => {
    const state = {
      ...base,
      answers: [
        { id: 'a', questionId: 'q1', playerId: 'p1', text: '   ' },
        { id: 'b', questionId: 'q1', playerId: 'unknown', text: 'x'.repeat(900) },
      ],
    };
    const options = answerOptions(state, 'q1');
    expect(options).toHaveLength(2);
    expect(options[0].label.length).toBe(300);
    expect(options[0].label.endsWith('...')).toBe(true);
  });
});

describe('initialForm', () => {
  test('pre-fills from saved decisions (answer, own text, nothing)', () => {
    const form = initialForm({
      ...base,
      decisions: [{ questionId: 'q1', chosenAnswerId: 'p2:q1', customText: 'Accept it' }],
    });
    expect(form.q1).toEqual({ choice: 'p2:q1', customText: '' });
    expect(form.q2).toEqual({ choice: '', customText: '' });

    const own = initialForm({ ...base, decisions: [{ questionId: 'q2', chosenAnswerId: null, customText: 'Mine' }] });
    expect(own.q2).toEqual({ choice: CUSTOM_CHOICE, customText: 'Mine' });
  });

  test('a saved answer id that no longer exists falls back to its text as own text', () => {
    const form = initialForm({ ...base, decisions: [{ questionId: 'q1', chosenAnswerId: 'gone', customText: 'old' }] });
    expect(form.q1).toEqual({ choice: CUSTOM_CHOICE, customText: 'old' });
  });
});

describe('validateDecisions / buildDecisions', () => {
  test('requires a decision per question', () => {
    const v = validateDecisions(questions, { q1: { choice: 'p1:q1', customText: '' }, q2: { choice: '', customText: '' } });
    expect(v).toMatchObject({ valid: false, missing: ['q2'] });
    expect(validationMessage(v)).toMatch(/every question/);
  });

  test('own text must be non-empty and within the limit', () => {
    const form = { q1: { choice: CUSTOM_CHOICE, customText: '  ' }, q2: { choice: CUSTOM_CHOICE, customText: 'x'.repeat(2001) } };
    const v = validateDecisions(questions, form);
    expect(v.empty).toEqual(['q1']);
    expect(v.tooLong).toEqual(['q2']);
    expect(validationMessage(v)).toMatch(/2000/);
    expect(validateDecisions(questions, { q1: { choice: CUSTOM_CHOICE, customText: 'x'.repeat(2000) }, q2: { choice: 'p1:q2' } }).valid).toBe(true);
  });

  test('payload has either chosenAnswerId or customText, never both', () => {
    const payload = buildDecisions(questions, {
      q1: { choice: 'p2:q1', customText: 'ignored' },
      q2: { choice: CUSTOM_CHOICE, customText: '  mine  ' },
    });
    expect(payload).toEqual([
      { questionId: 'q1', chosenAnswerId: 'p2:q1' },
      { questionId: 'q2', customText: 'mine' },
    ]);
  });

  test('counterText uses the trimmed length', () => {
    expect(counterText('  abc ', 2000)).toBe('3 / 2000 characters');
  });
});

describe('resolutionControls', () => {
  test.each([
    ['NONE', { decisionForm: true, spinner: false, tryAgain: false, examplesEditable: true }],
    ['QUEUED', { decisionForm: true, spinner: true, tryAgain: false, examplesEditable: false }],
    ['ENQUEUE_FAILED', { decisionForm: true, spinner: false, tryAgain: true, examplesEditable: true }],
    ['READY', { decisionForm: true, spinner: false, tryAgain: false, examplesEditable: true }],
  ])('PM, drafting %s', (mode, expected) => {
    const drafting = mode === 'NONE' ? { state: null, origin: null } : { state: mode, origin: null };
    expect(resolutionControls({ ...base, drafting })).toMatchObject(expected);
  });

  test('a non-PM never gets controls', () => {
    for (const state of ['QUEUED', 'ENQUEUE_FAILED', 'READY']) {
      const c = resolutionControls({ ...base, isPm: false, drafting: { state } });
      expect(c).toMatchObject({ decisionForm: false, tryAgain: false, examplesEditable: false });
    }
  });

  test('no controls outside RESOLVING', () => {
    const c = resolutionControls({ ...base, round: { status: 'DONE' } });
    expect(c).toMatchObject({ decisionForm: false, tryAgain: false, examplesEditable: false });
  });

  test('draftingMode treats unknown values as NONE', () => {
    expect(draftingMode({ drafting: { state: 'WEIRD' } })).toBe('NONE');
    expect(draftingMode({})).toBe('NONE');
  });
});

describe('examples', () => {
  test('origin labels', () => {
    expect(originLabel('AI').text).toBe('AI');
    expect(originLabel('TEMPLATE').text).toBe('Template');
    expect(originLabel('PM').text).toBe('PM');
    expect(originLabel('X').text).toBe('X');
  });

  test('template notice only for TEMPLATE origin', () => {
    expect(showTemplateNotice({ drafting: { origin: 'TEMPLATE' } })).toBe(true);
    expect(showTemplateNotice({ drafting: { origin: 'AI' } })).toBe(false);
    expect(showTemplateNotice({})).toBe(false);
  });

  test('examplesFor filters by question', () => {
    const list = [{ questionId: 'q1', id: 'a' }, { questionId: 'q2', id: 'b' }];
    expect(examplesFor(list, 'q2')).toEqual([{ questionId: 'q2', id: 'b' }]);
  });

  test('validateExampleDraft enforces required fields and limits', () => {
    expect(validateExampleDraft({ given: 'a', when: 'b', then: 'c' }).valid).toBe(true);
    const bad = validateExampleDraft({ given: ' ', when: 'x'.repeat(MAX_WHEN_LENGTH + 1), then: 'ok' });
    expect(bad.valid).toBe(false);
    expect(bad.errors).toHaveLength(2);
    expect(validateExampleDraft({ given: 'a', when: 'b', then: 'x'.repeat(MAX_THEN_LENGTH) }).valid).toBe(true);
  });

  test('isExampleChanged ignores surrounding whitespace', () => {
    const ex = { given: 'g', when: 'w', then: 't' };
    expect(isExampleChanged(ex, { given: ' g ', when: 'w', then: 't' })).toBe(false);
    expect(isExampleChanged(ex, { given: 'g', when: 'w', then: 'T' })).toBe(true);
  });

  test('canAddExample stops at the server cap', () => {
    expect(canAddExample(new Array(MAX_EXAMPLES - 1).fill({}))).toBe(true);
    expect(canAddExample(new Array(MAX_EXAMPLES).fill({}))).toBe(false);
  });
});
