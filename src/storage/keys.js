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

  // Audit entries are append-only and listed by prefix. Eventual consistency
  // is acceptable here because audit reads never drive a decision.
  audit: (roundId, createdAt, entryId) => ['audit', roundId, createdAt, entryId].join(SEP),
  auditPrefix: (roundId) => ['audit', roundId, ''].join(SEP),
};

/** Deterministic answer ID: one answer per (round, question, player). */
export function answerId(roundId, questionId, playerId) {
  return `${roundId}:${questionId}:${playerId}`;
}

/** Deterministic player ID: one player row per (round, account, role). */
export function playerId(roundId, accountId, role) {
  return `${roundId}:${accountId}:${role}`;
}
