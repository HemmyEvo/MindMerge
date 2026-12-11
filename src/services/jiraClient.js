/**
 * Thin Jira / Confluence REST client used by the context service.
 *
 * Why asUser(): every read here runs with the permissions of the person (or
 * AI agent's user) who triggered the request, so Symmetry can never show
 * someone a story, page, or bug they couldn't open in Jira themselves
 * (tech.md section 5, product rule 4).
 *
 * Why `route`: the `route` tagged template from @forge/api escapes every
 * interpolated value, which prevents path injection through issue keys.
 *
 * Each method returns `{ ok, status, data }` instead of throwing, so the
 * context service can treat a failed sub-fetch as a warning, not a crash.
 */
import api, { route, assumeTrustedRoute } from '@forge/api';

// Most users returned by one name lookup / search (R-GP-18.4, R-GP-18.5).
const MAX_USER_RESULTS = 10;

/*
 * User reads (global-page-ui task 4.3, owner decision D2).
 *
 * Scope finding (Jira Cloud REST v3 docs, checked for task 4.3):
 *   - GET /rest/api/3/user/search : classic scope `read:jira-user`
 *     (granular: read:user:jira, read:user.property:jira,
 *     read:application-role:jira, read:avatar:jira, read:group:jira).
 *   - GET /rest/api/3/user/bulk   : classic scope `read:jira-user`
 *     (granular: read:user:jira, read:application-role:jira,
 *     read:group:jira, read:avatar:jira). The docs mark this operation
 *     "Experimental". It needs one or more `accountId` query parameters and
 *     returns a page object: `{ values: [...] }`.
 * So the single scope `read:jira-user` covers both; no extra scope is needed.
 * (Design "not confirmed" item 8 is settled.) manifest.yml is changed in
 * task 4.6, not here.
 * /user/search needs the "Browse users and groups" permission; without it,
 * Jira returns an empty list, which callers treat as "no matches".
 */

async function toResult(response) {
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null; // 204 or non-JSON body
  }
  return { ok: response.ok, status: response.status, data };
}

export function createJiraClient() {
  return {
    /** GET a Jira issue with only the fields we need. */
    async getIssue(issueKey, fields) {
      const response = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields.join(',')}`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },

    /**
     * Asks Jira which of `permissions` (e.g. ['EDIT_ISSUES']) the CURRENT user
     * holds on an issue. asUser() makes Jira answer for the caller, not the app.
     * `data.permissions.<KEY>.havePermission` is true or false. Covered by
     * `read:jira-work`.
     */
    async getMyPermissions(issueKey, permissions) {
      const list = (Array.isArray(permissions) ? permissions : []).join(',');
      const response = await api
        .asUser()
        .requestJira(route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${list}`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },

    /** Global/project permission check without an issue key (used by global settings). */
    async getGlobalPermissions(permissions) {
      const list = (Array.isArray(permissions) ? permissions : []).join(',');
      const response = await api
        .asUser()
        .requestJira(route`/rest/api/3/mypermissions?permissions=${list}`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },

    /** Site base URL for building direct MindMerge round links in emails. */
    async getServerInfo() {
      const response = await api.asUser().requestJira(route`/rest/api/3/serverInfo`, {
        headers: { Accept: 'application/json' },
      });
      return toResult(response);
    },

    /** Remote links, used to find linked Confluence pages. */
    async getRemoteLinks(issueKey) {
      const response = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },

    /** Enhanced JQL search (POST keeps the JQL out of the URL). */
    async searchJql(jql, fields, maxResults, nextPageToken) {
      const payload = { jql, fields, maxResults };
      // Enhanced search pages by token. Send it only when it is a non-empty
      // string, so existing callers produce the exact same body as before.
      if (typeof nextPageToken === 'string' && nextPageToken !== '') {
        payload.nextPageToken = nextPageToken;
      }
      const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return toResult(response);
    },

    /**
     * Teamwork Graph GraphQL call (Preview API).
     * requestTeamworkGraph exists on asUser() only (not asApp()), so results
     * are permission-filtered for the current user. HTTP 200 does NOT mean
     * success: GraphQL puts failures in `errors`, so we return them too.
     */
    async queryTeamworkGraph(query, variables, operationName) {
      const response = await api.asUser().requestTeamworkGraph(query, variables, operationName);
      const result = await toResult(response);
      const body = result.data || {};
      return { ok: result.ok, status: result.status, data: body.data || null, errors: body.errors || [] };
    },

    /**
     * Find active users by name or email fragment (GET only).
     * `route` URL-encodes the interpolated query, so odd characters cannot
     * change the path. Returns the raw user array in `data` (whitelisting to
     * accountId / displayName / active happens in the next task).
     */
    async searchUsers(query) {
      const response = await api
        .asUser()
        .requestJira(route`/rest/api/3/user/search?query=${query}&maxResults=10`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },

    /**
     * Look up display names for up to 10 account IDs (GET only).
     * The endpoint needs one `accountId` parameter per ID, so the count is
     * variable and `route` cannot be used directly. Each ID is encoded with
     * encodeURIComponent first, then the string is marked trusted.
     * The bulk endpoint wraps results in `{ values: [...] }`; we unwrap it so
     * `data` is a raw array like searchUsers (null when the call failed).
     */
    async getUsersByIds(accountIds) {
      const ids = [...new Set(Array.isArray(accountIds) ? accountIds : [])]
        .filter((id) => typeof id === 'string' && id.length > 0)
        .slice(0, MAX_USER_RESULTS);
      if (ids.length === 0) {
        return { ok: true, status: 200, data: [] }; // nothing to ask Jira
      }
      const queryString = ids.map((id) => `accountId=${encodeURIComponent(id)}`).join('&');
      const response = await api
        .asUser()
        .requestJira(
          assumeTrustedRoute(`/rest/api/3/user/bulk?${queryString}&maxResults=${MAX_USER_RESULTS}`),
          { headers: { Accept: 'application/json' } },
        );
      const result = await toResult(response);
      const values = result.data && Array.isArray(result.data.values) ? result.data.values : null;
      return { ...result, data: result.ok ? values || [] : null };
    },

    /** Confluence page body (storage format) for a short summary. */
    async getConfluencePage(pageId) {
      const response = await api
        .asUser()
        .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, {
          headers: { Accept: 'application/json' },
        });
      return toResult(response);
    },
  };
}
