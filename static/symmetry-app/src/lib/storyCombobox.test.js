import { promoteExactKey, comboboxReducer, initialComboboxState } from './storyCombobox';

describe('promoteExactKey', () => {
  const a = { issueKey: 'A-1' };
  const b = { issueKey: 'B-2' };
  const c = { issueKey: 'C-3' };

  test.each([
    ['moves the exact match to the top', [a, b, c], 'C-3', [c, a, b]],
    ['ignores case and spaces', [a, b, c], ' b-2 ', [b, a, c]],
    ['no match keeps the order', [a, b], 'Z-9', [a, b]],
    ['empty text keeps the order', [a, b], '', [a, b]],
    ['already first', [a, b], 'A-1', [a, b]],
    ['not an array', null, 'A-1', []],
  ])('%s', (_label, stories, text, expected) => {
    expect(promoteExactKey(stories, text)).toEqual(expected);
  });

  test('does not change its input', () => {
    const input = [a, b];
    promoteExactKey(input, 'B-2');
    expect(input).toEqual([a, b]);
  });
});

describe('comboboxReducer', () => {
  const press = (state, key) => comboboxReducer(state, { type: 'KEY', key });
  const openWith = (optionCount, activeIndex = -1) => ({ ...initialComboboxState, open: true, optionCount, activeIndex });

  test('ArrowDown opens the closed list on the first row', () => {
    const s = press({ ...initialComboboxState, optionCount: 3 }, 'ArrowDown');
    expect(s).toMatchObject({ open: true, activeIndex: 0 });
  });

  test('ArrowDown stops at the last row', () => {
    expect(press(openWith(3, 2), 'ArrowDown').activeIndex).toBe(2);
  });

  test('ArrowUp from no row goes to the last row, then stops at the first', () => {
    expect(press(openWith(3), 'ArrowUp').activeIndex).toBe(2);
    expect(press(openWith(3, 0), 'ArrowUp').activeIndex).toBe(0);
  });

  test('Home and End jump', () => {
    expect(press(openWith(4, 2), 'Home').activeIndex).toBe(0);
    expect(press(openWith(4, 1), 'End').activeIndex).toBe(3);
  });

  test('Enter on an active row reports it and closes', () => {
    const s = press(openWith(3, 1), 'Enter');
    expect(s).toMatchObject({ open: false, selectedIndex: 1 });
  });

  test('Enter with no active row or a closed list selects nothing', () => {
    expect(press(openWith(3), 'Enter').selectedIndex).toBeNull();
    expect(press({ ...initialComboboxState, optionCount: 3, activeIndex: 1 }, 'Enter').selectedIndex).toBeNull();
  });

  test('Escape and Tab close the list', () => {
    expect(press(openWith(3, 1), 'Escape')).toMatchObject({ open: false, activeIndex: -1 });
    expect(press(openWith(3, 1), 'Tab')).toMatchObject({ open: false, activeIndex: -1 });
  });

  test('an empty list keeps activeIndex at -1', () => {
    expect(press(openWith(0), 'ArrowDown').activeIndex).toBe(-1);
    expect(press(openWith(0), 'End').activeIndex).toBe(-1);
  });

  test('SET_COUNT resets the active row', () => {
    expect(comboboxReducer(openWith(5, 4), { type: 'SET_COUNT', optionCount: 2 })).toMatchObject({
      optionCount: 2,
      activeIndex: -1,
    });
  });

  test('unknown actions change nothing', () => {
    expect(comboboxReducer(openWith(3, 1), { type: 'NOPE' })).toEqual(openWith(3, 1));
  });
});
