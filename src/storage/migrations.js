/**
 * Forge SQL schema migrations (R-RE-1.1, R-RE-1.2, R-RE-1.4).
 *
 * Why migrations: Forge SQL schema changes go through a migration runner that
 * remembers which named migrations already ran, so calling `runMigrations`
 * more than once is safe. Never edit or reorder an existing entry; add a new
 * one at the end instead.
 *
 * Design notes:
 *  - `mode` (LIVE / JUDGE) lives on `round` (R-RE-1.2).
 *  - `sandbox` (0/1) lives on every table, so a Judge Mode row can never be
 *    confused with a LIVE row, even when read in isolation (R-RE-1.4).
 *  - No FOREIGN KEY constraints: the repository keeps rows consistent.
 *  - Timestamps are stored as ISO-8601 strings (VARCHAR) so they round-trip
 *    exactly the way the services produced them.
 *  - Ids are deterministic strings (R-RE-1.3), so writes are upserts.
 *
 * The migration runner is injected so tests do not need the Forge runtime.
 */

/** Ordered, append-only list of [name, statement] migrations. */
export const MIGRATIONS = [
  [
    'v001_create_round',
    `CREATE TABLE IF NOT EXISTS round (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      issue_key VARCHAR(64) NOT NULL,
      mode VARCHAR(8) NOT NULL DEFAULT 'LIVE',
      sandbox TINYINT(1) NOT NULL DEFAULT 0,
      status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
      pm_account_id VARCHAR(128) NULL,
      context_json LONGTEXT NULL,
      risk_json LONGTEXT NULL,
      timer_ends_at VARCHAR(40) NULL,
      created_at VARCHAR(40) NOT NULL,
      updated_at VARCHAR(40) NOT NULL,
      INDEX idx_round_issue_mode (issue_key, mode)
    )`,
  ],
  [
    'v002_create_question',
    `CREATE TABLE IF NOT EXISTS question (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      round_id VARCHAR(64) NOT NULL,
      sandbox TINYINT(1) NOT NULL DEFAULT 0,
      position INT NOT NULL,
      text LONGTEXT NOT NULL,
      why_asked LONGTEXT NULL,
      source_refs_json LONGTEXT NULL,
      status VARCHAR(16) NULL,
      INDEX idx_question_round (round_id)
    )`,
  ],
  [
    'v003_create_player',
    `CREATE TABLE IF NOT EXISTS player (
      id VARCHAR(255) NOT NULL PRIMARY KEY,
      round_id VARCHAR(64) NOT NULL,
      sandbox TINYINT(1) NOT NULL DEFAULT 0,
      account_id VARCHAR(128) NOT NULL,
      role VARCHAR(8) NOT NULL,
      display_label VARCHAR(128) NULL,
      done TINYINT(1) NOT NULL DEFAULT 0,
      simulated TINYINT(1) NOT NULL DEFAULT 0,
      INDEX idx_player_round (round_id)
    )`,
  ],
  [
    'v004_create_answer',
    `CREATE TABLE IF NOT EXISTS answer (
      id VARCHAR(512) NOT NULL PRIMARY KEY,
      round_id VARCHAR(64) NOT NULL,
      sandbox TINYINT(1) NOT NULL DEFAULT 0,
      question_id VARCHAR(128) NOT NULL,
      player_id VARCHAR(255) NOT NULL,
      text LONGTEXT NOT NULL,
      submitted_at VARCHAR(40) NOT NULL,
      INDEX idx_answer_round (round_id)
    )`,
  ],
  [
    'v005_create_audit',
    `CREATE TABLE IF NOT EXISTS audit (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      round_id VARCHAR(64) NOT NULL,
      sandbox TINYINT(1) NOT NULL DEFAULT 0,
      actor_account_id VARCHAR(128) NULL,
      actor_type VARCHAR(8) NOT NULL,
      action VARCHAR(64) NOT NULL,
      detail_json LONGTEXT NULL,
      created_at VARCHAR(40) NOT NULL,
      INDEX idx_audit_round_time (round_id, created_at)
    )`,
  ],
  [
    // Supporting index table for "the current round of this issue". It is not
    // one of the 5 record tables; it only backs getActiveRoundId().
    'v006_create_active_round',
    `CREATE TABLE IF NOT EXISTS active_round (
      mode VARCHAR(8) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      round_id VARCHAR(64) NOT NULL,
      PRIMARY KEY (mode, issue_key)
    )`,
  ],
];

/**
 * Enqueues every migration and runs the ones that have not run yet.
 *
 * @param {object} migrationRunner  The `migrationRunner` export of @forge/sql (or a fake).
 * @returns {Promise<string[]>}     Names of the migrations that were applied.
 */
export async function runMigrations(migrationRunner) {
  let runner = migrationRunner;
  for (const [name, statement] of MIGRATIONS) {
    runner = runner.enqueue(name, statement);
  }
  return runner.run();
}
