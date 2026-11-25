/**
 * Pure helpers for the reveal screen (comparison-engine task 4.4).
 *
 * No React or Forge imports on purpose, so jest can test them in plain Node.
 * Display rules live here; RevealView.jsx only lays things out.
 */
import { roleLabel } from './playerInviteHelpers';

/** Verdict -> Lozenge appearance (design.md, "UI"). */
const VERDICT_APPEARANCE = {
  AGREED: 'success',
  DIFFERENT: 'removed',
  UNCLEAR: 'moved',
};

/** Verdict -> short label shown inside the Lozenge. */
const VERDICT_LABELS = {
  AGREED: 'Agreed',
  DIFFERENT: 'Different',
  UNCLEAR: 'Unclear',
};

const IMPACT_APPEARANCE = {
  CRITICAL: 'removed',
  HIGH: 'removed',
  MEDIUM: 'moved',
  NEEDS_REVIEW: 'moved',
  LOW: 'success',
};

const IMPACT_LABELS = {
  CRITICAL: 'Critical impact',
  HIGH: 'High impact',
  MEDIUM: 'Medium impact',
  LOW: 'Low impact',
  NEEDS_REVIEW: 'Needs review',
};

/** Lozenge appearance for an impact level (Task 3.4). */
export function impactAppearance(impact) {
  return IMPACT_APPEARANCE[impact] || 'default';
}

/**
 * Human label for an impact rating on Reveal, appending cited sources when
 * present (e.g. "High impact · backed by BUG-512"). Returns '' when absent.
 */
export function impactLabel(question) {
  const impact = question && question.impact;
  if (!impact || !IMPACT_LABELS[impact]) return '';
  const base = IMPACT_LABELS[impact];
  const citations = Array.isArray(question.impactCitations) ? question.impactCitations.filter(Boolean) : [];
  if (citations.length === 0) return base;
  return `${base} · backed by ${citations.join(', ')}`;
}

/** The verdicts a PM may pick in the "Override" select. */
export const OVERRIDE_VERDICTS = ['AGREED', 'DIFFERENT', 'UNCLEAR'];

/** Statuses in which the server accepts overrides (R-CE-3.1, R-CE-3.2). */
const OVERRIDABLE_STATUSES = ['REVEALED', 'RESOLVING'];

/** Lozenge appearance for a verdict. Unknown values fall back to "default". */
export function verdictAppearance(verdict) {
  return VERDICT_APPEARANCE[verdict] || 'default';
}

/** Human label for a verdict. Unknown values are shown as they are. */
export function verdictLabel(verdict) {
  return VERDICT_LABELS[verdict] || String(verdict || 'Unknown');
}

/** Select options for the PM override control. */
export const OVERRIDE_OPTIONS = OVERRIDE_VERDICTS.map((v) => ({ label: verdictLabel(v), value: v }));

/** Counts per verdict for the summary row. Missing counts become 0. */
export function summaryItems(summary) {
  const s = summary || {};
  return OVERRIDE_VERDICTS.map((verdict) => {
    const count = Number(s[verdict]) || 0;
    return {
      verdict,
      count,
      appearance: verdictAppearance(verdict),
      // Example: "2 Different".
      text: `${count} ${verdictLabel(verdict)}`,
    };
  });
}

/** True when the round status still allows overrides. */
export function canOverrideInStatus(status) {
  return OVERRIDABLE_STATUSES.includes(status);
}

/**
 * Which override controls to show for one question.
 *  - "Actually the same": any viewer (the server checks they are invited),
 *    only for DIFFERENT / UNCLEAR questions (R-CE-3.1).
 *  - PM select: only the PM (R-CE-3.2), for every verdict.
 * Both are hidden once the round is DONE. The server enforces all of this
 * again; hiding is only to keep the screen honest.
 *
 * @returns {{ showActuallySame: boolean, showPmOverride: boolean }}
 */
export function overrideControls(state, question) {
  const status = state && state.round ? state.round.status : null;
  if (!canOverrideInStatus(status) || !question) {
    return { showActuallySame: false, showPmOverride: false };
  }
  return {
    showActuallySame: question.verdict === 'DIFFERENT' || question.verdict === 'UNCLEAR',
    showPmOverride: !!(state && state.isPm),
  };
}

/** True when a human changed the AI's verdict (R-CE-3.3). */
export function isOverridden(question) {
  return !!(question && question.overriddenBy);
}

/** Text for the "AI said X" note, or null when the verdict was not overridden. */
export function aiSaidText(question) {
  return isOverridden(question) ? `AI said ${verdictLabel(question.aiVerdict)}` : null;
}

/**
 * Display info for one answer row.
 * Real people are rendered with <User accountId>. Simulated teammates have no
 * Atlassian account, so we show "<Role> (simulated)" as text instead.
 */
export function answerAuthor(answer) {
  const a = answer || {};
  const role = roleLabel(a.role);
  if (a.accountId) {
    return { kind: 'user', accountId: a.accountId, role, isYou: !!a.isYou };
  }
  // Judge Mode sends a friendly name for simulated teammates ("Sim PM").
  const named = a.simulated && typeof a.displayLabel === 'string' && a.displayLabel.trim();
  return {
    kind: 'text',
    label: named ? a.displayLabel.trim() : a.simulated ? `${role} (simulated)` : role,
    role,
    isYou: !!a.isYou,
  };
}

/** Heading for a group card, e.g. "Outcome 1: Order is rejected". The outcome text comes from the AI judge. */
export function groupTitle(group, index) {
  const outcome = group && group.outcome ? String(group.outcome) : 'No outcome given';
  return `Outcome ${index + 1}: ${outcome}`;
}
