import { PHASE_STEPS, stepFor, stepLabelFor, stepStates } from './phaseSteps';

describe('PHASE_STEPS', () => {
  it('has the five labels in order', () => {
    expect(PHASE_STEPS.map((s) => s.label)).toEqual(['Discover', 'Answer', 'Reveal', 'Merge', 'Verify']);
  });
});

describe('stepFor', () => {
  it.each([
    ['DRAFT', 0],
    ['OPEN', 1],
    ['CLOSED', 1],
    ['REVEALED', 2],
    ['RESOLVING', 3],
    ['DONE', 4],
    ['SOMETHING_NEW', 0],
    ['toString', 0],
    [undefined, 0],
    [null, 0],
    [42, 0],
  ])('maps %p to %p', (status, expected) => {
    expect(stepFor(status, 'ANY')).toBe(expected);
  });
});

describe('stepLabelFor', () => {
  it.each([
    ['DRAFT', 'GENERATING', 'Discover'],
    ['OPEN', 'ANSWER', 'Answer'],
    ['OPEN', 'WAITING', 'Waiting'],
    ['CLOSED', 'WAITING', 'Comparing'],
    ['REVEALED', 'REVEAL', 'Reveal'],
    ['RESOLVING', 'RESOLVE', 'Merge'],
    ['DONE', 'AGREED', 'Verify'],
    ['NOPE', 'WAITING', 'Discover'],
  ])('%s on %s reads %s', (status, screen, label) => {
    expect(stepLabelFor(status, screen)).toBe(label);
  });
});

describe('stepStates', () => {
  it.each([
    [0, ['current', 'todo', 'todo', 'todo', 'todo']],
    [2, ['done', 'done', 'current', 'todo', 'todo']],
    [4, ['done', 'done', 'done', 'done', 'current']],
    [-1, ['current', 'todo', 'todo', 'todo', 'todo']],
    [5, ['current', 'todo', 'todo', 'todo', 'todo']],
    [1.5, ['current', 'todo', 'todo', 'todo', 'todo']],
    ['2', ['current', 'todo', 'todo', 'todo', 'todo']],
    [undefined, ['current', 'todo', 'todo', 'todo', 'todo']],
  ])('index %p gives %p', (index, expected) => {
    expect(stepStates(index)).toEqual(expected);
  });
});
