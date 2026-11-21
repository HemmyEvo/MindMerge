import { chipToneFor } from './tagTone';

describe('chipToneFor', () => {
  it.each([
    ['blue', 'info'],
    ['green', 'success'],
    ['red', 'danger'],
    ['amber', 'warning'],
    ['ai', 'ai'],
    ['grey', 'grey'],
    ['warning', 'warning'],
    ['bogus', 'neutral'],
    ['toString', 'neutral'],
    [undefined, 'neutral'],
    [5, 'neutral'],
  ])('maps %p to %p', (input, expected) => {
    expect(chipToneFor(input)).toBe(expected);
  });
});
