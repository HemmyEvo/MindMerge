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
  toMinutes,
  timeLimitFromEntry,
  describeDuration,
} from './playerInviteHelpers';
import * as barrel from '../../static/symmetry-app/src/shared/helpers';
import {
  TIME_LIMIT_OPTIONS_MINUTES,
  DEFAULT_TIME_LIMIT_MINUTES,
  MIN_TIME_LIMIT_MINUTES,
  MAX_TIME_LIMIT_MINUTES,
} from '../services/questionService';
import { MAX_PLAYERS } from '../services/roundService';

describe('frontend invite limits match the server', () => {
  test('time limits, default and player cap are mirrored', () => {
    expect(clientLimits.TIME_LIMIT_OPTIONS_MINUTES).toEqual([...TIME_LIMIT_OPTIONS_MINUTES]);
    expect(clientLimits.DEFAULT_TIME_LIMIT_MINUTES).toBe(DEFAULT_TIME_LIMIT_MINUTES);
    expect(clientLimits.MAX_PLAYERS).toBe(MAX_PLAYERS);
  });

  test('min, max and default time limit are equal on server, frontend and barrel', () => {
    expect(clientLimits.MIN_TIME_LIMIT_MINUTES).toBe(MIN_TIME_LIMIT_MINUTES);
    expect(clientLimits.MAX_TIME_LIMIT_MINUTES).toBe(MAX_TIME_LIMIT_MINUTES);
    expect(clientLimits.DEFAULT_TIME_LIMIT_MINUTES).toBe(DEFAULT_TIME_LIMIT_MINUTES);
    expect(barrel.MIN_TIME_LIMIT_MINUTES).toBe(MIN_TIME_LIMIT_MINUTES);
    expect(barrel.MAX_TIME_LIMIT_MINUTES).toBe(MAX_TIME_LIMIT_MINUTES);
    expect(barrel.DEFAULT_TIME_LIMIT_MINUTES).toBe(DEFAULT_TIME_LIMIT_MINUTES);
    expect(barrel.toMinutes).toBe(toMinutes);
    expect(barrel.timeLimitFromEntry).toBe(timeLimitFromEntry);
    expect(barrel.describeDuration).toBe(describeDuration);
  });
});

describe('toMinutes', () => {
  test('converts units and flags bad input as NaN', () => {
    expect(toMinutes(30, 'minutes')).toBe(30);
    expect(toMinutes('2', 'hours')).toBe(120);
    expect(toMinutes(1, 'days')).toBe(1440);
    expect(toMinutes('', 'minutes')).toBeNaN();
    expect(toMinutes('abc', 'hours')).toBeNaN();
    expect(toMinutes(5, 'weeks')).toBeNaN();
  });
});

describe('timeLimitFromEntry', () => {
  test('accepts values in range, boundaries included', () => {
    expect(timeLimitFromEntry({ value: 5, unit: 'minutes' })).toEqual({ ok: true, minutes: 5 });
    expect(timeLimitFromEntry({ value: '3', unit: 'hours' })).toEqual({ ok: true, minutes: 180 });
    expect(timeLimitFromEntry({ value: 30, unit: 'days' })).toEqual({ ok: true, minutes: 43200 });
  });

  test('rejects out of range, fractional, blank and non-positive values with the range in the message', () => {
    const bad = [
      { value: 4, unit: 'minutes' },
      { value: 31, unit: 'days' },
      { value: 43201, unit: 'minutes' },
      { value: 1.5, unit: 'hours' },
      { value: '', unit: 'minutes' },
      { value: 0, unit: 'hours' },
      { value: -10, unit: 'minutes' },
      { value: 10, unit: 'weeks' },
      undefined,
    ];
    for (const entry of bad) {
      const result = timeLimitFromEntry(entry);
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/5 minutes to 43200 minutes/);
    }
  });
});

describe('describeDuration', () => {
  test('writes durations in words', () => {
    expect(describeDuration(210)).toBe('3 hours 30 minutes');
    expect(describeDuration(1500)).toBe('1 day 1 hour');
    expect(describeDuration(15)).toBe('15 minutes');
    expect(describeDuration(60)).toBe('1 hour');
    expect(describeDuration(1440)).toBe('1 day');
    expect(describeDuration(43200)).toBe('30 days');
    expect(describeDuration(NaN)).toBe('');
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
    expect(inviteRule(state(clientLimits.MAX_PLAYERS), 'abc', 'DEV').reason).toMatch(/at most 26/);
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
      { key: 'a', label: 'Product manager', isYou: true, simulated: false, done: false },
      { key: 'b', label: 'AI agent', isYou: false, simulated: true, done: false },
    ]);
    expect(summarizePlayers(undefined)).toEqual([]);
  });
});
