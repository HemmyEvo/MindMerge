import { MENU_EVENTS, nextMenuState } from './menuState';

describe('MENU_EVENTS', () => {
  test('lists the four events', () => {
    expect(Object.values(MENU_EVENTS).sort()).toEqual(['escape', 'route-change', 'select', 'toggle']);
  });
});

describe('nextMenuState', () => {
  const cases = [
    // [open, event, expected]
    [false, 'toggle', true],
    [true, 'toggle', false],
    [true, 'escape', false],
    [false, 'escape', false],
    [true, 'select', false],
    [false, 'select', false],
    [true, 'route-change', false],
    [false, 'route-change', false],
    // Unknown event: unchanged.
    [true, 'unknown', true],
    [false, 'unknown', false],
    [true, undefined, true],
    // Non-boolean open is treated as false.
    [undefined, 'toggle', true],
    [null, 'toggle', true],
    ['yes', 'toggle', true],
    [1, 'toggle', true],
    [undefined, 'unknown', false],
    ['yes', 'unknown', false],
  ];

  test.each(cases)('nextMenuState(%p, %p) -> %p', (open, event, expected) => {
    expect(nextMenuState(open, event)).toBe(expected);
  });
});
