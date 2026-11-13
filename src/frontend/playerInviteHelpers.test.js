import * as clientLimits from './constants';
import {
  INVITE_ROLE_OPTIONS,
  TIME_LIMIT_OPTIONS,
  accountIdFromPicker,
  inviteRule,
  minutesFromOption,
  roleFromOption,
  summarizePlayers,
  timeLimitOption,
} from './playerInviteHelpers';
import { TIME_LIMIT_OPTIONS_MINUTES, DEFAULT_TIME_LIMIT_MINUTES } from '../services/questionService';
import { MAX_PLAYERS } from '../services/roundService';

describe('frontend invite limits match the server', () => {
  test('time limits, default and player cap are mirrored', () => {
    expect(clientLimits.TIME_LIMIT_OPTIONS_MINUTES).toEqual([...TIME_LIMIT_OPTIONS_MINUTES]);
    expect(clientLimits.DEFAULT_TIME_LIMIT_MINUTES).toBe(DEFAULT_TIME_LIMIT_MINUTES);
    expect(clientLimits.MAX_PLAYERS).toBe(MAX_PLAYERS);
  });
});

describe('options', () => {
  test('time limit labels and default', () => {
    expect(TIME_LIMIT_OPTIONS.map((o) => o.label)).toEqual(['15 minutes', '1 hour', '24 hours']);
    expect(timeLimitOption(undefined).value).toBe(1440);
    expect(timeLimitOption(60).label).toBe('1 hour');
  });

  test('roles are DEV, QA and AI only', () => {
    expect(INVITE_ROLE_OPTIONS.map((o) => o.value)).toEqual(['DEV', 'QA', 'AI']);
  });

  test('minutesFromOption and roleFromOption reject unknown values', () => {
    expect(minutesFromOption({ label: '1 hour', value: 60 })).toBe(60);
    expect(minutesFromOption({ value: 7 })).toBe(1440);
    expect(minutesFromOption(null)).toBe(1440);
    expect(roleFromOption({ value: 'QA' })).toBe('QA');
    expect(roleFromOption({ value: 'PM' })).toBe('');
  });
});

describe('accountIdFromPicker', () => {
  test('reads user objects and strings, ignores empties', () => {
    expect(accountIdFromPicker({ id: 'abc', name: 'A' })).toBe('abc');
    expect(accountIdFromPicker('xyz')).toBe('xyz');
    expect(accountIdFromPicker(null)).toBe('');
    expect(accountIdFromPicker({})).toBe('');
  });
});

describe('inviteRule', () => {
  const state = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, role: 'PM' })) });

  test('allows a picked user with a role', () => {
    expect(inviteRule(state(1), 'abc', 'DEV')).toEqual({ allowed: true, reason: null });
  });

  test('asks for missing user or role', () => {
    expect(inviteRule(state(1), '', 'DEV').allowed).toBe(false);
    expect(inviteRule(state(1), 'abc', '').allowed).toBe(false);
  });

  test('blocks at the player cap and for duplicates', () => {
    expect(inviteRule(state(5), 'abc', 'DEV').reason).toMatch(/at most 5/);
    expect(inviteRule(state(2), 'abc', 'DEV', [{ accountId: 'abc', role: 'DEV' }]).allowed).toBe(false);
    expect(inviteRule(state(2), 'abc', 'QA', [{ accountId: 'abc', role: 'DEV' }]).allowed).toBe(true);
  });
});

describe('summarizePlayers', () => {
  test('keeps role labels and flags only', () => {
    const rows = summarizePlayers({
      players: [
        { playerId: 'a', role: 'PM', isYou: true },
        { playerId: 'b', role: 'AI', simulated: true },
      ],
    });
    expect(rows).toEqual([
      { key: 'a', label: 'Product manager', isYou: true, simulated: false },
      { key: 'b', label: 'AI agent', isYou: false, simulated: true },
    ]);
    expect(summarizePlayers(undefined)).toEqual([]);
  });
});
