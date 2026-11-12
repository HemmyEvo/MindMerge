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
import api, { route } from '@forge/api';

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
    async searchJql(jql, fields, maxResults) {
      const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jql, fields, maxResults }),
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
