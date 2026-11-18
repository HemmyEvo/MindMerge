/**
 * Round list logic for the Home screen (pure, no DOM, no network).
 *
 * Works on the items returned by the `listAllMyRounds` resolver:
 *   { issueKey, projectKey, status, mode, updatedAt, timerEndsAt,
 *     isPm, viewerRoles, needsMyAnswer }
 */
import { statusLabel, formatRemaining } from '../shared/helpers';

/** Options for the status group filter. `value` is what filters carry. */
export const STATUS_GROUPS = [
  { value: 'ALL', label: 'All' },
  { value: 'NEEDS_MY_ANSWER', label: 'Needs my answer' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'READY_TO_REVIEW', label: 'Ready to review' },
  { value: 'PREPARING', label: 'Preparing' },
];

/**
 * Which group a round belongs to (never 'ALL').
 * A round waiting on the viewer's answer is always "Needs my answer".
 */
export function statusGroupOf(round) {
  if (!round) return 'IN_PROGRESS';
  if (round.needsMyAnswer === true) return 'NEEDS_MY_ANSWER';
  switch (round.status) {
    case 'DRAFT':
      return 'PREPARING';
    case 'REVEALED':
    case 'RESOLVING':
      return 'READY_TO_REVIEW';
    default:
      // OPEN (already answered) and CLOSED (comparing) are still running.
      return 'IN_PROGRESS';
  }
}

function asList(rounds) {
  return Array.isArray(rounds) ? rounds : [];
}

/**
 * Apply filters: { group, role: 'ALL'|'PM'|'PLAYER', project, text }.
 * Missing or 'ALL'/empty values match everything. Returns a new array.
 */
export function filterRounds(rounds, filters) {
  const f = filters || {};
  const group = f.group || 'ALL';
  const role = f.role || 'ALL';
  const project = f.project || 'ALL';
  const text = String(f.text || '').trim().toLowerCase();

  return asList(rounds).filter((r) => {
    if (group !== 'ALL' && statusGroupOf(r) !== group) return false;
    if (role === 'PM' && r.isPm !== true) return false;
    // "I am a player" means the viewer holds at least one player role.
    if (role === 'PLAYER' && !(Array.isArray(r.viewerRoles) && r.viewerRoles.length > 0)) {
      return false;
    }
    if (project !== 'ALL' && r.projectKey !== project) return false;
    if (text && !String(r.issueKey || '').toLowerCase().includes(text)) return false;
    return true;
  });
}

function timeOf(value) {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** "Your turn" rounds first, then newest update first. Returns a new array. */
export function sortRounds(rounds) {
  return asList(rounds)
    .slice()
    .sort((a, b) => {
      const an = a.needsMyAnswer === true ? 1 : 0;
      const bn = b.needsMyAnswer === true ? 1 : 0;
      if (an !== bn) return bn - an;
      return timeOf(b.updatedAt) - timeOf(a.updatedAt);
    });
}

/** Unique project keys, sorted A to Z. */
export function projectOptions(rounds) {
  const keys = new Set();
  for (const r of asList(rounds)) {
    if (r && r.projectKey) keys.add(r.projectKey);
  }
  return Array.from(keys).sort();
}

const TONES = {
  DRAFT: 'neutral',
  OPEN: 'info',
  CLOSED: 'warning',
  REVEALED: 'success',
  RESOLVING: 'success',
};

/**
 * Display data for a card's status chip.
 * @returns {{ label: string, tone: string, remainingText: string|null, yourTurn: boolean }}
 */
export function chipFor(round, nowMs) {
  const r = round || {};
  // Only an OPEN round has a countdown; "Time is up" comes from formatRemaining.
  const remainingText = r.status === 'OPEN' ? formatRemaining(r.timerEndsAt, nowMs) : null;
  return {
    label: statusLabel(r.status),
    tone: TONES[r.status] || 'neutral',
    remainingText,
    yourTurn: r.status === 'OPEN' && r.needsMyAnswer === true,
  };
}
