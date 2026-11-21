/**
 * Bug-created trigger (test-and-bug-check, task 5.2).
 *
 * Forge calls this for every `avi:jira:created:issue` event. It keeps only
 * Bugs and stores a bug check record in state NEW.
 *
 * Why there is no Jira call: a product event trigger runs as the app and has
 * no user session, so asUser() is unavailable. The payload already holds the
 * issue id, key, and issue type, which is all this step needs. Reading the
 * story or its examples happens later, in the panel, with asUser().
 *
 * Why the Bug filter is here and not in the manifest `filter.expression`: the
 * Forge docs spell the field `issuetype` in payloads and `issueType` in type
 * references. A manifest expression with the wrong spelling would silently
 * drop every event, so we accept both spellings in code.
 *
 * Logs hold ids and keys only. The event can be delayed by up to 3 minutes.
 */
import { bugCheckService } from '../services/bugCheckService';

const BUG_TYPE_NAME = 'Bug';

/** Issue type name from the payload, accepting both documented spellings. */
export function readIssueTypeName(issue) {
  const fields = (issue && issue.fields) || {};
  const type = fields.issuetype?.name ?? fields.issueType?.name;
  return typeof type === 'string' ? type : null;
}

/**
 * @param {object} deps
 * @param {object} deps.service  Needs `recordCreatedBug({ bugIssueId, bugKey })`.
 * @param {Function} [deps.log]
 */
export function createBugCreatedHandler({ service, log = console.log }) {
  return async function handler(event) {
    const issue = event && event.issue;
    if (!issue) return { status: 'skipped', reason: 'no-issue' };

    // Anything that is not a Bug is ignored (R-TB-4.1).
    if (readIssueTypeName(issue) !== BUG_TYPE_NAME) return { status: 'skipped', reason: 'not-a-bug' };

    const { created } = await service.recordCreatedBug({ bugIssueId: issue.id, bugKey: issue.key });
    log(`bug-created ${issue.key}: ${created ? 'bug check recorded' : 'already recorded or incomplete payload'}`);
    return created ? { status: 'created' } : { status: 'skipped', reason: 'not-created' };
  };
}

/** Forge entry point (manifest function `bug-created`). */
export const handler = createBugCreatedHandler({ service: bugCheckService });
