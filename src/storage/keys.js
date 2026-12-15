/**
 * Key builders for the Forge Key-Value Store.
 *
 * Why deterministic keys: the KVS `get` call is strictly consistent, while
 * `query` is only eventually consistent. Blindness checks and auto-close
 * decisions must never act on stale data, so every record the app needs for
 * those decisions is read by its exact key, never by a query. Deterministic
 * keys also make every write an idempotent upsert, which keeps retries safe
 * (R-RE-1.3).
 *
 * Keys only need to be unique per app installation (Forge namespaces storage).
 */

const SEP = '#';

export const keys = {
  round: (roundId) => ['round', roundId].join(SEP),
  players: (roundId) => ['players', roundId].join(SEP),
  questions: (roundId) => ['questions', roundId].join(SEP),
  answer: (roundId, questionId, playerId) => ['answer', roundId, questionId, playerId].join(SEP),

  // Index: the active round for an issue. The mode is part of the key, so a
  // JUDGE sandbox can never be mistaken for a LIVE round (R-RE-1.4).
  activeRound: (mode, issueKey) => ['active-round', mode, issueKey].join(SEP),

  // PM skip record for an issue (M9).
  roundSkip: (issueKey) => ['round-skip', issueKey].join(SEP),
  roundSkipPrefix: () => ['round-skip', ''].join(SEP),

  // Cached AI risk suggestions for an issue (CR-1), keyed by issueKey.
  aiSuggestions: (issueKey) => ['ai-suggestions', issueKey].join(SEP),
  aiSuggestionsPrefix: () => ['ai-suggestions', ''].join(SEP),

  // Site/project settings record (read & saved by SettingsView).
  settings: (scopeKey = 'default') => ['settings', scopeKey].join(SEP),

  // Prefix that matches every active-round key of one project, e.g.
  // "active-round#LIVE#SYM-". The trailing dash stops "SYM" matching "SYM2-1".
  // This lets "list my project's rounds" reuse the existing index, so
  // startRound needs no extra write.
  activeRoundProjectPrefix: (mode, projectKey) => ['active-round', mode, `${projectKey}-`].join(SEP),

  // Prefix that matches every active-round key of one mode across ALL
  // projects, e.g. "active-round#LIVE#". Used by the global page's
  // cross-project "my rounds" list.
  activeRoundModePrefix: (mode) => ['active-round', mode, ''].join(SEP),

  // Judge Mode: one sandbox round per viewer. Holds { roundId }. It is keyed by
  // account (not issue) so two viewers never share the JUDGE-SAMPLE round.
  judgeRound: (accountId) => ['judge-round', accountId].join(SEP),

  // Comparison engine records. One comparison and one decision per question,
  // read by exact key (strictly consistent). Examples are one array per round.
  comparison: (roundId, questionId) => ['comparison', roundId, questionId].join(SEP),
  decision: (roundId, questionId) => ['decision', roundId, questionId].join(SEP),
  examples: (roundId) => ['examples', roundId].join(SEP),

  // Test check records (test-and-bug-check spec). One record per check id, so
  // a retried worker overwrites instead of duplicating.
  testCheck: (checkId) => ['test-check', checkId].join(SEP),
  testCheckTests: (checkId) => ['test-check-tests', checkId].join(SEP),
  testCheckResult: (checkId) => ['test-check-result', checkId].join(SEP),
  // Pointer { checkId } to the newest check of an issue.
  testCheckLatest: (issueKey) => ['test-check-latest', issueKey].join(SEP),
  // History entry, listed by prefix (display only, eventually consistent).
  testCheckIssue: (issueKey, createdAt, checkId) =>
    ['test-check-issue', issueKey, createdAt, checkId].join(SEP),
  // Trailing separator stops "SYM-1" matching "SYM-10".
  testCheckIssuePrefix: (issueKey) => ['test-check-issue', issueKey, ''].join(SEP),
  // Check ids waiting for approved examples, read by exact key.
  testCheckWaiting: (issueKey) => ['test-check-waiting', issueKey].join(SEP),

  // Bug check records: keyed by the bug's issue ID so trigger retries are no-ops.
  bugCheck: (bugIssueId) => ['bug-check', bugIssueId].join(SEP),
  // Pointer { bugIssueId } so the panel, which knows the bug key, can find the record.
  bugCheckByKey: (bugKey) => ['bug-check-key', bugKey].join(SEP),

  // MCP connection record: one per account, read by exact key.
  mcpConnection: (accountId) => ['mcp-connection', accountId].join(SEP),

  // Audit entries are append-only and listed by prefix. Eventual consistency
  // is acceptable here because audit reads never drive a decision.
  audit: (roundId, createdAt, entryId) => ['audit', roundId, createdAt, entryId].join(SEP),
  auditPrefix: (roundId) => ['audit', roundId, ''].join(SEP),
};

/** Deterministic answer ID: one answer per (round, question, player). */
export function answerId(roundId, questionId, playerId) {
  return `${roundId}:${questionId}:${playerId}`;
}

/** Deterministic comparison ID: one comparison per (round, question) (R-CE-1.3). */
export function comparisonId(roundId, questionId) {
  return `${roundId}:${questionId}`;
}

/** Deterministic decision ID: one PM decision per (round, question). */
export function decisionId(roundId, questionId) {
  return `${roundId}:${questionId}`;
}

/** Deterministic example ID: one example per (round, question, position). */
export function exampleId(roundId, questionId, position) {
  return `${roundId}:${questionId}:${position}`;
}

/** Deterministic player ID: one player row per (round, account, role). */
export function playerId(roundId, accountId, role) {
  return `${roundId}:${accountId}:${role}`;
}
