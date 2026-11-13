/**
 * Forge Key-Value Store implementation of the Symmetry repository (R-RE-1.1).
 *
 * Data layout (one record per key, see keys.js):
 *   round#<roundId>                          round record (status, mode, context, risk, ...)
 *   players#<roundId>                        array of player records (written only by the PM / app)
 *   questions#<roundId>                      array of question records
 *   answer#<roundId>#<questionId>#<playerId> one answer per player per question
 *   active-round#<mode>#<issueKey>           { roundId } index for the issue's current round
 *   audit#<roundId>#<isoTime>#<entryId>      append-only audit entries
 *
 * Why answers get their own keys: several players submit at the same time.
 * If all answers lived in one record, two simultaneous writes could overwrite
 * each other. Separate keys mean each player only ever writes their own key.
 *
 * Storage calls run with the app's own permissions (KVS has no user mode).
 * That is fine: this is internal app storage, and every read is filtered
 * through the service layer's permission and blindness checks.
 *
 * The `kvs` client is injected so tests can pass an in-memory fake.
 */
import { keys, answerId, comparisonId, decisionId, exampleId } from './keys';

/** Upper bound for one project's round list (one KVS query page). */
const MAX_LISTED_ROUNDS = 100;

/**
 * @param {object} deps
 * @param {object} deps.kvs              The `kvs` export of @forge/kvs (or a fake).
 * @param {object} deps.WhereConditions  The `WhereConditions` export of @forge/kvs (or a fake).
 */
export function createKvsRepository({ kvs, WhereConditions }) {
  /** Reads a key, returning `fallback` when the key does not exist. */
  async function getOr(key, fallback) {
    const value = await kvs.get(key);
    return value === undefined || value === null ? fallback : value;
  }

  /**
   * Looks up whether a round is a JUDGE sandbox (R-RE-1.4). Child records copy
   * the flag from their round, exactly like the SQL repository does.
   */
  async function isSandboxRound(roundId) {
    const round = await getOr(keys.round(roundId), null);
    return Boolean(round && round.mode === 'JUDGE');
  }

  return {
    // ---- Rounds ----------------------------------------------------------
    async getRound(roundId) {
      return getOr(keys.round(roundId), null);
    },

    /** Upsert by round id. Applies the same defaults as the SQL repository (R-RE-1.2). */
    async saveRound(round) {
      const now = new Date().toISOString();
      const stored = {
        ...round,
        mode: round.mode || 'LIVE',
        status: round.status || 'DRAFT',
        // Sandbox marker: JUDGE rounds are always flagged (R-RE-1.4).
        sandbox: round.mode === 'JUDGE',
        createdAt: round.createdAt || now,
        updatedAt: round.updatedAt || now,
      };
      await kvs.set(keys.round(round.id), stored);
      return stored;
    },

    // ---- Active round index ----------------------------------------------
    async getActiveRoundId(mode, issueKey) {
      const entry = await getOr(keys.activeRound(mode, issueKey), null);
      return entry ? entry.roundId : null;
    },

    async setActiveRoundId(mode, issueKey, roundId) {
      await kvs.set(keys.activeRound(mode, issueKey), { roundId });
    },

    /**
     * Lists the active-round index entries of one project: [{ issueKey, roundId }].
     * Uses a prefix query on the same keys setActiveRoundId writes, so no
     * second index can drift out of sync. Query results are eventually
     * consistent, which is fine: this only feeds a "pick a round" list, and
     * the service re-reads each round by exact key and re-checks membership.
     */
    async listActiveRounds(mode, projectKey) {
      const prefix = keys.activeRoundProjectPrefix(mode, projectKey);
      const page = await kvs
        .query()
        .where('key', WhereConditions.beginsWith(prefix))
        .limit(MAX_LISTED_ROUNDS)
        .getMany();
      return (page.results || [])
        .filter((item) => item && item.value && item.value.roundId && typeof item.key === 'string')
        .map((item) => ({
          // The key is "active-round#<mode>#<issueKey>"; the issue key is everything after the second '#'.
          issueKey: item.key.slice(`active-round#${mode}#`.length),
          roundId: item.value.roundId,
        }));
    },

    // ---- Players ---------------------------------------------------------
    async getPlayers(roundId) {
      return getOr(keys.players(roundId), []);
    },

    /** Replaces the round's player list. simulated is always a boolean (R-RE-7.3). */
    async savePlayers(roundId, players) {
      const sandbox = await isSandboxRound(roundId);
      const stored = players.map((player) => ({
        ...player,
        roundId,
        sandbox,
        simulated: Boolean(player.simulated),
        done: Boolean(player.done),
      }));
      await kvs.set(keys.players(roundId), stored);
      return stored;
    },

    // ---- Questions -------------------------------------------------------
    async getQuestions(roundId) {
      return getOr(keys.questions(roundId), []);
    },

    /** Replaces the round's question list, numbering positions from 1 when missing. */
    async saveQuestions(roundId, questions) {
      const sandbox = await isSandboxRound(roundId);
      const stored = questions.map((question, index) => ({
        ...question,
        roundId,
        sandbox,
        position: question.position === undefined ? index + 1 : question.position,
      }));
      await kvs.set(keys.questions(roundId), stored);
      return stored;
    },

    // ---- Answers ---------------------------------------------------------
    async getAnswer(roundId, questionId, playerIdValue) {
      return getOr(keys.answer(roundId, questionId, playerIdValue), null);
    },

    /** Upsert: the key is deterministic, so a retry overwrites, never duplicates. */
    async saveAnswer(answer) {
      const stored = {
        ...answer,
        id: answerId(answer.roundId, answer.questionId, answer.playerId),
        sandbox: await isSandboxRound(answer.roundId),
        submittedAt: answer.submittedAt || new Date().toISOString(),
      };
      await kvs.set(keys.answer(answer.roundId, answer.questionId, answer.playerId), stored);
      return stored;
    },

    /**
     * Loads every answer for the given questions and players by exact key.
     * At most 5 questions x 5 players = 25 strictly consistent reads.
     */
    async getAnswers(roundId, questions, players) {
      const lookups = [];
      for (const question of questions) {
        for (const player of players) {
          lookups.push(getOr(keys.answer(roundId, question.id, player.id), null));
        }
      }
      const results = await Promise.all(lookups);
      return results.filter(Boolean);
    },

    // ---- Comparisons (server-side; contains labelMap, see comparisonRecords.js) ----
    async getComparison(roundId, questionId) {
      return getOr(keys.comparison(roundId, questionId), null);
    },

    /** Upsert: deterministic id/key, so a retried worker overwrites, never duplicates (R-CE-1.3). */
    async saveComparison(comparison) {
      const stored = {
        ...comparison,
        id: comparisonId(comparison.roundId, comparison.questionId),
        verdict: comparison.verdict || comparison.aiVerdict,
        overriddenBy: comparison.overriddenBy || null,
        fallback: Boolean(comparison.fallback),
        sandbox: await isSandboxRound(comparison.roundId),
      };
      await kvs.set(keys.comparison(comparison.roundId, comparison.questionId), stored);
      return stored;
    },

    /** Strict reads by exact key, one per question (at most 5). */
    async listComparisons(roundId) {
      const questions = await getOr(keys.questions(roundId), []);
      const results = await Promise.all(questions.map((q) => getOr(keys.comparison(roundId, q.id), null)));
      return results.filter(Boolean);
    },

    // ---- Decisions -------------------------------------------------------
    async getDecision(roundId, questionId) {
      return getOr(keys.decision(roundId, questionId), null);
    },

    async saveDecision(decision) {
      const stored = {
        ...decision,
        id: decisionId(decision.roundId, decision.questionId),
        chosenAnswerId: decision.chosenAnswerId || null,
        customText: decision.customText || null,
        sandbox: await isSandboxRound(decision.roundId),
      };
      await kvs.set(keys.decision(decision.roundId, decision.questionId), stored);
      return stored;
    },

    async listDecisions(roundId) {
      const questions = await getOr(keys.questions(roundId), []);
      const results = await Promise.all(questions.map((q) => getOr(keys.decision(roundId, q.id), null)));
      return results.filter(Boolean);
    },

    // ---- Examples --------------------------------------------------------
    async listExamples(roundId) {
      return getOr(keys.examples(roundId), []);
    },

    /**
     * Replaces the round's example list. Ids are deterministic per
     * (round, question, position), so re-running a draft job gives the same ids.
     */
    async saveExamples(roundId, examples) {
      const sandbox = await isSandboxRound(roundId);
      const stored = examples.map((example) => ({
        ...example,
        id: exampleId(roundId, example.questionId, example.position),
        roundId,
        sandbox,
      }));
      await kvs.set(keys.examples(roundId), stored);
      return stored;
    },

    // ---- Audit -----------------------------------------------------------
    /** Idempotent: the key is built from the entry id and time, so a retry overwrites itself. */
    async appendAudit(entry) {
      const stored = { ...entry, sandbox: Boolean(entry.sandbox) };
      await kvs.set(keys.audit(entry.roundId || 'none', entry.createdAt, entry.id), stored);
      return stored;
    },

    /** Lists audit entries for a round, oldest first (eventually consistent; display only). */
    async listAudit(roundId, limit = 50) {
      const page = await kvs
        .query()
        .where('key', WhereConditions.beginsWith(keys.auditPrefix(roundId)))
        .limit(limit)
        .getMany();
      return (page.results || [])
        .map((item) => item.value)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    },
  };
}
