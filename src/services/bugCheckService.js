/**
 * bugCheckService: the bug check record lifecycle (test-and-bug-check spec).
 *
 * A "bug check" compares the developer's private reading of a bug with QA's
 * bug report and the linked story's agreed examples. This file starts with the
 * first step only: `recordCreatedBug`, called by the Bug-created trigger.
 * Later tasks (5.4, 6.x) add linking, readings, and the privacy-safe view.
 *
 * Permissions: this method makes NO Jira call. The trigger runs as the app
 * with no user session, so it can only store what the event payload carries.
 * Anything that reads Jira (story access, examples) happens later in a user
 * context with asUser().
 */
import { getRepository } from '../storage/repository';
import { writeAudit, ActorType, AuditAction } from './audit';
import { createJiraClient } from './jiraClient';
import { createStorySuggester } from './storySuggester';
import { getAgreedExamples } from './agreedExamplesReader';
import { assertNotJudgeRound } from './testBugGuards';
import { assertCanViewIssue } from './issueAccess';
import { AppError, ErrorCodes } from '../lib/errors';
import { adfToText } from '../lib/adf';
import { defaultEnqueue } from './roundService';

/** Where a bug check is in its flow. Later tasks add the other statuses. */
export const BugCheckStatus = Object.freeze({
  NEW: 'NEW',
  LINKED: 'LINKED',
  READING_SUBMITTED: 'READING_SUBMITTED',
  COMPLETE: 'COMPLETE',
});

/** Must equal the queue name in manifest.yml (bug-comparison-consumer, task 6.4). */
export const BUG_COMPARISON_QUEUE = 'bug-comparison';

/** Verdicts a human may choose when overriding. */
const OVERRIDE_VERDICTS = ['SAME', 'DIFFERENT', 'UNCLEAR'];

const MAX_READING_LENGTH = 4000;
const MAX_REPORT_FIELD = 4000;

/** Caps a Jira text value so a huge description cannot bloat storage or prompts. */
function capText(value) {
  return typeof value === 'string' ? value.slice(0, MAX_REPORT_FIELD) : '';
}

/** Same shape as a Jira issue key, e.g. KAN-12. Checked before any Jira call. */
const STORY_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,9}$/;

/**
 * @param {object} deps
 * @param {object} deps.repo   Repository (storage/repository.js).
 * @param {Function} deps.audit (auditEntry) -> Promise.
 * @param {Function} deps.now   () -> ISO time string.
 * @param {Function} [deps.enqueue]  (queueKey, payload) -> Promise.
 * @param {Function} [deps.readExamples]  ({ issueKey }) -> agreedExamplesReader shape (asUser).
 * @param {Function} [deps.getJiraClient] () -> Jira client (asUser).
 * @param {Function} [deps.suggest]       ({ bugKey, cloudId }) -> storySuggester result.
 */
export function createBugCheckService({
  repo,
  audit,
  now,
  enqueue = defaultEnqueue,
  readExamples = ({ issueKey }) => getAgreedExamples({ issueKey }),
  getJiraClient = () => createJiraClient(),
  suggest = (args) => createStorySuggester().suggestStories(args),
}) {
  /**
   * Creates the bug check record for a newly created Bug.
   *
   * Idempotent: Forge may deliver the same event more than once, so an
   * existing record is left untouched and `{ created: false }` is returned.
   *
   * @param {{ bugIssueId: string, bugKey: string }} args
   * @returns {Promise<{ created: boolean }>}
   */
  async function recordCreatedBug({ bugIssueId, bugKey } = {}) {
    const id = bugIssueId === undefined || bugIssueId === null ? '' : String(bugIssueId);
    if (id === '' || typeof bugKey !== 'string' || bugKey === '') {
      // Nothing useful can be stored; a throw would only make Forge retry.
      return { created: false };
    }

    // Read first so a duplicate delivery makes no write at all.
    const existing = await repo.getBugCheck(id);
    if (existing) return { created: false };

    const createdAt = now();
    await repo.saveBugCheck({ status: BugCheckStatus.NEW, bugKey, bugIssueId: id, createdAt });
    // Pointer so the issue panel, which only knows the bug KEY, can find the record.
    await repo.setBugCheckIdByKey(bugKey, id);

    await audit({
      action: AuditAction.BUG_CHECK_CREATED,
      actorType: ActorType.APP,
      actorAccountId: null,
      // Ids only. The bug id is part of the key because audit ids without a
      // round would otherwise be the same for every bug.
      detail: { bugIssueId: id, bugKey },
      idempotencyKey: `created:${id}`,
      createdAt,
    });
    return { created: true };
  }

  /** Loads the check by the bug KEY (the only thing the panel knows). */
  async function loadByKey(bugKey) {
    const id = typeof bugKey === 'string' && bugKey ? await repo.getBugCheckIdByKey(bugKey) : null;
    const check = id ? await repo.getBugCheck(id) : null;
    if (!check) {
      throw new AppError(
        ErrorCodes.NOT_FOUND,
        'No bug check exists for this bug yet. Start the bug check first.'
      );
    }
    return check;
  }

  /**
   * Suggests stories for the bug. Reads Jira with asUser() inside the suggester.
   * @param {{ bugKey: string, cloudId?: string }} args
   */
  async function suggestStories({ bugKey, cloudId } = {}) {
    return suggest({ bugKey, cloudId });
  }

  /**
   * Links a story to the bug check and stores a snapshot of its agreed examples.
   *
   * Why a snapshot: the later comparison must use the examples the developer
   * saw when linking, even if the story's property changes afterwards.
   * Why asUser(): the caller must be able to view the story themselves.
   *
   * @param {{ bugKey: string, storyKey: string, accountId: string }} args
   */
  async function linkStory({ bugKey, storyKey, accountId } = {}) {
    const check = await loadByKey(bugKey);

    if (typeof storyKey !== 'string' || !STORY_KEY_PATTERN.test(storyKey)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid story key is required.');
    }
    // A bug cannot be its own story.
    if (storyKey === check.bugKey) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Choose a story, not the bug itself.');
    }

    // asUser() view check: a missing or hidden story gives NOT_FOUND.
    await assertCanViewIssue(storyKey, getJiraClient());

    const found = await readExamples({ issueKey: storyKey });
    const hasExamples = Boolean(found && found.found && Array.isArray(found.examples) && found.examples.length > 0);

    if (found && found.found && found.roundId) {
      assertNotJudgeRound(await repo.getRound(found.roundId));
    }

    const examples = hasExamples
      ? found.examples.map((e) => ({ id: e.id, given: e.given, when: e.when, then: e.then }))
      : [];
    const linkedAt = now();

    // Re-linking replaces the snapshot. Reading fields from a later step are dropped
    // so a stale reading never pairs with a different story.
    const updated = {
      ...check,
      status: BugCheckStatus.LINKED,
      storyKey,
      examples,
      noExamples: !hasExamples,
      examplesRoundId: hasExamples && found.roundId ? found.roundId : null,
      linkedBy: accountId,
      linkedAt,
    };
    await repo.saveBugCheck(updated);

    await audit({
      action: AuditAction.BUG_STORY_LINKED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      // Ids and counts only, no example text.
      detail: { bugIssueId: check.bugIssueId, bugKey: check.bugKey, storyKey, exampleCount: examples.length },
      createdAt: linkedAt,
    });

    return { status: BugCheckStatus.LINKED, storyKey, examples, noExamples: !hasExamples };
  }

  /**
   * Starts a bug check by hand for a Bug that already exists (created before
   * the app was installed, or when the trigger missed it).
   *
   * Why asUser(): the caller must be able to see the bug. The record is made
   * by `recordCreatedBug`, so the manual and trigger paths store the same data.
   * Calling it again returns the existing record (recordCreatedBug is idempotent).
   *
   * @param {{ bugKey: string, accountId?: string }} args
   * @returns {Promise<{ status: string, created: boolean }>}
   */
  async function startManual({ bugKey } = {}) {
    if (typeof bugKey !== 'string' || !bugKey) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A bug key is required.');
    }
    const res = await getJiraClient().getIssue(bugKey, ['issuetype']);
    if (!res || !res.ok || !res.data || !res.data.id) {
      // Missing and hidden issues look the same on purpose.
      throw new AppError(ErrorCodes.NOT_FOUND, 'Issue not found.');
    }
    const typeName = res.data.fields && res.data.fields.issuetype && res.data.fields.issuetype.name;
    if (typeName !== 'Bug') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A bug check can only be started on a Bug.');
    }

    const { created } = await recordCreatedBug({ bugIssueId: String(res.data.id), bugKey });
    const record = await repo.getBugCheck(String(res.data.id));
    return { status: record ? record.status : BugCheckStatus.NEW, created };
  }

  /**
   * Stores the developer's private reading, snapshots the QA bug report, and
   * queues the AI comparison.
   *
   * Why asUser(): the QA report is Jira content, so it is read with the
   * caller's own permissions. Why a snapshot: the comparison worker reads only
   * stored data, so it needs no Jira call and no user session.
   * Why a queue: AI calls never run inside a resolver (must stay under 2 s).
   *
   * @param {{ bugKey: string, reading: string, accountId: string }} args
   */
  async function submitReading({ bugKey, reading, accountId } = {}) {
    const check = await loadByKey(bugKey);

    // READING_SUBMITTED is allowed again so a failed enqueue can be retried.
    if (check.status !== BugCheckStatus.LINKED && check.status !== BugCheckStatus.READING_SUBMITTED) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'Link a story to this bug before writing your reading.');
    }
    const text = typeof reading === 'string' ? reading.trim() : '';
    if (text === '' || text.length > MAX_READING_LENGTH) {
      throw new AppError(
        ErrorCodes.INVALID_INPUT,
        `Your reading must be between 1 and ${MAX_READING_LENGTH} characters.`
      );
    }

    // Jira has no standard "steps" field, so steps travel inside the description.
    const res = await getJiraClient().getIssue(check.bugKey, ['summary', 'description']);
    if (!res || !res.ok || !res.data) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Issue not found.');
    }
    // Destructured read (not `fields.description`): the static no-description-edit
    // scan (noDescriptionEdits.test.js) flags that text pattern even for reads.
    const { summary, description } = res.data.fields || {};
    const qaReport = {
      summary: capText(summary),
      description: capText(adfToText(description)),
    };

    const submittedAt = now();
    const updated = {
      ...check,
      status: BugCheckStatus.READING_SUBMITTED,
      reading: text,
      developerAccountId: accountId,
      qaReport,
      readingSubmittedAt: submittedAt,
      enqueueFailed: false,
    };

    // Save first so the worker always finds the record when the job runs.
    await repo.saveBugCheck(updated);
    await audit({
      action: AuditAction.BUG_READING_SUBMITTED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      // Ids only. Never the reading or report text.
      detail: { bugIssueId: check.bugIssueId, bugKey: check.bugKey },
      createdAt: submittedAt,
    });

    try {
      // Only the id travels through the queue. The worker reads the snapshots.
      await enqueue(BUG_COMPARISON_QUEUE, { bugIssueId: check.bugIssueId });
    } catch (err) {
      // Message only: the error object could carry request details.
      console.error('bug comparison enqueue failed:', err && err.message);
      await repo.saveBugCheck({ ...updated, enqueueFailed: true });
    }

    return { status: BugCheckStatus.READING_SUBMITTED };
  }

  /**
   * The ONLY place a bug check is turned into something the panel may see.
   * Same idea as `redactRoundForViewer`: the view is built field by field, so
   * a field added to the stored record later is NOT exposed by accident.
   *
   * Privacy rule (R-TB-5.2): the developer's `reading` is returned only to the
   * developer who wrote it, until the status is COMPLETE. Everyone else gets the
   * `readingSubmitted` flag only. The verdict is hidden until COMPLETE.
   *
   * @param {{ bugKey: string, accountId: string }} args
   */
  async function getView({ bugKey, accountId } = {}) {
    const check = await loadByKey(bugKey);
    const complete = check.status === BugCheckStatus.COMPLETE;
    const submitted = complete || check.status === BugCheckStatus.READING_SUBMITTED;
    const isAuthor =
      typeof accountId === 'string' && accountId !== '' && check.developerAccountId === accountId;

    const view = {
      status: check.status,
      bugKey: check.bugKey,
      storyKey: check.storyKey || null,
      examples: Array.isArray(check.examples)
        ? check.examples.map((e) => ({ id: e.id, given: e.given, when: e.when, then: e.then }))
        : [],
      noExamples: Boolean(check.noExamples),
      readingSubmitted: submitted,
    };

    if (submitted && check.qaReport) {
      view.qaReport = { summary: check.qaReport.summary, description: check.qaReport.description };
    }
    if (submitted && (isAuthor || complete)) {
      view.reading = check.reading;
    }
    if (complete) {
      // `verdict` is the human-overridden value when present, else the AI's.
      view.verdict = check.verdict || check.aiVerdict || null;
      view.reason = check.reason || '';
      view.exampleIds = Array.isArray(check.exampleIds) ? [...check.exampleIds] : [];
    }
    return view;
  }

  /**
   * Lets a human replace the AI verdict. The AI verdict is kept in `aiVerdict`.
   *
   * Who may override: the developer who wrote the reading, or anyone Jira says
   * can edit the bug. The edit check uses asUser() so Jira answers for the
   * caller, not for the app. The developer check needs no Jira call, so it runs first.
   *
   * @param {{ bugKey: string, verdict: string, accountId: string }} args
   */
  async function overrideVerdict({ bugKey, verdict, accountId } = {}) {
    const check = await loadByKey(bugKey);

    if (check.status !== BugCheckStatus.COMPLETE) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'The verdict can only be changed after the comparison is complete.');
    }
    if (!OVERRIDE_VERDICTS.includes(verdict)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'The verdict must be SAME, DIFFERENT, or UNCLEAR.');
    }

    const isDeveloper =
      typeof accountId === 'string' && accountId !== '' && check.developerAccountId === accountId;
    if (!isDeveloper) {
      const perms = await getJiraClient().getMyPermissions(check.bugKey, ['EDIT_ISSUES']);
      const canEdit = Boolean(
        perms && perms.ok && perms.data && perms.data.permissions &&
        perms.data.permissions.EDIT_ISSUES && perms.data.permissions.EDIT_ISSUES.havePermission === true
      );
      if (!canEdit) {
        throw new AppError(ErrorCodes.FORBIDDEN, 'Only the developer or someone who can edit this bug can change the verdict.');
      }
    }

    const from = check.verdict || check.aiVerdict || null;
    const overriddenAt = now();
    await repo.saveBugCheck({ ...check, verdict, overriddenBy: accountId, overriddenAt });

    await audit({
      action: AuditAction.BUG_VERDICT_OVERRIDDEN,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      // Verdict labels and ids only, no reading or report text.
      detail: { bugIssueId: check.bugIssueId, bugKey: check.bugKey, from, to: verdict, aiVerdict: check.aiVerdict || null },
      createdAt: overriddenAt,
    });

    return { status: BugCheckStatus.COMPLETE, verdict, aiVerdict: check.aiVerdict || null };
  }

  return { recordCreatedBug, suggestStories, linkStory, startManual, submitReading, getView, overrideVerdict };
}

/** Default wiring with the real modules, used by the trigger and resolvers. */
export const bugCheckService = createBugCheckService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
});
