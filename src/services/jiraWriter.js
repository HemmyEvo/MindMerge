/**
 * jiraWriter: the ONLY module in Symmetry allowed to write to Jira
 * (R-CE-5.1, R-CE-5.7, R-CE-5.8). A static test (jiraWriterOnlyWriter.test.js)
 * fails if any other file under src/ sends a non-GET request to Jira.
 *
 * Docs used (developer.atlassian.com):
 *  - Set issue property:
 *    PUT /rest/api/3/issue/{issueIdOrKey}/properties/{propertyKey}
 *    Success: 200 (updated) or 201 (created). Body must be valid, non-empty
 *    JSON, max 32768 characters. Needs Browse + Edit issues permissions.
 *  - Get my permissions:
 *    GET /rest/api/3/mypermissions?issueKey=KEY&permissions=EDIT_ISSUES
 *    Response: { permissions: { EDIT_ISSUES: { havePermission: true|false } } }
 *
 * REQUIRED SCOPE: `write:jira-work` (classic; granular equivalent would be
 * `write:issue.property:jira`) is needed for the property PUT. It is declared
 * in manifest.yml (task 6.3). The GET calls (mypermissions, issue property)
 * are covered by the existing `read:jira-work` scope. A scope change only takes
 * effect after `forge deploy` + `forge install --upgrade`; until then the PUT
 * fails with 401/403 and this module returns a safe error.
 *
 * Why two identities (design.md "Write-back"):
 *  - asUser() for the permission check: it reflects the invoking PM's own
 *    rights, so the app never writes more than the PM could write.
 *  - asApp() for the PUT: the property is app-owned data, written once after
 *    explicit PM approval. The approver's account ID is stored inside the
 *    property and in the audit log by the caller (task 6.2).
 *
 * IMPORTANT: asUser() only works while a user is invoking the function. So
 * writeAgreedExamples must be called from the resolver path (approveExamples)
 * and NEVER from a queue worker (@forge/events consumer), where there is no
 * invoking user.
 *
 * Error policy: Jira response bodies may echo customer data, so they are never
 * put in an AppError message or logs. We log the HTTP status only.
 */
import api, { route } from '@forge/api';
import { AppError, ErrorCodes } from '../lib/errors';

export const AGREED_EXAMPLES_PROPERTY_KEY = 'symmetry.agreedExamples';

// Jira's documented maximum length for a property value (characters).
export const MAX_PROPERTY_CHARS = 32768;

/**
 * Judge Mode isolation guard (R-CE-5.7). Must be the FIRST thing every write
 * path does, before any network call.
 * Throws FORBIDDEN: a JUDGE round is a sandbox, so writing to Jira is a
 * permission-style refusal, not a recoverable state problem.
 */
export function assertNotJudge(round) {
  if (round && round.mode === 'JUDGE') {
    throw new AppError(
      ErrorCodes.FORBIDDEN,
      'Judge Mode rounds are sandboxed and never write to Jira.'
    );
  }
}

// Defensive shape check; building the property is task 6.2's job.
function assertPropertyShape(property) {
  const ok =
    property &&
    typeof property === 'object' &&
    !Array.isArray(property) &&
    property.schemaVersion !== undefined &&
    typeof property.roundId === 'string' &&
    property.roundId.length > 0 &&
    Array.isArray(property.examples);
  if (!ok) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'The agreed examples are not in the expected format.');
  }
}

// Server-side log: status only, never bodies (they can contain customer data).
function logStatus(what, status) {
  console.error(`jiraWriter: ${what} failed (status ${status})`);
}

/**
 * @param {{ api: object, route: Function }} deps  Injected for tests.
 */
export function createJiraWriter({ api: forgeApi, route: forgeRoute }) {
  /** R-CE-5.8: confirm the invoking user can edit the issue (asUser). */
  async function assertCanEditIssue(issueKey) {
    let response;
    try {
      // `route` URL-encodes issueKey, so it cannot alter the path or query.
      response = await forgeApi
        .asUser()
        .requestJira(forgeRoute`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=EDIT_ISSUES`, {
          headers: { Accept: 'application/json' },
        });
    } catch {
      logStatus('permission check', 'network error');
      throw new AppError(ErrorCodes.INTERNAL, 'Could not verify your permission to edit this issue. Please try again.');
    }

    if (!response.ok) {
      logStatus('permission check', response.status);
      throw new AppError(ErrorCodes.INTERNAL, 'Could not verify your permission to edit this issue. Please try again.');
    }

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    // Anything other than an explicit `true` is treated as "no permission".
    const allowed = body && body.permissions && body.permissions.EDIT_ISSUES &&
      body.permissions.EDIT_ISSUES.havePermission === true;
    if (!allowed) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You need permission to edit this issue to approve examples.');
    }
  }

  /**
   * Writes the already-built property to the issue (R-CE-5.1).
   * Order matters: JUDGE guard -> shape check -> permission (asUser) -> PUT (asApp).
   *
   * @param {{ round: object, issueKey?: string, property: object }} args
   */
  async function writeAgreedExamples({ round, issueKey, property }) {
    assertNotJudge(round); // must stay first: no network call before it

    // Round objects use camelCase `issueKey`; `issue_key` is only a legacy fallback.
    const roundKey = round && (round.issueKey || round.issue_key);
    const key = issueKey || roundKey;
    if (typeof key !== 'string' || key.length === 0) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'An issue key is required.');
    }
    // Whenever the round has a key, the caller's key must be that same key.
    if (roundKey && roundKey !== key) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'The issue key does not match the round.');
    }
    assertPropertyShape(property);

    const body = JSON.stringify(property);
    if (body.length > MAX_PROPERTY_CHARS) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'The agreed examples are too large to save.');
    }

    await assertCanEditIssue(key);

    let response;
    try {
      response = await forgeApi
        .asApp()
        .requestJira(forgeRoute`/rest/api/3/issue/${key}/properties/${AGREED_EXAMPLES_PROPERTY_KEY}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
    } catch {
      logStatus('property write', 'network error');
      throw new AppError(ErrorCodes.INTERNAL, 'Could not save the agreed examples to Jira. Please try again.');
    }

    // 200 = property updated, 201 = property created.
    if (response.status !== 200 && response.status !== 201) {
      logStatus('property write', response.status);
      throw new AppError(ErrorCodes.INTERNAL, 'Could not save the agreed examples to Jira. Please try again.');
    }
    return { ok: true, created: response.status === 201 };
  }

  /**
   * Read helper (GET, asUser so Jira permissions apply). Returns the property
   * value, or null when it does not exist (404).
   */
  async function readAgreedExamples(issueKey) {
    let response;
    try {
      response = await forgeApi
        .asUser()
        .requestJira(forgeRoute`/rest/api/3/issue/${issueKey}/properties/${AGREED_EXAMPLES_PROPERTY_KEY}`, {
          headers: { Accept: 'application/json' },
        });
    } catch {
      logStatus('property read', 'network error');
      throw new AppError(ErrorCodes.INTERNAL, 'Could not read the agreed examples. Please try again.');
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      logStatus('property read', response.status);
      throw new AppError(ErrorCodes.INTERNAL, 'Could not read the agreed examples. Please try again.');
    }
    const data = await response.json();
    return data && data.value !== undefined ? data.value : null;
  }

  /**
   * Sends a free native Jira email notification (`POST /rest/api/3/issue/{key}/notify`)
   * to the given accountIds without posting any comment or editing the issue.
   * Uses `asUser()` so Jira's invoking-user context and notification rules apply.
   */
  async function notifyIssueUsers({ issueKey, accountIds, subject, textBody, htmlBody, round } = {}) {
    assertNotJudge(round);
    const ids = [...new Set((Array.isArray(accountIds) ? accountIds : []).filter((id) => typeof id === 'string' && id.trim()))];
    if (!issueKey || ids.length === 0) return { sent: false, reason: 'NO_RECIPIENTS' };

    try {
      const response = await forgeApi
        .asUser()
        .requestJira(forgeRoute`/rest/api/3/issue/${issueKey}/notify`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subject: String(subject || `MindMerge update for ${issueKey}`).slice(0, 200),
            textBody: String(textBody || ''),
            htmlBody: String(htmlBody || textBody || ''),
            to: {
              users: ids.map((accountId) => ({ accountId })),
            },
          }),
        });
      if (!response || !response.ok) {
        const status = response ? response.status : 0;
        let detail = '';
        if (response && typeof response.text === 'function') {
          try {
            const raw = await response.text();
            const parsed = JSON.parse(raw);
            detail =
              (Array.isArray(parsed.errorMessages) && parsed.errorMessages[0]) ||
              parsed.message ||
              '';
          } catch (_parseErr) {
            // Ignore unparseable error bodies.
          }
        }
        console.error(`jiraWriter: issue notify failed (status ${status || 'unknown'})${detail ? ` - ${detail}` : ''}`);
        return {
          sent: false,
          status,
          ...(detail ? { reason: detail.slice(0, 120) } : {}),
        };
      }
      return { sent: true, count: ids.length, status: response.status };
    } catch (_err) {
      logStatus('issue notify', 'network error');
      return { sent: false, reason: 'NETWORK_ERROR' };
    }
  }

  return { writeAgreedExamples, readAgreedExamples, notifyIssueUsers, assertNotJudge };
}

// Default wiring with the real Forge API.
const defaultWriter = createJiraWriter({ api, route });
export const writeAgreedExamples = defaultWriter.writeAgreedExamples;
export const readAgreedExamples = defaultWriter.readAgreedExamples;
export const notifyIssueUsers = defaultWriter.notifyIssueUsers;
