/**
 * Repository factory (R-RE-1.1).
 *
 * Services only talk to the repository interface below, never to a storage
 * SDK directly. That keeps a later switch to Forge SQL a one-file change and
 * lets tests run against an in-memory store.
 *
 * Interface (all methods async):
 *   getRound(roundId)                         -> round | null
 *   saveRound(round)                          -> round
 *   getActiveRoundId(mode, issueKey)          -> roundId | null
 *   setActiveRoundId(mode, issueKey, roundId)
 *   deleteAllLiveRounds()                    -> { deleted } (KVS only; deletes LIVE rounds, never JUDGE)
 *   findActiveLiveRound(issueKey)             -> round | null (LIVE only, not DONE; JUDGE never returned)
 *   listActiveRounds(mode, projectKey)        -> [{ issueKey, roundId }] (index entries only)
 *   listAllActiveRounds(mode)                 -> { entries: [{ issueKey, roundId }], truncated } (all projects, max 200 entries)
 *   getJudgeRoundId(accountId)                -> roundId | null (Judge Mode: the viewer's sandbox round)
 *   setJudgeRoundId(accountId, roundId)
 *   deleteJudgeRoundId(accountId)             -> removes the viewer's Judge index key
 *   deleteJudgeRound(roundId)                 -> deletes every key of a JUDGE round; throws for LIVE or missing rounds
 *   getPlayers(roundId)                       -> player[]
 *   savePlayers(roundId, players)             -> player[]
 *   getQuestions(roundId)                     -> question[]
 *   saveQuestions(roundId, questions)         -> question[]
 *   getAnswer(roundId, questionId, playerId)  -> answer | null
 *   saveAnswer(answer)                        -> answer   (idempotent upsert)
 *   getAnswers(roundId, questions, players)   -> answer[] (strictly consistent)
 *   getComparison(roundId, questionId)        -> comparison | null (SERVER-ONLY: has labelMap)
 *   saveComparison(comparison)                -> comparison (upsert, id "<roundId>:<questionId>")
 *   listComparisons(roundId)                  -> comparison[]
 *   getDecision / saveDecision / listDecisions   same shape, id "<roundId>:<questionId>"
 *   listExamples(roundId)                     -> example[]
 *   saveExamples(roundId, examples)           -> example[] (id "<roundId>:<questionId>:<position>")
 *   getTestCheck(checkId) / saveTestCheck(check)            -> test check | null / check (upsert by check.id)
 *   getReportedTests(checkId) / saveReportedTests(checkId, tests) -> test[] (one record per check)
 *   getTestCheckResult(checkId) / saveTestCheckResult(checkId, result) -> result | null / result
 *   getLatestTestCheckId(issueKey) / setLatestTestCheckId(issueKey, checkId) -> checkId | null
 *   addTestCheckHistory(issueKey, entry)      -> entry ({ checkId, createdAt, status }; upsert)
 *   listTestCheckHistory(issueKey, limit)     -> entry[] newest first (limit at most 100)
 *   getWaitingTestChecks(issueKey) / setWaitingTestChecks(issueKey, checkIds) -> checkId[]
 *   getBugCheck(bugIssueId) / saveBugCheck(check) -> bug check | null / check (upsert by check.bugIssueId)
 *   getBugCheckIdByKey(bugKey) / setBugCheckIdByKey(bugKey, bugIssueId) -> bugIssueId | null
 *   getMcpConnection(accountId) / saveMcpConnection(record) -> { accountId, firstCallAt, lastCallAt } | null / record (upsert by record.accountId)
 *   appendAudit(entry)                        -> entry
 *   listAudit(roundId, limit)                 -> entry[]
 *
 * v1 uses the Forge Key-Value Store (the fallback allowed by tech.md). A Forge
 * SQL implementation can be added behind this same interface later.
 */
import { kvs, WhereConditions } from '@forge/kvs';
import { createKvsRepository } from './kvsRepository';

let defaultRepository = null;

/** Returns the app-wide repository, creating it on first use. */
export function getRepository() {
  if (!defaultRepository) {
    defaultRepository = createKvsRepository({ kvs, WhereConditions });
  }
  return defaultRepository;
}

/**
 * Replaces the app-wide repository (pass null to reset to the KVS default).
 * Used by tests to inject an in-memory fake, and later by a Forge SQL
 * implementation if it is adopted. Production code should not call this.
 */
export function setRepository(repository) {
  defaultRepository = repository;
}
