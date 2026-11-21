import { computeHomeMetrics, recentRounds } from './homeMetrics';

const ZERO = { inProgress: 0, needsMyAnswer: 0, readyToReview: 0, preparing: 0 };

describe('computeHomeMetrics', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'OPEN'],
    ['an object', { length: 3 }],
    ['an empty array', []],
  ])('gives zeros for %s', (_name, input) => {
    expect(computeHomeMetrics(input)).toEqual(ZERO);
  });

  it('counts each status group once', () => {
    const rounds = [
      { status: 'DRAFT' },
      { status: 'DRAFT' },
      { status: 'OPEN', needsMyAnswer: true },
      { status: 'OPEN', needsMyAnswer: false },
      { status: 'CLOSED' },
      { status: 'REVEALED' },
      { status: 'RESOLVING' },
    ];
    expect(computeHomeMetrics(rounds)).toEqual({
      inProgress: 2,
      needsMyAnswer: 1,
      readyToReview: 2,
      preparing: 2,
    });
  });

  it('treats an unknown status as in progress and skips non-objects', () => {
    expect(computeHomeMetrics([{ status: 'NEW_ONE' }, null, 7, 'x'])).toEqual({ ...ZERO, inProgress: 1 });
  });

  it('never counts more than the list length', () => {
    const rounds = [{ status: 'DRAFT' }, { status: 'OPEN', needsMyAnswer: true }, { status: 'REVEALED' }];
    const m = computeHomeMetrics(rounds);
    expect(m.inProgress + m.needsMyAnswer + m.readyToReview + m.preparing).toBe(rounds.length);
  });
});

describe('recentRounds', () => {
  const rounds = [
    { issueKey: 'A-1', updatedAt: '2025-01-01T00:00:00.000Z' },
    { issueKey: 'A-2', updatedAt: '2025-03-01T00:00:00.000Z' },
    { issueKey: 'A-3', updatedAt: '2025-02-01T00:00:00.000Z' },
    { issueKey: 'A-4' },
  ];

  it('returns the newest first, limited to n', () => {
    expect(recentRounds(rounds, 2).map((r) => r.issueKey)).toEqual(['A-2', 'A-3']);
  });

  it('defaults to 5 and sorts missing dates last', () => {
    expect(recentRounds(rounds).map((r) => r.issueKey)).toEqual(['A-2', 'A-3', 'A-1', 'A-4']);
  });

  it.each([[0], [-3], [NaN]])('handles n = %p without throwing', (n) => {
    expect(Array.isArray(recentRounds(rounds, n))).toBe(true);
  });

  it('returns an empty list for non-array input and does not mutate', () => {
    expect(recentRounds(null, 3)).toEqual([]);
    expect(recentRounds('x')).toEqual([]);
    const copy = rounds.slice();
    recentRounds(rounds, 2);
    expect(rounds).toEqual(copy);
  });
});
