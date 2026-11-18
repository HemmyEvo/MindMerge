/**
 * User directory service (global-page-ui task 4.4, owner decision D2).
 *
 * Lets the invite form look people up by name and show display names instead
 * of raw account IDs. Jira is read with asUser() (through the injected
 * client), so the caller only sees users Jira lets them see.
 *
 * Privacy: Jira user objects carry email, avatar URLs, groups and more. This
 * service copies ONLY `accountId`, `displayName` and (for search) `active`
 * into its result. Nothing else can leave this file (R-GP-18.4, R-GP-18.5).
 *
 * Error mapping for failed Jira calls (the front end falls back to a
 * role-only display and an "Account ID" input on ANY error, R-GP-18.8):
 *   - HTTP 401 or 403 (also what Jira returns while the `read:jira-user`
 *     scope is not yet granted)  -> FORBIDDEN
 *   - any other failure, a thrown error, or an unexpected body -> INTERNAL
 * Jira's own error text is never copied into our message.
 * A 200 with an empty list is NOT an error: it means "no matches" (Jira also
 * returns an empty list when the caller lacks "Browse users and groups").
 */
import { createJiraClient } from './jiraClient';
import { AppError, ErrorCodes } from '../lib/errors';

export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 100;
export const MAX_USERS = 10;

// No account ID pattern exists elsewhere in src (the DB column is VARCHAR(128)),
// so accept 1 to 128 letters, digits, ':', '-' and '_'.
const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;

function failureFor(result) {
  if (result && (result.status === 401 || result.status === 403)) {
    return new AppError(ErrorCodes.FORBIDDEN, 'You cannot look up users right now.');
  }
  return new AppError(ErrorCodes.INTERNAL, 'User lookup is unavailable. Please try again.');
}

/** Calls the client; thrown errors and non-array data both become safe AppErrors. */
async function readUsers(call) {
  let result;
  try {
    result = await call();
  } catch {
    throw new AppError(ErrorCodes.INTERNAL, 'User lookup is unavailable. Please try again.');
  }
  if (!result || !result.ok) throw failureFor(result);
  if (!Array.isArray(result.data)) {
    throw new AppError(ErrorCodes.INTERNAL, 'User lookup is unavailable. Please try again.');
  }
  return result.data;
}

/** Whitelist: keeps a user only when it has a usable accountId. */
function toEntry(user, withActive) {
  if (!user || typeof user.accountId !== 'string' || user.accountId.length === 0) return null;
  const entry = {
    accountId: user.accountId,
    displayName: typeof user.displayName === 'string' ? user.displayName : '',
  };
  if (withActive) entry.active = user.active !== false; // only an explicit false is inactive
  return entry;
}

/**
 * @param {object} deps
 * @param {object} [deps.client] Needs searchUsers(query) and getUsersByIds(ids).
 *   Defaults to the real Jira client; tests inject a fake.
 */
export function createUserDirectoryService({ client } = {}) {
  // Created lazily so importing this module never touches @forge/api calls.
  const getClient = () => client || createJiraClient();

  return {
    /** @returns {Promise<{ users: { accountId: string, displayName: string, active: boolean }[] }>} */
    async searchUsers({ query } = {}) {
      const text = typeof query === 'string' ? query.trim() : '';
      if (text.length < MIN_QUERY_LENGTH || text.length > MAX_QUERY_LENGTH) {
        throw new AppError(
          ErrorCodes.INVALID_INPUT,
          `Type ${MIN_QUERY_LENGTH} to ${MAX_QUERY_LENGTH} characters to search.`,
        );
      }
      const raw = await readUsers(() => getClient().searchUsers(text));
      const users = raw
        .map((user) => toEntry(user, true))
        .filter(Boolean)
        .slice(0, MAX_USERS);
      return { users };
    },

    /** @returns {Promise<{ users: { accountId: string, displayName: string }[] }>} */
    async getUsers({ accountIds } = {}) {
      const valid =
        Array.isArray(accountIds) &&
        accountIds.length >= 1 &&
        accountIds.length <= MAX_USERS &&
        accountIds.every((id) => typeof id === 'string' && ACCOUNT_ID_PATTERN.test(id));
      if (!valid) {
        throw new AppError(
          ErrorCodes.INVALID_INPUT,
          `Provide 1 to ${MAX_USERS} valid account IDs.`,
        );
      }
      const raw = await readUsers(() => getClient().getUsersByIds(accountIds));
      const users = raw
        .map((user) => toEntry(user, false))
        .filter(Boolean)
        .slice(0, MAX_USERS);
      return { users };
    },
  };
}

/** Default wiring with the real Jira client, used by resolvers. */
export const userDirectoryService = createUserDirectoryService();
