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
import { isActiveLiveRound } from './activeRound';

/** Upper bound for one project's round list (one KVS query page). */
const MAX_LISTED_ROUNDS = 100;

/**
 * Forge `kvs.query().limit()` accepts at most 100 (default 10). A larger
 * limit throws, so bigger scans must page: `.cursor(after)` continues a
 * query and `getMany()` returns `{ results, nextCursor }`.
 */
const KVS_PAGE_SIZE = 100;

/** Cap for the cross-project scan used by the global page (R-GP-18.3). */
const MAX_ALL_ACTIVE_ROUNDS = 200;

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
     * Deletes every LIVE round record and its related child records.
     *
     * Judge sandbox rounds and all non-round app records are deliberately
     * excluded. Each round is deleted only after the round record has been
     * verified as LIVE, so a malformed or stale key cannot remove a Judge round.
     */
    async deleteAllLiveRounds() {
      const liveRounds = [];
      let cursor;
      do {
        let query = kvs
          .query()
          .where('key', WhereConditions.beginsWith('round#'))
          .limit(KVS_PAGE_SIZE);
        if (cursor !== undefined) query = query.cursor(cursor);
        const page = await query.getMany();
        for (const item of page.results || []) {
          const round = item && item.value;
          if (round && round.mode === 'LIVE') liveRounds.push(round);
        }
        cursor = page.nextCursor;
      } while (cursor);

      let deleted = 0;
      for (const round of liveRounds) {
        const roundId = round.id;
        const stored = await getOr(keys.round(roundId), null);
        if (!stored || stored.mode !== 'LIVE') continue;

        const questions = await getOr(keys.questions(roundId), []);
        const players = await getOr(keys.players(roundId), []);
        const toDelete = [
          keys.players(roundId),
          keys.questions(roundId),
          keys.examples(roundId),
        ];

        for (const question of questions) {
          toDelete.push(keys.comparison(roundId, question.id), keys.decision(roundId, question.id));
          for (const player of players) {
            toDelete.push(keys.answer(roundId, question.id, player.id));
          }
        }

        let auditCursor;
        do {
          let auditQuery = kvs
            .query()
            .where('key', WhereConditions.beginsWith(keys.auditPrefix(roundId)))
            .limit(KVS_PAGE_SIZE);
          if (auditCursor !== undefined) auditQuery = auditQuery.cursor(auditCursor);
          const auditPage = await auditQuery.getMany();
          for (const item of auditPage.results || []) toDelete.push(item.key);
          auditCursor = auditPage.nextCursor;
        } while (auditCursor);

        for (const key of toDelete) await kvs.delete(key);
        await kvs.delete(keys.round(roundId));
        deleted += 1;
      }

      let activeCursor;
      do {
        let activeQuery = kvs
          .query()
          .where('key', WhereConditions.beginsWith(keys.activeRoundModePrefix('LIVE')))
          .limit(KVS_PAGE_SIZE);
        if (activeCursor !== undefined) activeQuery = activeQuery.cursor(activeCursor);
        const activePage = await activeQuery.getMany();
        for (const item of activePage.results || []) await kvs.delete(item.key);
        activeCursor = activePage.nextCursor;
      } while (activeCursor);

      return { deleted };
    },

    /**
     * Returns the issue's active LIVE round, or null (R-MCP-2.7). Used by MCP
     * and Rovo tools. It reads only the LIVE index entry and re-checks the
     * round's own mode, so a JUDGE sandbox round can never be returned.
     */
    async findActiveLiveRound(issueKey) {
      const roundId = await this.getActiveRoundId('LIVE', issueKey);
      if (!roundId) return null;
      const round = await getOr(keys.round(roundId), null);
      return isActiveLiveRound(round) ? round : null;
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

    /**
     * Lists the active-round index entries of one mode across all projects
     * (global page "my rounds"). Reads at most MAX_ALL_ACTIVE_ROUNDS entries
     * in at most 2 pages of KVS_PAGE_SIZE, following the KVS cursor; if the
     * second page still has a next cursor, `truncated` is true.
     * Same eventual-consistency note as listActiveRounds: the service
     * re-reads each round by exact key.
     * @returns {Promise<{ entries: Array<{issueKey: string, roundId: string}>, truncated: boolean }>}
     */
    async listAllActiveRounds(mode) {
      const prefix = keys.activeRoundModePrefix(mode);
      // At most 2 pages of KVS_PAGE_SIZE (2 x 100 = MAX_ALL_ACTIVE_ROUNDS).
      const maxPages = Math.ceil(MAX_ALL_ACTIVE_ROUNDS / KVS_PAGE_SIZE);
      const results = [];
      let nextCursor;
      for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
        let query = kvs
          .query()
          .where('key', WhereConditions.beginsWith(prefix))
          .limit(KVS_PAGE_SIZE);
        // Page 2 onward resumes after the previous page.
        if (nextCursor) query = query.cursor(nextCursor);
        const page = await query.getMany();
        results.push(...(page.results || []));
        nextCursor = page.nextCursor;
        // No cursor means there are no more matching keys.
        if (!nextCursor) break;
      }
      const valid = results
        .filter((item) => item && item.value && item.value.roundId && typeof item.key === 'string')
        .map((item) => ({
          issueKey: item.key.slice(prefix.length),
          roundId: item.value.roundId,
        }));
      return {
        entries: valid.slice(0, MAX_ALL_ACTIVE_ROUNDS),
        // Truncated only when the last page read still had more keys.
        // The cursor itself is never returned or stored.
        truncated: Boolean(nextCursor),
      };
    },

    // ---- Judge Mode index (one sandbox round per viewer) -------------------
    async getJudgeRoundId(accountId) {
      const entry = await getOr(keys.judgeRound(accountId), null);
      return entry ? entry.roundId : null;
    },

    /** Removes the viewer's Judge index key (used by reset). */
    async deleteJudgeRoundId(accountId) {
      await kvs.delete(keys.judgeRound(accountId));
    },

    /**
     * Deletes every key of one Judge sandbox round (Judge Mode reset).
     * Refuses anything that is not a JUDGE round, so LIVE data can never be
     * removed by this path.
     */
    async deleteJudgeRound(roundId) {
      const round = await getOr(keys.round(roundId), null);
      if (!round) throw new Error('Cannot delete: round not found.');
      if (round.mode !== 'JUDGE') throw new Error('Cannot delete: only JUDGE rounds can be deleted.');

      // Build child keys from the stored question and player lists.
      const questions = await getOr(keys.questions(roundId), []);
      const players = await getOr(keys.players(roundId), []);
      const toDelete = [keys.players(roundId), keys.questions(roundId), keys.examples(roundId)];
      for (const q of questions) {
        toDelete.push(keys.comparison(roundId, q.id), keys.decision(roundId, q.id));
        for (const p of players) toDelete.push(keys.answer(roundId, q.id, p.id));
      }

      // Collect audit keys first, then delete, so deleting never disturbs paging.
      let cursor;
      do {
        let query = kvs
          .query()
          .where('key', WhereConditions.beginsWith(keys.auditPrefix(roundId)))
          .limit(KVS_PAGE_SIZE);
        if (cursor !== undefined) query = query.cursor(cursor);
        const page = await query.getMany();
        for (const item of page.results || []) toDelete.push(item.key);
        cursor = page.nextCursor;
      } while (cursor);

      for (const key of toDelete) await kvs.delete(key);
      // The round record goes last: if a delete fails midway, a retry can still find the round.
      await kvs.delete(keys.round(roundId));
    },

    async setJudgeRoundId(accountId, roundId) {
      await kvs.set(keys.judgeRound(accountId), { roundId });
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

    // ---- Test checks (test-and-bug-check spec) -----------------------------
    // Every write is an upsert on a deterministic key, so a retry overwrites.
    async getTestCheck(checkId) {
      return getOr(keys.testCheck(checkId), null);
    },

    async saveTestCheck(check) {
      await kvs.set(keys.testCheck(check.id), check);
      return check;
    },

    /** One record per check: at most 50 tests and 60,000 characters (R-TB-1.8). */
    async getReportedTests(checkId) {
      return getOr(keys.testCheckTests(checkId), []);
    },

    async saveReportedTests(checkId, tests) {
      await kvs.set(keys.testCheckTests(checkId), tests);
      return tests;
    },

    async getTestCheckResult(checkId) {
      return getOr(keys.testCheckResult(checkId), null);
    },

    async saveTestCheckResult(checkId, result) {
      await kvs.set(keys.testCheckResult(checkId), result);
      return result;
    },

    async getLatestTestCheckId(issueKey) {
      const entry = await getOr(keys.testCheckLatest(issueKey), null);
      return entry ? entry.checkId : null;
    },

    async setLatestTestCheckId(issueKey, checkId) {
      await kvs.set(keys.testCheckLatest(issueKey), { checkId });
    },

    /** Upsert of one history entry: { checkId, createdAt, status }. */
    async addTestCheckHistory(issueKey, entry) {
      await kvs.set(keys.testCheckIssue(issueKey, entry.createdAt, entry.checkId), entry);
      return entry;
    },

    /**
     * Lists an issue's test check history, newest first. Keys sort oldest
     * first, so this pages through the whole prefix (cursor paging, 100 per
     * page) and keeps the newest `limit`. Display only (eventually consistent).
     */
    async listTestCheckHistory(issueKey, limit = 20) {
      const wanted = Math.min(Math.max(Number(limit) || 0, 0), KVS_PAGE_SIZE);
      if (wanted === 0) return [];
      const prefix = keys.testCheckIssuePrefix(issueKey);
      const all = [];
      let cursor;
      do {
        let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(KVS_PAGE_SIZE);
        if (cursor !== undefined) query = query.cursor(cursor);
        const page = await query.getMany();
        for (const item of page.results || []) if (item && item.value) all.push(item.value);
        cursor = page.nextCursor;
      } while (cursor);
      return all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, wanted);
    },

    async getWaitingTestChecks(issueKey) {
      return getOr(keys.testCheckWaiting(issueKey), []);
    },

    async setWaitingTestChecks(issueKey, checkIds) {
      await kvs.set(keys.testCheckWaiting(issueKey), checkIds);
      return checkIds;
    },

    // ---- Bug checks (test-and-bug-check spec) ------------------------------
    async getBugCheck(bugIssueId) {
      return getOr(keys.bugCheck(bugIssueId), null);
    },

    /** Upsert keyed by the bug's issue ID. */
    async saveBugCheck(check) {
      await kvs.set(keys.bugCheck(check.bugIssueId), check);
      return check;
    },

    async getBugCheckIdByKey(bugKey) {
      const entry = await getOr(keys.bugCheckByKey(bugKey), null);
      return entry ? entry.bugIssueId : null;
    },

    async setBugCheckIdByKey(bugKey, bugIssueId) {
      await kvs.set(keys.bugCheckByKey(bugKey), { bugIssueId });
    },

    // ---- MCP connection (one record per account) -----------------------------
    async getMcpConnection(accountId) {
      return getOr(keys.mcpConnection(accountId), null);
    },

    /** Upsert keyed by record.accountId. */
    async saveMcpConnection(record) {
      await kvs.set(keys.mcpConnection(record.accountId), record);
      return record;
    },

    // ---- PM Round Skips (M9) ---------------------------------------------
    async getRoundSkip(issueKey) {
      return getOr(keys.roundSkip(issueKey), null);
    },

    async saveRoundSkip(issueKey, record) {
      await kvs.set(keys.roundSkip(issueKey), record);
      return record;
    },

    async deleteRoundSkip(issueKey) {
      await kvs.delete(keys.roundSkip(issueKey));
    },

    /** Bulk-loads all PM skip records as a Map<issueKey, record> in 1-2 KVS queries. */
    async listRoundSkips() {
      const prefix = keys.roundSkipPrefix();
      const map = new Map();
      let nextCursor;
      for (let pageNumber = 1; pageNumber <= 2; pageNumber += 1) {
        let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(KVS_PAGE_SIZE);
        if (nextCursor) query = query.cursor(nextCursor);
        const page = await query.getMany();
        for (const item of page.results || []) {
          if (item && typeof item.key === 'string' && item.value) {
            map.set(item.key.slice(prefix.length), item.value);
          }
        }
        nextCursor = page.nextCursor;
        if (!nextCursor) break;
      }
      return map;
    },

    // ---- AI Risk Suggestions (CR-1) -------------------------------------
    async getAiSuggestions(issueKey) {
      return getOr(keys.aiSuggestions(issueKey), null);
    },

    async saveAiSuggestions(issueKey, record) {
      await kvs.set(keys.aiSuggestions(issueKey), record);
      return record;
    },

    /** Bulk-loads all cached AI risk suggestions as a Map<issueKey, record> in 1-2 KVS queries. */
    async listAiSuggestions() {
      const prefix = keys.aiSuggestionsPrefix();
      const map = new Map();
      let nextCursor;
      for (let pageNumber = 1; pageNumber <= 2; pageNumber += 1) {
        let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(KVS_PAGE_SIZE);
        if (nextCursor) query = query.cursor(nextCursor);
        const page = await query.getMany();
        for (const item of page.results || []) {
          if (item && typeof item.key === 'string' && item.value) {
            map.set(item.key.slice(prefix.length), item.value);
          }
        }
        nextCursor = page.nextCursor;
        if (!nextCursor) break;
      }
      return map;
    },

    // ---- App Settings ----------------------------------------------------
    async getSettings(scopeKey = 'default') {
      return getOr(keys.settings(scopeKey), null);
    },

    async saveSettings(record, scopeKey = 'default') {
      await kvs.set(keys.settings(scopeKey), record);
      return record;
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
