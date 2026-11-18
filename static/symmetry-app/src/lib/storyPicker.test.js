import {
  DEBOUNCE_MS,
  MAX_TEXT_LENGTH,
  projectOptionsFromStories,
  mergePages,
  isStaleResponse,
  normalizeSearchText,
} from './storyPicker';

describe('constants', () => {
  test('have the documented values', () => {
    expect(DEBOUNCE_MS).toBe(300);
    expect(MAX_TEXT_LENGTH).toBe(100);
  });
});

describe('projectOptionsFromStories', () => {
  test.each([
    ['empty list', [], []],
    ['not an array', undefined, []],
    ['null', null, []],
    [
      'unique and sorted',
      [{ issueKey: 'ZED-1' }, { issueKey: 'ABC-2' }, { issueKey: 'ABC-10' }],
      [
        { value: 'ABC', label: 'ABC' },
        { value: 'ZED', label: 'ZED' },
      ],
    ],
    ['skips bad entries', [null, {}, { issueKey: 'nokey' }, { issueKey: 'P-1' }], [{ value: 'P', label: 'P' }]],
  ])('%s', (_label, input, expected) => {
    expect(projectOptionsFromStories(input)).toEqual(expected);
  });
});

describe('mergePages', () => {
  const a = { issueKey: 'A-1', title: 'old' };
  const b = { issueKey: 'B-1' };
  const aNew = { issueKey: 'A-1', title: 'new' };
  const c = { issueKey: 'C-1' };

  test.each([
    ['both empty', [], [], []],
    ['empty previous', [], [a], [a]],
    ['empty next', [a], [], [a]],
    ['appends in order', [a], [b], [a, b]],
    ['drops duplicates, keeps first', [a, b], [aNew, c], [a, b, c]],
    ['duplicates inside next', [], [b, b], [b]],
    ['non-array inputs', undefined, null, []],
    ['skips entries without a key', [a], [null, {}, b], [a, b]],
  ])('%s', (_label, previous, next, expected) => {
    expect(mergePages(previous, next)).toEqual(expected);
  });

  test('does not change its inputs', () => {
    const previous = [a];
    mergePages(previous, [b]);
    expect(previous).toEqual([a]);
  });
});

describe('isStaleResponse', () => {
  test.each([
    ['same id is fresh', 3, 3, false],
    ['older id is stale', 2, 3, true],
    ['first request still latest', 1, 1, false],
  ])('%s', (_label, requestId, latestId, expected) => {
    expect(isStaleResponse(requestId, latestId)).toBe(expected);
  });
});

describe('normalizeSearchText', () => {
  test.each([
    ['empty', '', ''],
    ['spaces only', '   ', ''],
    ['trims', '  login  ', 'login'],
    ['keeps inner spaces', ' a  b ', 'a  b'],
    ['not a string', undefined, ''],
    ['number', 5, ''],
  ])('%s', (_label, input, expected) => {
    expect(normalizeSearchText(input)).toBe(expected);
  });

  test('cuts 150 characters to 100', () => {
    const out = normalizeSearchText('x'.repeat(150));
    expect(out).toHaveLength(100);
  });

  test('exactly 100 characters is kept', () => {
    expect(normalizeSearchText('y'.repeat(100))).toHaveLength(100);
  });
});
