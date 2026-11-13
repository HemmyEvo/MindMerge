import { pickView } from './pickView';

const withPlayers = (status, done) => ({
  round: { status },
  players: [
    { playerId: 'p1', isYou: true, done },
    { playerId: 'p2', isYou: false, done: false },
  ],
});

describe('pickView', () => {
  test('no round -> START', () => {
    expect(pickView({ round: null, canStart: true })).toBe('START');
  });

  test('DRAFT -> GENERATING', () => {
    expect(pickView(withPlayers('DRAFT', false))).toBe('GENERATING');
  });

  test('OPEN and viewer not done -> ANSWER', () => {
    expect(pickView(withPlayers('OPEN', false))).toBe('ANSWER');
  });

  test('OPEN and viewer done -> WAITING', () => {
    expect(pickView(withPlayers('OPEN', true))).toBe('WAITING');
  });

  test('CLOSED -> WAITING', () => {
    expect(pickView(withPlayers('CLOSED', true))).toBe('WAITING');
  });

  test('DONE -> DONE (agreed examples, task 7.2)', () => {
    expect(pickView(withPlayers('DONE', true))).toBe('DONE');
  });

  test.each(['REVEALED', 'RESOLVING'])('%s -> REVEAL', (status) => {
    expect(pickView(withPlayers(status, true))).toBe('REVEAL');
  });

  test('unknown future status -> PLACEHOLDER', () => {
    expect(pickView(withPlayers('SOMETHING_NEW', true))).toBe('PLACEHOLDER');
  });
});
