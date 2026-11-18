import { answerAuthor } from '../shared/helpers';
import { mergeUsers, labelFor } from './userNames';

describe('mergeUsers', () => {
  test('returns a new object keyed by account ID and does not mutate the cache', () => {
    const cache = Object.freeze({ a1: 'Ann' });
    const next = mergeUsers(cache, [{ accountId: 'b2', displayName: 'Bo' }]);
    expect(next).toEqual({ a1: 'Ann', b2: 'Bo' });
    expect(next).not.toBe(cache);
    expect(cache).toEqual({ a1: 'Ann' });
  });

  test('skips bad entries and keeps existing names', () => {
    const next = mergeUsers({ a1: 'Ann' }, [
      null,
      { displayName: 'No id' },
      { accountId: 'a1', displayName: '   ' },
      { accountId: 'c3' },
    ]);
    expect(next).toEqual({ a1: 'Ann' });
  });

  test('handles a missing cache or a non-array result', () => {
    expect(mergeUsers(null, undefined)).toEqual({});
    expect(mergeUsers(undefined, [{ accountId: 'x', displayName: 'X' }])).toEqual({ x: 'X' });
  });
});

describe('labelFor', () => {
  const cache = { a1: 'Ann' };

  test('cached user shows name and role', () => {
    const author = answerAuthor({ accountId: 'a1', role: 'DEV' });
    expect(labelFor(author, cache)).toBe(`Ann (${author.role})`);
  });

  test('uncached user shows the role only', () => {
    const author = answerAuthor({ accountId: 'zz', role: 'DEV' });
    expect(labelFor(author, cache)).toBe(author.role);
    expect(labelFor(author, null)).toBe(author.role);
  });

  test('simulated teammate shows its text label', () => {
    const author = answerAuthor({ role: 'QA', simulated: true });
    expect(labelFor(author, cache)).toBe(author.label);
    expect(labelFor(author, cache)).toMatch(/\(simulated\)$/);
  });

  test('appends (you) for the viewer', () => {
    const user = answerAuthor({ accountId: 'a1', role: 'PM', isYou: true });
    expect(labelFor(user, cache)).toBe(`Ann (${user.role}) (you)`);
    const text = answerAuthor({ role: 'PM', isYou: true });
    expect(labelFor(text, cache)).toBe(`${text.label} (you)`);
  });
});
