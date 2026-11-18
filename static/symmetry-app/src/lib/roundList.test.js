import {
  STATUS_GROUPS,
  statusGroupOf,
  filterRounds,
  sortRounds,
  projectOptions,
  chipFor,
} from './roundList';

const NOW = Date.parse('2025-01-01T12:00:00Z');

function round(over) {
  return {
    issueKey: 'ABC-1',
    projectKey: 'ABC',
    status: 'OPEN',
    mode: 'LIVE',
    updatedAt: '2025-01-01T10:00:00Z',
    timerEndsAt: null,
    isPm: false,
    viewerRoles: ['DEV'],
    needsMyAnswer: false,
    ...over,
  };
}

describe('STATUS_GROUPS', () => {
  test('lists the five groups', () => {
    expect(STATUS_GROUPS.map((g) => g.value)).toEqual([
      'ALL',
      'NEEDS_MY_ANSWER',
      'IN_PROGRESS',
      'READY_TO_REVIEW',
      'PREPARING',
    ]);
  });
});

describe('statusGroupOf', () => {
  test.each([
    [{ status: 'DRAFT' }, 'PREPARING'],
    [{ status: 'OPEN' }, 'IN_PROGRESS'],
    [{ status: 'OPEN', needsMyAnswer: true }, 'NEEDS_MY_ANSWER'],
    [{ status: 'CLOSED' }, 'IN_PROGRESS'],
    [{ status: 'REVEALED' }, 'READY_TO_REVIEW'],
    [{ status: 'RESOLVING' }, 'READY_TO_REVIEW'],
  ])('%j -> %s', (over, group) => {
    expect(statusGroupOf(round(over))).toBe(group);
  });
});

describe('sortRounds', () => {
  test('needsMyAnswer first, then newest; input not mutated', () => {
    const a = round({ issueKey: 'A-1', updatedAt: '2025-01-01T09:00:00Z' });
    const b = round({ issueKey: 'B-1', updatedAt: '2025-01-01T11:00:00Z' });
    const c = round({ issueKey: 'C-1', updatedAt: '2025-01-01T08:00:00Z', needsMyAnswer: true });
    const input = [a, b, c];
    expect(sortRounds(input).map((r) => r.issueKey)).toEqual(['C-1', 'B-1', 'A-1']);
    expect(input.map((r) => r.issueKey)).toEqual(['A-1', 'B-1', 'C-1']);
  });

  test('non-array input gives an empty list', () => {
    expect(sortRounds(undefined)).toEqual([]);
  });
});

describe('filterRounds', () => {
  const rounds = [
    round({ issueKey: 'ABC-1', projectKey: 'ABC', isPm: true, viewerRoles: [], status: 'DRAFT' }),
    round({ issueKey: 'XYZ-2', projectKey: 'XYZ', needsMyAnswer: true }),
    round({ issueKey: 'ABC-3', projectKey: 'ABC', status: 'REVEALED' }),
  ];
  const keys = (list) => list.map((r) => r.issueKey);

  test('no filters returns everything', () => {
    expect(keys(filterRounds(rounds, undefined))).toEqual(['ABC-1', 'XYZ-2', 'ABC-3']);
    expect(
      keys(filterRounds(rounds, { group: 'ALL', role: 'ALL', project: 'ALL', text: '' }))
    ).toHaveLength(3);
  });

  test('group', () => {
    expect(keys(filterRounds(rounds, { group: 'NEEDS_MY_ANSWER' }))).toEqual(['XYZ-2']);
    expect(keys(filterRounds(rounds, { group: 'PREPARING' }))).toEqual(['ABC-1']);
    expect(keys(filterRounds(rounds, { group: 'READY_TO_REVIEW' }))).toEqual(['ABC-3']);
  });

  test('role', () => {
    expect(keys(filterRounds(rounds, { role: 'PM' }))).toEqual(['ABC-1']);
    expect(keys(filterRounds(rounds, { role: 'PLAYER' }))).toEqual(['XYZ-2', 'ABC-3']);
  });

  test('project', () => {
    expect(keys(filterRounds(rounds, { project: 'XYZ' }))).toEqual(['XYZ-2']);
  });

  test('text matches the key case-insensitively', () => {
    expect(keys(filterRounds(rounds, { text: 'abc' }))).toEqual(['ABC-1', 'ABC-3']);
    expect(keys(filterRounds(rounds, { text: ' xyz-2 ' }))).toEqual(['XYZ-2']);
  });

  test('combined filters', () => {
    expect(keys(filterRounds(rounds, { project: 'ABC', role: 'PLAYER', text: '3' }))).toEqual([
      'ABC-3',
    ]);
    expect(filterRounds(rounds, { project: 'XYZ', role: 'PM' })).toEqual([]);
  });
});

describe('projectOptions', () => {
  test('unique and sorted', () => {
    const list = [{ projectKey: 'ZED' }, { projectKey: 'ABC' }, { projectKey: 'ZED' }, {}];
    expect(projectOptions(list)).toEqual(['ABC', 'ZED']);
    expect(projectOptions(null)).toEqual([]);
  });
});

describe('chipFor', () => {
  test('DRAFT: Preparing, no countdown', () => {
    expect(chipFor(round({ status: 'DRAFT', timerEndsAt: '2025-01-01T13:00:00Z' }), NOW)).toEqual({
      label: 'Preparing',
      tone: 'neutral',
      remainingText: null,
      yourTurn: false,
    });
  });

  test('OPEN with time left and my turn', () => {
    const chip = chipFor(
      round({ status: 'OPEN', timerEndsAt: '2025-01-01T12:12:05Z', needsMyAnswer: true }),
      NOW
    );
    expect(chip.label).toBe('Answering');
    expect(chip.remainingText).toBe('12m 05s left');
    expect(chip.yourTurn).toBe(true);
  });

  test('OPEN past deadline says Time is up', () => {
    const chip = chipFor(round({ status: 'OPEN', timerEndsAt: '2025-01-01T11:00:00Z' }), NOW);
    expect(chip.remainingText).toBe('Time is up');
    expect(chip.yourTurn).toBe(false);
  });

  test('CLOSED, REVEALED, RESOLVING labels and tones', () => {
    expect(chipFor(round({ status: 'CLOSED' }), NOW)).toMatchObject({
      label: 'Comparing',
      tone: 'warning',
    });
    expect(chipFor(round({ status: 'REVEALED' }), NOW)).toMatchObject({
      label: 'Revealed',
      tone: 'success',
    });
    expect(chipFor(round({ status: 'RESOLVING' }), NOW)).toMatchObject({
      label: 'Resolving',
      tone: 'success',
    });
  });
});
