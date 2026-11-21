import {
  MAX_READING_LENGTH,
  isBugIssueType,
  chooseStoryKey,
  needsClarify,
  pickBugStep,
  validateReading,
  verdictAppearance,
} from './bugCheckHelpers';

describe('pickBugStep', () => {
  test.each([
    [null, 'START'],
    [{ status: 'WHAT' }, 'START'],
    [{ status: 'NEW' }, 'LINK'],
    [{ status: 'LINKED' }, 'READING'],
    [{ status: 'READING_SUBMITTED' }, 'WAITING'],
    [{ status: 'COMPLETE' }, 'VERDICT'],
  ])('%j -> %s', (view, step) => {
    expect(pickBugStep(view)).toBe(step);
  });
});

describe('isBugIssueType', () => {
  const ctx = (type) => ({ extension: { issue: { key: 'KAN-1', type } } });

  test('true for Bug (any case, or { name })', () => {
    expect(isBugIssueType(ctx('Bug'))).toBe(true);
    expect(isBugIssueType(ctx('bug'))).toBe(true);
    expect(isBugIssueType(ctx({ name: 'Bug' }))).toBe(true);
  });

  test('false for other types and missing context', () => {
    expect(isBugIssueType(ctx('Story'))).toBe(false);
    expect(isBugIssueType(ctx(undefined))).toBe(false);
    expect(isBugIssueType(undefined)).toBe(false);
    expect(isBugIssueType(null)).toBe(false);
    expect(isBugIssueType({})).toBe(false);
    expect(isBugIssueType({ extension: {} })).toBe(false);
  });
});

describe('needsClarify', () => {
  test('true for DIFFERENT and UNCLEAR only', () => {
    expect(needsClarify('DIFFERENT')).toBe(true);
    expect(needsClarify('UNCLEAR')).toBe(true);
    expect(needsClarify('SAME')).toBe(false);
    expect(needsClarify(null)).toBe(false);
  });
});

describe('verdictAppearance', () => {
  test('maps each verdict to a lozenge', () => {
    expect(verdictAppearance('SAME').appearance).toBe('success');
    expect(verdictAppearance('DIFFERENT').appearance).toBe('removed');
    expect(verdictAppearance('UNCLEAR').appearance).toBe('moved');
    expect(verdictAppearance(undefined).appearance).toBe('default');
  });
});

describe('validateReading', () => {
  test('rejects empty and too long text', () => {
    expect(validateReading('   ')).not.toBeNull();
    expect(validateReading('x'.repeat(MAX_READING_LENGTH + 1))).not.toBeNull();
    expect(validateReading('x'.repeat(MAX_READING_LENGTH))).toBeNull();
  });
});

describe('chooseStoryKey', () => {
  test('typed key wins and is upper-cased', () => {
    expect(chooseStoryKey('ABC-1', ' xyz-22 ')).toBe('XYZ-22');
  });
  test('falls back to selection, rejects junk', () => {
    expect(chooseStoryKey('ABC-1', '')).toBe('ABC-1');
    expect(chooseStoryKey('', 'nope')).toBeNull();
  });
});
