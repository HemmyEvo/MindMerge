/**
 * testCheckService: intake of reported tests (test-and-bug-check, task 2.1).
 *
 * A "test check" compares the tests a QA engineer or an AI agent reports with
 * the story's agreed Given/When/Then examples. This file only SAVES the report
 * and queues the matching job. No AI call happens here: the `test-match`
 * queue worker does that later, so this method stays fast.
 *
 * Permissions: examples are read through `readExamples`, which uses asUser(),
 * so a caller who cannot see the issue gets no examples. This service makes no
 * asApp() call and no Jira write; it only touches app storage.
 */
import { randomUUID } from 'crypto';
import { getRepository } from '../storage/repository';
import { AppError, ErrorCodes } from '../lib/errors';
import { writeAudit, ActorType, AuditAction } from './audit';
import { getAgreedExamples } from './agreedExamplesReader';
import { defaultEnqueue } from './roundService';
import { createJiraClient } from './jiraClient';
import { assertNotJudgeRound, MAX_TESTS, MAX_TEXT_FIELD, MAX_TEST_TEXT_TOTAL } from './testBugGuards';

/** Queue key for the matcher job. Must equal the queue name in manifest.yml (task 3.3). */
export const TEST_MATCH_QUEUE = 'test-match';

export const TestCheckStatus = Object.freeze({
  PENDING: 'PENDING',
  WAITING_FOR_EXAMPLES: 'WAITING_FOR_EXAMPLES',
  STALE_REPORT: 'STALE_REPORT',
  COMPLETE: 'COMPLETE',
  FAILED: 'FAILED',
});

/** Labels a human may set, per kind of row. Examples never become UNMATCHED. */
const ALLOWED_OVERRIDE_LABELS = Object.freeze({
  EXAMPLE: ['COVERED', 'MISSING', 'CONTRADICTS'],
  TEST: ['UNMATCHED', 'COVERED', 'CONTRADICTS'],
});

const WAITING_WARNING = 'No approved examples yet. Matching will start when the examples are approved.';
export const STALE_REPORT_WARNING =
  'These tests were checked against an older version of the agreed examples. Call get_agreed_examples to read the current version.';

const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * Checks the reported tests and returns a clean copy.
 * Error messages name the field and position only, never the submitted text.
 */
function validateTests(tests) {
  if (!Array.isArray(tests) || tests.length === 0) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'tests must be a list with at least one test.');
  }
  if (tests.length > MAX_TESTS) {
    throw new AppError(ErrorCodes.INVALID_INPUT, `tests can hold at most ${MAX_TESTS} tests.`);
  }

  let total = 0;
  const clean = tests.map((test, i) => {
    const n = i + 1;
    if (!test || typeof test !== 'object' || Array.isArray(test)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `Test ${n} must be an object.`);
    }
    for (const field of ['name', 'description']) {
      if (!isNonEmptyString(test[field])) {
        throw new AppError(ErrorCodes.INVALID_INPUT, `Test ${n}: ${field} is required.`);
      }
    }
    const out = { name: test.name, description: test.description };
    for (const field of ['steps', 'expected']) {
      const value = test[field];
      if (value === undefined || value === null || value === '') continue;
      if (typeof value !== 'string') {
        throw new AppError(ErrorCodes.INVALID_INPUT, `Test ${n}: ${field} must be text.`);
      }
      out[field] = value;
    }
    for (const [field, value] of Object.entries(out)) {
      if (value.length > MAX_TEXT_FIELD) {
        throw new AppError(
          ErrorCodes.INVALID_INPUT,
          `Test ${n}: ${field} is longer than ${MAX_TEXT_FIELD} characters.`
        );
      }
      total += value.length;
    }
    return out;
  });

  if (total > MAX_TEST_TEXT_TOTAL) {
    throw new AppError(
      ErrorCodes.INVALID_INPUT,
      `The report is longer than ${MAX_TEST_TEXT_TOTAL} characters in total.`
    );
  }
  return clean;
}

/**
 * @param {object} deps
 * @param {object} deps.repo          Repository (storage/repository.js).
 * @param {Function} deps.readExamples ({ issueKey }) -> agreedExamplesReader shape. Uses asUser().
 * @param {Function} deps.enqueue      (queueKey, payload) -> Promise. Producer only.
 * @param {Function} deps.audit        (auditEntry) -> Promise.
 * @param {Function} deps.now          () -> ISO time string.
 * @param {Function} deps.newId        () -> new unique id string.
 */
export function createTestCheckService({ repo, readExamples, enqueue, audit, now, newId, getMyPermissions }) {
  /**
   * Saves a test report and queues matching.
   * @returns {Promise<{ testCheckId: string, status: string, warning?: string }>}
   */
  async function createReport({ issueKey, tests, accountId, source, exampleVersion }) {
    const cleanTests = validateTests(tests);
    if (exampleVersion !== undefined && exampleVersion !== null) {
      if (!Number.isInteger(exampleVersion) || exampleVersion < 1) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'example_version must be a positive whole number.');
      }
    }

    // asUser() read: Jira refuses it when the caller cannot see the issue.
    const found = await readExamples({ issueKey });
    const hasExamples = Boolean(found && found.found);

    // Judge Mode data is sandbox only and never part of a test check.
    let roundId = null;
    let currentVersion = null;
    if (hasExamples) {
      roundId = found.roundId;
      const round = roundId ? await repo.getRound(roundId) : null;
      assertNotJudgeRound(round);
      currentVersion = Number.isInteger(found.version) && found.version >= 1 ? found.version : 1;
    }

    const checkId = newId();
    const createdAt = now();
    const storedTests = cleanTests.map((t, i) => ({ id: `${checkId}:t${i + 1}`, ...t }));

    const isStaleVersion =
      hasExamples && exampleVersion !== undefined && exampleVersion !== null && exampleVersion < currentVersion;

    if (isStaleVersion) {
      const staleCheck = {
        id: checkId,
        issueKey,
        status: TestCheckStatus.STALE_REPORT,
        examples: null,
        exampleVersion: currentVersion,
        reportedExampleVersion: exampleVersion,
        roundId,
        reporterAccountId: accountId,
        source,
        createdAt,
      };
      await repo.saveTestCheck(staleCheck);
      await repo.saveReportedTests(checkId, storedTests);
      await repo.setLatestTestCheckId(issueKey, checkId);
      await repo.addTestCheckHistory(issueKey, { checkId, createdAt, status: staleCheck.status });
      await audit({
        action: AuditAction.TEST_CHECK_STALE_REPORTED,
        actorType: source === 'MCP' ? ActorType.AI : ActorType.HUMAN,
        actorAccountId: accountId,
        roundId,
        detail: {
          testCheckId: checkId,
          issueKey,
          source,
          testCount: storedTests.length,
          reportedExampleVersion: exampleVersion,
          currentExampleVersion: currentVersion,
        },
        idempotencyKey: checkId,
      });
      return {
        testCheckId: checkId,
        status: TestCheckStatus.STALE_REPORT,
        exampleVersion: currentVersion,
        reportedExampleVersion: exampleVersion,
        warning: STALE_REPORT_WARNING,
      };
    }

    const check = {
      id: checkId,
      issueKey,
      status: hasExamples ? TestCheckStatus.PENDING : TestCheckStatus.WAITING_FOR_EXAMPLES,
      // Snapshot, so a later edit of the examples cannot change this check.
      examples: hasExamples ? found.examples : null,
      ...(currentVersion ? { exampleVersion: currentVersion } : {}),
      roundId,
      reporterAccountId: accountId,
      source,
      createdAt,
    };

    await repo.saveTestCheck(check);
    await repo.saveReportedTests(checkId, storedTests);
    await repo.setLatestTestCheckId(issueKey, checkId);
    await repo.addTestCheckHistory(issueKey, { checkId, createdAt, status: check.status });

    await audit({
      action: AuditAction.TEST_CHECK_CREATED,
      actorType: source === 'MCP' ? ActorType.AI : ActorType.HUMAN,
      actorAccountId: accountId,
      roundId,
      // Ids and counts only, never test text.
      detail: { testCheckId: checkId, issueKey, source, testCount: storedTests.length },
      idempotencyKey: checkId,
    });

    if (!hasExamples) {
      // Released later by releaseWaitingChecks when the PM approves examples.
      const waiting = await repo.getWaitingTestChecks(issueKey);
      await repo.setWaitingTestChecks(issueKey, [...waiting, checkId]);
      return { testCheckId: checkId, status: check.status, warning: WAITING_WARNING };
    }

    try {
      // Payload is only the id: the worker reloads everything from storage.
      await enqueue(TEST_MATCH_QUEUE, { testCheckId: checkId });
    } catch (error) {
      // Message only: it holds no test text. FAILED lets the reporter resubmit.
      console.error(`Could not enqueue ${TEST_MATCH_QUEUE} for test check ${checkId}: ${error.message}`);
      check.status = TestCheckStatus.FAILED;
      await repo.saveTestCheck(check);
      await repo.addTestCheckHistory(issueKey, { checkId, createdAt, status: check.status });
    }
    return { testCheckId: checkId, status: check.status };
  }

  /**
   * Releases checks that were waiting for approved examples (R-TB-1.6).
   * Called best effort after the PM approves examples, so it NEVER throws:
   * a failure here must not fail the approval.
   *
   * Idempotent: only checks still in WAITING_FOR_EXAMPLES are touched, so a
   * repeated call (or a check already PENDING / COMPLETE) is skipped.
   *
   * @param {{ issueKey: string, examples: object[], roundId?: string }} args
   * @returns {Promise<{ released: number }>}
   */
  async function releaseWaitingChecks({ issueKey, examples, roundId = null } = {}) {
    let released = 0;
    try {
      const waiting = await repo.getWaitingTestChecks(issueKey);
      if (!Array.isArray(waiting) || waiting.length === 0) return { released };

      // Snapshot only the client-safe fields, so later edits cannot change the check.
      const snapshot = (examples || []).map((e) => ({
        id: e.id,
        questionId: e.questionId,
        given: e.given,
        when: e.when,
        then: e.then,
      }));

      for (const checkId of waiting) {
        try {
          const check = await repo.getTestCheck(checkId);
          if (!check || check.status !== TestCheckStatus.WAITING_FOR_EXAMPLES) continue;

          const updated = { ...check, status: TestCheckStatus.PENDING, examples: snapshot, roundId };
          await repo.saveTestCheck(updated);
          await repo.addTestCheckHistory(issueKey, {
            checkId,
            createdAt: check.createdAt,
            status: updated.status,
          });

          try {
            await enqueue(TEST_MATCH_QUEUE, { testCheckId: checkId });
          } catch (error) {
            // Message only (no test text). FAILED lets the reporter resubmit.
            console.error(`Could not enqueue ${TEST_MATCH_QUEUE} for test check ${checkId}: ${error.message}`);
            await repo.saveTestCheck({ ...updated, status: TestCheckStatus.FAILED });
            await repo.addTestCheckHistory(issueKey, {
              checkId,
              createdAt: check.createdAt,
              status: TestCheckStatus.FAILED,
            });
            continue;
          }

          await audit({
            action: AuditAction.TEST_CHECK_RELEASED,
            actorType: ActorType.APP,
            roundId,
            detail: { testCheckId: checkId, issueKey, exampleCount: snapshot.length },
            idempotencyKey: `released-${checkId}`,
          });
          released += 1;
        } catch (error) {
          console.error(`Could not release test check ${checkId}: ${error.message}`);
        }
      }

      // Every listed check was handled or skipped, so the list can be cleared.
      await repo.setWaitingTestChecks(issueKey, []);
    } catch (error) {
      console.error(`Could not release waiting test checks for ${issueKey}: ${error.message}`);
    }
    return { released };
  }

  /**
   * Reads one test check for the panel and MCP (R-TB-1.7, R-TB-3.5).
   * By id, else the latest check of the issue. An earlier check stays readable
   * by id after a newer report moves the latest pointer.
   * Returns null when nothing is found; callers map that to NOT_FOUND and must
   * check that the caller may view `issueKey` (this service does no auth).
   */
  async function getResult({ testCheckId, issueKey, includeTestNames = false } = {}) {
    const id = testCheckId || (issueKey ? await repo.getLatestTestCheckId(issueKey) : null);
    if (!id) return null;
    const check = await repo.getTestCheck(id);
    if (!check) return null;
    // Cross-issue guard: an id from another issue must not leak through this issue's panel.
    if (issueKey && check.issueKey !== issueKey) return null;

    const base = {
      testCheckId: check.id,
      issueKey: check.issueKey,
      status: check.status,
      fallback: Boolean(check.fallback),
      createdAt: check.createdAt,
      ...(Number.isInteger(check.exampleVersion) ? { exampleVersion: check.exampleVersion } : {}),
      ...(Number.isInteger(check.reportedExampleVersion) ? { reportedExampleVersion: check.reportedExampleVersion } : {}),
      examples: [],
      unmatched: [],
    };
    if (check.status === TestCheckStatus.WAITING_FOR_EXAMPLES) base.warning = WAITING_WARNING;
    if (check.status === TestCheckStatus.STALE_REPORT) base.warning = STALE_REPORT_WARNING;

    // Opt-in (global page only). Names only, so the page can show test names
    // instead of ids. MCP never passes this, so its output is unchanged (R14.7).
    if (includeTestNames === true) {
      const reported = await repo.getReportedTests(id);
      base.tests = (reported || []).map((t) => ({ testId: t.id, name: t.name }));
    }

    // Only a finished check has results. PENDING/FAILED/WAITING return the empty shape.
    if (check.status !== TestCheckStatus.COMPLETE) return base;
    const result = await repo.getTestCheckResult(id);
    if (!result) return base;

    // Snapshot fields only: id, given, when, then.
    const snapshot = new Map((check.examples || []).map((e) => [e.id, e]));
    base.examples = (result.examples || []).map((r) => {
      const ex = snapshot.get(r.exampleId) || {};
      return {
        exampleId: r.exampleId,
        given: ex.given,
        when: ex.when,
        then: ex.then,
        // `label` already holds any human override; `aiLabel` is kept for display.
        aiLabel: r.aiLabel,
        label: r.label,
        testIds: r.testIds || [],
        reason: r.reason,
        overriddenBy: r.overriddenBy || null,
      };
    });
    base.unmatched = (result.unmatched || []).map((u) => ({
      testId: u.testId,
      aiLabel: u.aiLabel,
      label: u.label,
      overriddenBy: u.overriddenBy || null,
    }));
    return base;
  }

  /**
   * Lists earlier checks of an issue, newest first, at most 20 (R-TB-1.7).
   * @returns {Promise<Array<{ testCheckId: string, createdAt: string, status: string }>>}
   */
  async function listHistory({ issueKey, limit = 20 } = {}) {
    const wanted = Math.min(Math.max(Number(limit) || 20, 1), 20);
    const entries = await repo.listTestCheckHistory(issueKey, wanted);
    const out = [];
    for (const entry of entries || []) {
      // History entries are display-only and can lag behind the check, so
      // prefer the check's current status when it can be read.
      const check = await repo.getTestCheck(entry.checkId);
      out.push({
        testCheckId: entry.checkId,
        createdAt: entry.createdAt,
        status: check ? check.status : entry.status,
      });
    }
    // The repository already sorts newest first; sort again so a fake or a
    // different backend cannot change the contract.
    out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return out.slice(0, wanted);
  }

  /**
   * Human override of one label (R-TB-3.3, R-TB-3.4).
   * Any user who can edit the issue may do it. The AI label is kept, the new
   * label goes in `label`, and the caller is stored in `overriddenBy`.
   * @returns {Promise<{ testCheckId: string, targetType: string, targetId: string, label: string }>}
   */
  async function overrideLabel({ testCheckId, targetType, targetId, label, accountId, issueKey }) {
    const allowed = ALLOWED_OVERRIDE_LABELS[targetType];
    if (!allowed) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'targetType must be EXAMPLE or TEST.');
    }
    if (!allowed.includes(label)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `label must be one of: ${allowed.join(', ')}.`);
    }
    if (typeof testCheckId !== 'string' || typeof targetId !== 'string' || !testCheckId || !targetId) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'testCheckId and targetId are required.');
    }

    const check = await repo.getTestCheck(testCheckId);
    // A check of another issue looks the same as a missing one.
    if (!check || check.issueKey !== issueKey) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Test check not found.');
    }
    if (check.status !== TestCheckStatus.COMPLETE) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'The test check has no results to override yet.');
    }

    // asUser() permission read: Jira answers for the caller.
    const perms = await getMyPermissions(issueKey, ['EDIT_ISSUES']);
    const canEdit = Boolean(
      perms && perms.ok && perms.data && perms.data.permissions &&
      perms.data.permissions.EDIT_ISSUES && perms.data.permissions.EDIT_ISSUES.havePermission === true
    );
    if (!canEdit) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You need permission to edit this issue to change a label.');
    }

    const result = await repo.getTestCheckResult(testCheckId);
    if (!result) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Test check results not found.');
    }
    const list = targetType === 'EXAMPLE' ? result.examples : result.unmatched;
    const idField = targetType === 'EXAMPLE' ? 'exampleId' : 'testId';
    const row = (list || []).find((r) => r[idField] === targetId);
    if (!row) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Result row not found.');
    }

    const from = row.label;
    row.label = label; // aiLabel stays as the model said it
    row.overriddenBy = accountId;
    await repo.saveTestCheckResult(testCheckId, result);

    await audit({
      action: AuditAction.TEST_LABEL_OVERRIDDEN,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: check.roundId || null,
      // Ids and labels only.
      detail: { testCheckId, targetType, targetId, from, to: label },
      idempotencyKey: `override-${testCheckId}-${targetId}-${label}`,
    });
    return { testCheckId, targetType, targetId, label };
  }

  return { createReport, releaseWaitingChecks, getResult, listHistory, overrideLabel };
}

/** Default wiring with the real modules, used by resolvers and MCP tools. */
export const testCheckService = createTestCheckService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  readExamples: ({ issueKey }) => getAgreedExamples({ issueKey }),
  enqueue: defaultEnqueue,
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
  newId: () => randomUUID(),
  // asUser() permission read (EDIT_ISSUES check for label overrides).
  getMyPermissions: (issueKey, permissions) => createJiraClient().getMyPermissions(issueKey, permissions),
});
