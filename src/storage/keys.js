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

  // Prefix that matches every active-round key of one project, e.g.
  // "active-round#LIVE#SYM-". The trailing dash stops "SYM" matching "SYM2-1".
  // This lets "list my project's rounds" reuse the existing index, so
  // startRound needs no extra write.
  activeRoundProjectPrefix: (mode, projectKey) => ['active-round', mode, `${projectKey}-`].join(SEP),

  // Prefix that matches every active-round key of one mode across ALL
  // projects, e.g. "active-round#LIVE#". Used by the global page's
  // cross-project "my rounds" list.
  activeRoundModePrefix: (mode) => ['active-round', mode, ''].join(SEP),

  // Comparison engine records. One comparison and one decision per question,
  // read by exact key (strictly consistent). Examples are one array per round.
  comparison: (roundId, questionId) => ['comparison', roundId, questionId].join(SEP),
  decision: (roundId, questionId) => ['decision', roundId, questionId].join(SEP),
  examples: (roundId) => ['examples', roundId].join(SEP),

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
