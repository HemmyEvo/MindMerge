/**
 * Pure helpers for the player invitation control (task 4.4).
 *
 * No Forge or React imports on purpose, so everything here is unit tested
 * with plain jest. The server (roundService.invitePlayers) stays the real
 * enforcer; these rules only give the PM quick feedback.
 */
import {
  DEFAULT_TIME_LIMIT_MINUTES,
  INVITE_ROLES,
  MAX_PLAYERS,
  MAX_TIME_LIMIT_MINUTES,
  MIN_TIME_LIMIT_MINUTES,
  TIME_LIMIT_OPTIONS_MINUTES,
} from './constants';

const ROLE_LABELS = {
  PM: 'Product manager',
  DEV: 'Developer',
  QA: 'QA engineer',
  AI: 'AI agent',
};

/** Human label for a role code. Unknown codes are shown as they are. */
export function roleLabel(role) {
  return ROLE_LABELS[role] || String(role || 'Player');
}

/** Select options for the role picker: [{ label, value }]. */
export const INVITE_ROLE_OPTIONS = INVITE_ROLES.map((role) => ({ label: roleLabel(role), value: role }));

/** Label for a number of minutes, e.g. 60 -> '1 hour'. */
export function timeLimitLabel(minutes) {
  if (minutes === 15) return '15 minutes';
  if (minutes === 60) return '1 hour';
  if (minutes === 1440) return '24 hours';
  return `${minutes} minutes`;
}

/** Select options for the time limit: 15 minutes, 1 hour, 24 hours. */
export const TIME_LIMIT_OPTIONS = TIME_LIMIT_OPTIONS_MINUTES.map((minutes) => ({
  label: timeLimitLabel(minutes),
  value: minutes,
}));

/** The option object for a minutes value, falling back to the default (24 hours). */
export function timeLimitOption(minutes) {
  return (
    TIME_LIMIT_OPTIONS.find((o) => o.value === minutes) ||
    TIME_LIMIT_OPTIONS.find((o) => o.value === DEFAULT_TIME_LIMIT_MINUTES)
  );
}

/**
 * Reads the minutes out of whatever the Select hands back (an option object)
 * and returns the default when it is missing or not an allowed value.
 */
export function minutesFromOption(option) {
  const value = option && typeof option === 'object' ? option.value : option;
  return TIME_LIMIT_OPTIONS_MINUTES.includes(value) ? value : DEFAULT_TIME_LIMIT_MINUTES;
}

const MINUTES_PER_UNIT = { minutes: 1, hours: 60, days: 1440 };

/** Converts a value in 'minutes' | 'hours' | 'days' to minutes. NaN for a bad value or unit. */
export function toMinutes(value, unit) {
  const factor = MINUTES_PER_UNIT[unit];
  if (!factor) return NaN;
  // Number('') and Number(null) are 0, so reject blanks explicitly.
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return NaN;
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return n * factor;
}

/**
 * Checks what the PM typed for the time limit.
 * Only whole positive numbers whose minute value is in range are accepted.
 *
 * @param {{ value: *, unit: string }} entry
 * @returns {{ ok: true, minutes: number } | { ok: false, message: string }}
 */
export function timeLimitFromEntry(entry) {
  const { value, unit } = entry || {};
  const rangeText = `from ${MIN_TIME_LIMIT_MINUTES} minutes to ${MAX_TIME_LIMIT_MINUTES} minutes (30 days)`;
  const n = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, message: `Enter a whole number. The time limit can be ${rangeText}.` };
  }
  const minutes = toMinutes(n, unit);
  if (!Number.isInteger(minutes) || minutes < MIN_TIME_LIMIT_MINUTES || minutes > MAX_TIME_LIMIT_MINUTES) {
    return { ok: false, message: `The time limit must be ${rangeText}.` };
  }
  return { ok: true, minutes };
}

/** Words for a duration, e.g. 210 -> '3 hours 30 minutes', 1500 -> '1 day 1 hour'. */
export function describeDuration(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) return '';
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts = [];
  if (days) parts.push(plural(days, 'day'));
  if (hours) parts.push(plural(hours, 'hour'));
  if (mins) parts.push(plural(mins, 'minute'));
  return parts.join(' ');
}

/**
 * Reads the account id out of whatever UserPicker hands back: a user object
 * `{ id }`, or (defensively) a bare string. Returns '' when nothing is picked.
 */
export function accountIdFromPicker(picked) {
  if (!picked) return '';
  if (typeof picked === 'string') return picked;
  return typeof picked.id === 'string' ? picked.id : '';
}

/** Role code from a Select option (or a bare code). '' when not a known invite role. */
export function roleFromOption(option) {
  const value = option && typeof option === 'object' ? option.value : option;
  return INVITE_ROLES.includes(value) ? value : '';
}

/** How many players the round already has (PM included). */
export function playerCount(state) {
  return state && Array.isArray(state.players) ? state.players.length : 0;
}

/**
 * Can this person be invited with this role right now?
 *
 * @param {object} state        getRoundState result (players[] has role/done/isYou, no account ids).
 * @param {string} accountId    Picked user ('' when none).
 * @param {string} role         Picked role ('' when none).
 * @param {Array<{accountId: string, role: string}>} invitedHere
 *                              People already invited from this panel, used to catch duplicates.
 * @returns {{ allowed: boolean, reason: string|null }}
 */
export function inviteRule(state, accountId, role, invitedHere = []) {
  if (playerCount(state) >= MAX_PLAYERS) {
    return { allowed: false, reason: `An alignment can have at most ${MAX_PLAYERS} players.` };
  }
  if (!accountId) return { allowed: false, reason: 'Pick a person to invite.' };
  if (!role) return { allowed: false, reason: 'Pick a role for this person.' };
  if (invitedHere.some((p) => p.accountId === accountId && p.role === role)) {
    return { allowed: false, reason: 'This person is already invited with that role.' };
  }
  return { allowed: true, reason: null };
}

/**
 * Rows for the "who is in this round" list. Only the whitelisted player
 * flags are used (role, done, isYou, simulated); the server never sends
 * other players' account ids.
 */
export function summarizePlayers(state) {
  const players = state && Array.isArray(state.players) ? state.players : [];
  return players.map((p, index) => ({
    key: p.playerId || `player-${index}`,
    label: roleLabel(p.role),
    isYou: Boolean(p.isYou),
    simulated: Boolean(p.simulated),
    done: Boolean(p.done),
  }));
}
