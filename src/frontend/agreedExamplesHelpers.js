/**
 * Pure helpers for AgreedExamplesView (task 7.2, R-CE-6.1).
 *
 * No React or Forge imports, so jest can test them in plain Node.
 */

export const READ_ONLY_NOTE = 'Read-only: approved examples are stored on this issue for people and AI agents.';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** True for sandbox (Judge Mode) rounds. */
export function isJudgeState(state) {
  return Boolean(state && state.round && state.round.mode === 'JUDGE');
}

/**
 * Formats an ISO time as "1 May 2024, 10:00 UTC". Done by hand (UTC) so the
 * result is the same in every browser and in tests. Returns '' if invalid.
 */
export function formatApprovalDate(iso) {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/**
 * Builds the table rows' data. The question text comes from `questions`
 * (joined by questionId); when it is not available the label is "Question N",
 * where N is the order in which questions first appear in the examples.
 *
 * @returns {{ id: string, question: string, given: string, when: string, then: string }[]}
 */
export function buildRows(examples, questions) {
  const list = Array.isArray(examples) ? examples : [];
  const byId = new Map((Array.isArray(questions) ? questions : []).map((q) => [q && q.id, q]));
  const order = new Map();
  return list.map((e, i) => {
    const qid = e && e.questionId;
    if (!order.has(qid)) order.set(qid, order.size + 1);
    const q = byId.get(qid);
    const text = q && typeof q.text === 'string' && q.text.trim() ? q.text : `Question ${order.get(qid)}`;
    return {
      id: e && e.id ? String(e.id) : `example-${i}`,
      question: text,
      given: String((e && e.given) || ''),
      when: String((e && e.when) || ''),
      then: String((e && e.then) || ''),
    };
  });
}

/**
 * Chooses the data source and normalises it into one view model.
 *
 *  - JUDGE: the property is never written, so use `state.examples` (app
 *    storage) and the approver/date on `state.round`.
 *  - LIVE: use the `getAgreedExamples` result (`agreed`).
 *
 * @param {{ state?: object|null, agreed?: object|null }} input
 * @returns {{ source: 'JUDGE'|'LIVE', kind: 'OK'|'EMPTY'|'WARNING', warning: string,
 *   rows: object[], approvedBy: string|null, approvedAt: string, supersedes: string|null, sandbox: boolean }}
 */
export function buildViewModel({ state = null, agreed = null } = {}) {
  const questions = state && state.questions;
  const base = { rows: [], approvedBy: null, approvedAt: '', supersedes: null, version: 1, warning: '' };

  if (isJudgeState(state)) {
    const rows = buildRows(state.examples, questions);
    return {
      ...base,
      source: 'JUDGE',
      sandbox: true,
      kind: rows.length ? 'OK' : 'EMPTY',
      rows,
      version: 1,
      approvedBy: state.round.approvedBy || null,
      approvedAt: formatApprovalDate(state.round.approvedAt),
    };
  }

  const a = agreed || {};
  const version = Number.isInteger(a.version) && a.version >= 1 ? a.version : 1;
  const out = { ...base, source: 'LIVE', sandbox: false, version };
  if (a.unsupportedSchemaVersion) {
    return { ...out, kind: 'WARNING', warning: 'These examples were saved by a newer version of MindMerge and cannot be shown here.' };
  }
  if (a.malformed) {
    return { ...out, kind: 'WARNING', warning: 'The saved examples on this issue could not be read. Ask the PM to approve them again.' };
  }
  const rows = a.found ? buildRows(a.examples, questions) : [];
  if (!rows.length) return { ...out, kind: 'EMPTY' };
  return {
    ...out,
    kind: 'OK',
    rows,
    version,
    approvedBy: a.approvedBy || null,
    approvedAt: formatApprovalDate(a.approvedAt),
    supersedes: a.supersedes || null,
  };
}

/** True when the view must fetch `getAgreedExamples` itself (LIVE, nothing passed in). */
export function needsFetch({ state, agreed }) {
  return !isJudgeState(state) && !agreed;
}
