import { shouldShowResolve } from './resolveHelpers';

describe('shouldShowResolve', () => {
  test('shows for the PM on a REVEALED round', () => {
    expect(shouldShowResolve({ isPm: true, round: { status: 'REVEALED' } })).toBe(true);
  });

  test.each(['DRAFT', 'OPEN', 'CLOSED', 'RESOLVING', 'DONE'])('hides for the PM when %s', (status) => {
    expect(shouldShowResolve({ isPm: true, round: { status } })).toBe(false);
  });

  test('hides for non-PM viewers', () => {
    expect(shouldShowResolve({ isPm: false, round: { status: 'REVEALED' } })).toBe(false);
    expect(shouldShowResolve({ round: { status: 'REVEALED' } })).toBe(false);
  });

  test('hides without state or round', () => {
    expect(shouldShowResolve(null)).toBe(false);
    expect(shouldShowResolve({ isPm: true })).toBe(false);
  });
});
