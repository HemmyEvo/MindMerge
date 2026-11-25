/**
 * agreedExamplesReader: read-only view of the agreed examples (R-CE-6.1, R-CE-6.2).
 *
 * Where the data comes from: ONLY the `symmetry.agreedExamples` Jira issue
 * property, read through jiraWriter.readAgreedExamples (a GET made with
 * asUser()). Nothing here touches app storage and nothing parses the issue
 * description (R-CE-6.2, R-CE-6.3).
 *
 * Why no round-membership check: the property is the "single source of truth"
 * that every person and AI agent who can see the issue is meant to read.
 * asUser() makes Jira itself refuse the call (404/403) when the caller cannot
 * see the issue, so Atlassian permissions are the access rule. The property
 * only exists after the PM approved it (round DONE), and it holds no player
 * answers, so no blind-round answer can leak through it.
 *
 * Judge Mode: JUDGE rounds never write this property (R-CE-5.7), so for a
 * JUDGE round this reader finds nothing. The panel (task 7.2) shows
 * `getRoundState().examples` for JUDGE rounds and this reader for LIVE rounds.
 *
 * The result is built field by field. Anything unexpected in the stored JSON
 * (extra keys, wrong types) is dropped instead of being passed to the browser.
 */
import { AppError, ErrorCodes } from '../lib/errors';
import { readAgreedExamples as defaultRead } from './jiraWriter';

/** Highest property schemaVersion this code understands (see resolutionService). */
export const SUPPORTED_SCHEMA_VERSION = 1;

/** Same shape the frontend uses for Jira issue keys, e.g. KAN-12. */
export const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,9}$/;

const str = (value) => (typeof value === 'string' ? value : '');

/**
 * Picks the issue key: the signed Forge context wins; the payload value is only
 * a fallback hint (project page) and must look like a Jira key.
 */
export function pickIssueKey(contextKey, payloadKey) {
  if (typeof contextKey === 'string' && contextKey) return contextKey;
  if (typeof payloadKey === 'string' && ISSUE_KEY_PATTERN.test(payloadKey)) return payloadKey;
  throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid issue key is required.');
}

/**
 * Turns the raw property value into the client-safe shape.
 * @returns {object} `{ found: false, examples: null }` when absent or unusable,
 *   otherwise the safe fields plus `found: true`.
 */
export function toClientShape(property) {
  const absent = { found: false, examples: null };
  if (property === null || property === undefined) return absent;

  const usable =
    typeof property === 'object' &&
    !Array.isArray(property) &&
    typeof property.schemaVersion === 'number' &&
    Number.isFinite(property.schemaVersion) &&
    typeof property.roundId === 'string' &&
    property.roundId !== '' &&
    Array.isArray(property.examples);
  if (!usable) return { ...absent, malformed: true };

  const examples = property.examples
    .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
    .map((e) => ({
      id: str(e.id),
      questionId: str(e.questionId),
      given: str(e.given),
      when: str(e.when),
      then: str(e.then),
    }));

  const version = Number.isInteger(property.version) && property.version >= 1 ? property.version : 1;
  const result = {
    found: true,
    schemaVersion: property.schemaVersion,
    version,
    roundId: property.roundId,
    approvedBy: str(property.approvedBy),
    approvedAt: str(property.approvedAt),
    supersedes: typeof property.supersedes === 'string' && property.supersedes ? property.supersedes : null,
    examples,
  };
  // A newer app version may have changed field meaning: show what is safe, flag it.
  if (property.schemaVersion > SUPPORTED_SCHEMA_VERSION) result.unsupportedSchemaVersion = true;
  return result;
}

/**
 * @param {{ issueKey: string, read?: Function }} args  `read` is injectable for tests.
 */
export async function getAgreedExamples({ issueKey, read = defaultRead }) {
  return toClientShape(await read(issueKey));
}
