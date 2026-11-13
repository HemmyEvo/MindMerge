import { buildRows, buildViewModel, formatApprovalDate, needsFetch } from './agreedExamplesHelpers';

const ex = (id, questionId) => ({ id, questionId, given: `g${id}`, when: `w${id}`, then: `t${id}` });

describe('formatApprovalDate', () => {
  test('formats UTC readably', () => {
    expect(formatApprovalDate('2024-05-01T10:05:00.000Z')).toBe('1 May 2024, 10:05 UTC');
  });
  test('returns empty for bad input', () => {
    expect(formatApprovalDate('nope')).toBe('');
    expect(formatApprovalDate(undefined)).toBe('');
  });
});

describe('buildRows', () => {
  test('joins question text, else numbers questions by first appearance', () => {
    const rows = buildRows([ex('a', 'q2'), ex('b', 'q2'), ex('c', 'q9')], [{ id: 'q2', text: 'What if?' }]);
    expect(rows.map((r) => r.question)).toEqual(['What if?', 'What if?', 'Question 2']);
    expect(rows[0]).toMatchObject({ id: 'a', given: 'ga', when: 'wa', then: 'ta' });
  });
  test('without questions every row falls back to Question N', () => {
    expect(buildRows([ex('a', 'q1')], undefined)[0].question).toBe('Question 1');
  });
});

describe('buildViewModel', () => {
  test('JUDGE uses state.examples and round approver, ignoring the property result', () => {
    const state = {
      round: { mode: 'JUDGE', approvedBy: 'pm-1', approvedAt: '2024-05-01T10:00:00.000Z' },
      questions: [{ id: 'q1', text: 'Q one' }],
      examples: [ex('a', 'q1')],
    };
    const vm = buildViewModel({ state, agreed: { found: false, examples: null } });
    expect(vm).toMatchObject({ source: 'JUDGE', sandbox: true, kind: 'OK', approvedBy: 'pm-1', approvedAt: '1 May 2024, 10:00 UTC' });
    expect(vm.rows[0].question).toBe('Q one');
  });

  test('LIVE uses the property result incl. supersedes', () => {
    const vm = buildViewModel({
      state: { round: { mode: 'LIVE' } },
      agreed: { found: true, approvedBy: 'pm-1', approvedAt: '2024-05-01T10:00:00.000Z', supersedes: 'r0', examples: [ex('a', 'q1')] },
    });
    expect(vm).toMatchObject({ source: 'LIVE', kind: 'OK', supersedes: 'r0', sandbox: false });
  });

  test('not found, unsupported and malformed', () => {
    expect(buildViewModel({ agreed: { found: false, examples: null } }).kind).toBe('EMPTY');
    expect(buildViewModel({ agreed: { found: true, examples: [] } }).kind).toBe('EMPTY');
    expect(buildViewModel({ agreed: { found: true, unsupportedSchemaVersion: true, examples: [] } }).kind).toBe('WARNING');
    expect(buildViewModel({ agreed: { found: true, malformed: true, examples: [] } }).kind).toBe('WARNING');
  });
});

describe('needsFetch', () => {
  test('only LIVE without data fetches', () => {
    expect(needsFetch({ state: null, agreed: null })).toBe(true);
    expect(needsFetch({ state: null, agreed: { found: false } })).toBe(false);
    expect(needsFetch({ state: { round: { mode: 'JUDGE' } }, agreed: null })).toBe(false);
  });
});
