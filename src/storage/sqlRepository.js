/**
 * Forge SQL implementation of the Symmetry repository (R-RE-1.1).
 *
 * Same interface as kvsRepository.js (see repository.js header), so services
 * do not change when this is swapped in via setRepository().
 *
 * Tables are created by migrations.js. Rows are mapped between the camelCase
 * objects the services use and the snake_case columns in design.md.
 *
 * Safety rules followed here:
 *  - Every query is parameterized (`?` placeholders + bindParams). Values are
 *    never concatenated into SQL text. The only dynamic SQL is a list of `?`
 *    placeholders whose length comes from an array, never from user text.
 *  - Writes are upserts keyed by deterministic ids (R-RE-1.3), so retries and
 *    async workers cannot create duplicates.
 *  - `sandbox` = 1 for JUDGE rounds on every table (R-RE-1.4). Child rows
 *    copy the flag from their round row.
 *  - SQL reads are strictly consistent, so blindness / auto-close decisions
 *    can safely read through this repository.
 *
 * Storage calls run as the app (Forge SQL has no user mode); every read is
 * still filtered by the service layer's permission and blindness checks.
 *
 * The `sql` client is injected so tests can pass a fake.
 */
import { answerId } from './keys';

/** Parses a JSON column; returns `fallback` for NULL or invalid JSON. */
function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

/** Serializes a value for a JSON column; undefined becomes NULL. */
function toJson(value) {
  return value === undefined || value === null ? null : JSON.stringify(value);
}

/** Returns `value` or null (the SQL driver rejects `undefined` bind params). */
function orNull(value) {
  return value === undefined ? null : value;
}

// ---- Row <-> object mappers ------------------------------------------------

function roundFromRow(row) {
  return {
    id: row.id,
    issueKey: row.issue_key,
    mode: row.mode,
    sandbox: Boolean(row.sandbox),
    status: row.status,
    pmAccountId: row.pm_account_id,
    context: parseJson(row.context_json, null),
    risk: parseJson(row.risk_json, null),
    timerEndsAt: row.timer_ends_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function questionFromRow(row) {
  return {
    id: row.id,
    roundId: row.round_id,
    position: row.position,
    text: row.text,
    whyAsked: row.why_asked,
    sourceRefs: parseJson(row.source_refs_json, []),
    status: row.status,
  };
}

function playerFromRow(row) {
  return {
    id: row.id,
    roundId: row.round_id,
    accountId: row.account_id,
    role: row.role,
    displayLabel: row.display_label,
    done: Boolean(row.done),
    simulated: Boolean(row.simulated),
  };
}

function answerFromRow(row) {
  return {
    id: row.id,
    roundId: row.round_id,
    questionId: row.question_id,
    playerId: row.player_id,
    text: row.text,
    submittedAt: row.submitted_at,
  };
}

function auditFromRow(row) {
  return {
    id: row.id,
    roundId: row.round_id === 'none' ? null : row.round_id,
    sandbox: Boolean(row.sandbox),
    actorAccountId: row.actor_account_id,
    actorType: row.actor_type,
    action: row.action,
    detail: parseJson(row.detail_json, {}),
    createdAt: row.created_at,
  };
}

/**
 * @param {object} deps
 * @param {object} deps.sql  The default export of @forge/sql (or a fake with `prepare`).
 */
export function createSqlRepository({ sql }) {
  /** Runs a parameterized statement and returns its rows (or result header). */
  async function run(query, params = []) {
    const result = await sql.prepare(query).bindParams(...params).execute();
    return result.rows;
  }

  /** Builds "?, ?, ?" for an IN (...) list. Only the count is dynamic. */
  function placeholders(count) {
    return new Array(count).fill('?').join(', ');
  }

  /**
   * SQL expression that copies the sandbox flag from the parent round row.
   * Used by child-row inserts so they never need the round object itself.
   */
  const SANDBOX_FROM_ROUND = 'COALESCE((SELECT sandbox FROM round WHERE id = ?), 0)';

  /** Deletes rows of `table` for a round whose id is not in `keepIds`. `table` is a fixed literal. */
  async function deleteMissing(table, roundId, keepIds) {
    if (keepIds.length === 0) {
      await run(`DELETE FROM ${table} WHERE round_id = ?`, [roundId]);
      return;
    }
    await run(`DELETE FROM ${table} WHERE round_id = ? AND id NOT IN (${placeholders(keepIds.length)})`, [
      roundId,
      ...keepIds,
    ]);
  }

  return {
    // ---- Rounds ----------------------------------------------------------
    async getRound(roundId) {
      const rows = await run('SELECT * FROM round WHERE id = ?', [roundId]);
      return rows.length ? roundFromRow(rows[0]) : null;
    },

    async saveRound(round) {
      const now = new Date().toISOString();
      await run(
        `INSERT INTO round
           (id, issue_key, mode, sandbox, status, pm_account_id, context_json, risk_json,
            timer_ends_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           issue_key = VALUES(issue_key), mode = VALUES(mode), sandbox = VALUES(sandbox),
           status = VALUES(status), pm_account_id = VALUES(pm_account_id),
           context_json = VALUES(context_json), risk_json = VALUES(risk_json),
           timer_ends_at = VALUES(timer_ends_at), updated_at = VALUES(updated_at)`,
        [
          round.id,
          round.issueKey,
          round.mode || 'LIVE',
          round.mode === 'JUDGE' ? 1 : 0,
          round.status || 'DRAFT',
          orNull(round.pmAccountId),
          toJson(round.context),
          toJson(round.risk),
          orNull(round.timerEndsAt),
          round.createdAt || now,
          round.updatedAt || now,
        ]
      );
      return round;
    },

    // ---- Active round index ----------------------------------------------
    async getActiveRoundId(mode, issueKey) {
      const rows = await run('SELECT round_id FROM active_round WHERE mode = ? AND issue_key = ?', [
        mode,
        issueKey,
      ]);
      return rows.length ? rows[0].round_id : null;
    },

    async setActiveRoundId(mode, issueKey, roundId) {
      await run(
        `INSERT INTO active_round (mode, issue_key, round_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE round_id = VALUES(round_id)`,
        [mode, issueKey, roundId]
      );
    },

    // ---- Players ---------------------------------------------------------
    async getPlayers(roundId) {
      const rows = await run('SELECT * FROM player WHERE round_id = ? ORDER BY id', [roundId]);
      return rows.map(playerFromRow);
    },

    /** Replaces the round's player list (same semantics as the KVS array write). */
    async savePlayers(roundId, players) {
      for (const player of players) {
        await run(
          `INSERT INTO player (id, round_id, sandbox, account_id, role, display_label, done, simulated)
           VALUES (?, ?, ${SANDBOX_FROM_ROUND}, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             account_id = VALUES(account_id), role = VALUES(role),
             display_label = VALUES(display_label), done = VALUES(done),
             simulated = VALUES(simulated)`,
          [
            player.id,
            roundId,
            roundId,
            player.accountId,
            player.role,
            orNull(player.displayLabel),
            player.done ? 1 : 0,
            player.simulated ? 1 : 0,
          ]
        );
      }
      await deleteMissing(
        'player',
        roundId,
        players.map((p) => p.id)
      );
      return players;
    },

    // ---- Questions -------------------------------------------------------
    async getQuestions(roundId) {
      const rows = await run('SELECT * FROM question WHERE round_id = ? ORDER BY position', [roundId]);
      return rows.map(questionFromRow);
    },

    /** Replaces the round's question list (same semantics as the KVS array write). */
    async saveQuestions(roundId, questions) {
      for (const [index, question] of questions.entries()) {
        await run(
          `INSERT INTO question
             (id, round_id, sandbox, position, text, why_asked, source_refs_json, status)
           VALUES (?, ?, ${SANDBOX_FROM_ROUND}, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             position = VALUES(position), text = VALUES(text), why_asked = VALUES(why_asked),
             source_refs_json = VALUES(source_refs_json), status = VALUES(status)`,
          [
            question.id,
            roundId,
            roundId,
            question.position === undefined ? index + 1 : question.position,
            question.text,
            orNull(question.whyAsked),
            toJson(question.sourceRefs),
            orNull(question.status),
          ]
        );
      }
      await deleteMissing(
        'question',
        roundId,
        questions.map((q) => q.id)
      );
      return questions;
    },

    // ---- Answers ---------------------------------------------------------
    async getAnswer(roundId, questionId, playerIdValue) {
      const rows = await run('SELECT * FROM answer WHERE id = ?', [
        answerId(roundId, questionId, playerIdValue),
      ]);
      return rows.length ? answerFromRow(rows[0]) : null;
    },

    /** Upsert: the id is deterministic, so a retry overwrites, never duplicates. */
    async saveAnswer(answer) {
      const id = answerId(answer.roundId, answer.questionId, answer.playerId);
      await run(
        `INSERT INTO answer (id, round_id, sandbox, question_id, player_id, text, submitted_at)
         VALUES (?, ?, ${SANDBOX_FROM_ROUND}, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE text = VALUES(text), submitted_at = VALUES(submitted_at)`,
        [
          id,
          answer.roundId,
          answer.roundId,
          answer.questionId,
          answer.playerId,
          answer.text,
          answer.submittedAt || new Date().toISOString(),
        ]
      );
      return answer;
    },

    /** One strictly consistent query, then filtered to the given questions and players. */
    async getAnswers(roundId, questions, players) {
      const questionIds = new Set(questions.map((q) => q.id));
      const playerIds = new Set(players.map((p) => p.id));
      const rows = await run('SELECT * FROM answer WHERE round_id = ?', [roundId]);
      return rows
        .filter((row) => questionIds.has(row.question_id) && playerIds.has(row.player_id))
        .map(answerFromRow);
    },

    // ---- Audit -----------------------------------------------------------
    /** Idempotent by entry id: a retried append does not create a second row. */
    async appendAudit(entry) {
      await run(
        `INSERT INTO audit
           (id, round_id, sandbox, actor_account_id, actor_type, action, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = id`,
        [
          entry.id,
          entry.roundId || 'none',
          entry.sandbox ? 1 : 0,
          orNull(entry.actorAccountId),
          entry.actorType,
          entry.action,
          toJson(entry.detail),
          entry.createdAt,
        ]
      );
      return entry;
    },

    /** Lists audit entries for a round, oldest first. */
    async listAudit(roundId, limit = 50) {
      const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 500));
      const rows = await run(
        'SELECT * FROM audit WHERE round_id = ? ORDER BY created_at ASC LIMIT ?',
        [roundId, safeLimit]
      );
      return rows.map(auditFromRow);
    },
  };
}
