import {
  approveDisabledReason,
  confirmationLines,
  isJudgeRound,
  lastSaveFailed,
  questionCount,
  showApproveControl,
  summaryText,
} from './approveExamplesHelpers';

const ex = (questionId) => ({ id: `${questionId}-x`, questionId });
const resolving = { isPm: true, round: { status: 'RESOLVING', mode: 'LIVE' }, drafting: { state: 'READY' } };

describe('showApproveControl', () => {
  test('PM + RESOLVING + drafting not queued', () => {
    expect(showApproveControl(resolving)).toBe(true);
    expect(showApproveControl({ ...resolving, drafting: { state: 'ENQUEUE_FAILED' } })).toBe(true);
    expect(showApproveControl({ ...resolving, drafting: undefined })).toBe(true);
  });

  test.each([
    ['queued drafting', { ...resolving, drafting: { state: 'QUEUED' } }],
    ['non-PM', { ...resolving, isPm: false }],
    ['REVEALED', { ...resolving, round: { status: 'REVEALED' } }],
    ['DONE', { ...resolving, round: { status: 'DONE' } }],
    ['no state', null],
  ])('hidden for %s', (_n, state) => {
    expect(showApproveControl(state)).toBe(false);
  });
});

describe('disabled reason and summary', () => {
  test('zero examples is disabled with a reason; any example enables', () => {
    expect(approveDisabledReason([])).toMatch(/at least one example/i);
    expect(approveDisabledReason(undefined)).not.toBe('');
    expect(approveDisabledReason([ex('q1')])).toBe('');
  });

  test('counts examples and distinct questions with plurals', () => {
    expect(questionCount([ex('q1'), ex('q1'), ex('q2')])).toBe(2);
    expect(summaryText([ex('q1'), ex('q1'), ex('q2')])).toBe('3 examples across 2 questions');
    expect(summaryText([ex('q1')])).toBe('1 example across 1 question');
  });
});

describe('confirmation wording', () => {
  test('LIVE round: single source of truth and approver, no sandbox wording', () => {
    const text = confirmationLines(resolving).join(' ');
    expect(text).toMatch(/single source of truth/i);
    expect(text).toMatch(/recorded as the approver/i);
    expect(text).not.toMatch(/sandbox/i);
  });

  test('JUDGE round: nothing is written to Jira', () => {
    const judge = { ...resolving, round: { status: 'RESOLVING', mode: 'JUDGE' } };
    expect(isJudgeRound(judge)).toBe(true);
    const text = confirmationLines(judge).join(' ');
    expect(text).toMatch(/nothing is written to Jira/);
    expect(text).toMatch(/would be saved to the Jira Issue Property/);
    expect(text).not.toMatch(/recorded as the approver/i);
  });
});

describe('lastSaveFailed', () => {
  test('only for writeBack FAILED', () => {
    expect(lastSaveFailed({ round: { writeBack: { state: 'FAILED' } } })).toBe(true);
    expect(lastSaveFailed({ round: { writeBack: { state: 'WRITTEN' } } })).toBe(false);
    expect(lastSaveFailed({ round: {} })).toBe(false);
    expect(lastSaveFailed(null)).toBe(false);
  });
});
