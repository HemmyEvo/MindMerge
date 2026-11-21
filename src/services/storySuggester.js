/**
 * storySuggester: suggests stories a new bug may belong to (R-TB-4.3, R-TB-4.4).
 *
 * Strategies, in order (each one adds candidates; a failure only adds a warning):
 *   1. Teamwork Graph  (source 'GRAPH')  persisted query key from env TWG_RELATED_STORIES_QUERY_KEY
 *   2. The bug's issue links (source 'LINK'), stories only
 *   3. Stories sharing a component with the bug, by JQL (source 'JQL')
 *
 * Why asUser(): every read goes through the injected Jira client, which calls
 * Jira with the caller's own permissions, so a hidden story is never suggested.
 * This file makes GET-style reads only. It never writes to Jira.
 *
 * Why a budget: the panel must answer in about 2 seconds. A total deadline of
 * 1500 ms is enforced; when it passes we return whatever we have collected.
 * Teamwork Graph also gets its own smaller slice, so a slow graph cannot eat
 * the whole budget and starve the cheaper link and JQL strategies.
 *
 * Why only stories with examples: a bug can only be compared against agreed
 * examples, so a story without them is useless here. We check with
 * `readExamples` (the issue property reader); JQL on app properties is not
 * possible because this app has no indexed entity property module.
 */
import { createJiraClient } from './jiraClient';
import { quoteJqlValue, buildIssueAri } from './contextService';
import { getAgreedExamples } from './agreedExamplesReader';

export const MAX_SUGGESTIONS = 5;
export const MAX_EXAMPLE_READS = 5;
export const TOTAL_BUDGET_MS = 1500;
export const GRAPH_BUDGET_MS = 700;
export const GRAPH_STORIES_OPERATION_NAME = 'symmetry_relatedStories';

const BUG_FIELDS = ['summary', 'issuelinks', 'components'];
const STORY_FIELDS = ['summary', 'issuetype'];

// Same documented shape as the related-bugs query in contextService; only the
// operation name differs. It selects ids only, details come from Jira REST.
export const RELATED_STORIES_GRAPHQL = `
query ${GRAPH_STORIES_OPERATION_NAME}($queryKey: String!, $queryParams: CypherRequestParams) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
    edges {
      node {
        columns {
          key
          value {
            __typename
            ... on CypherQueryResultListNode {
              nodes { id data { __typename ... on JiraWorkItem { id } } }
            }
          }
        }
      }
    }
  }
}`;

/** True when the issue type looks like a story (not a Bug, not a sub-task, not an epic). */
function isStoryType(issuetype) {
  if (!issuetype || typeof issuetype.name !== 'string') return false;
  if (issuetype.name.trim().toLowerCase() === 'bug') return false;
  if (issuetype.subtask === true) return false;
  if (typeof issuetype.hierarchyLevel === 'number' && issuetype.hierarchyLevel !== 0) return false;
  return true;
}

/** Pulls numeric Jira issue ids out of a Teamwork Graph customQuery response. */
function extractGraphIssueIds(data) {
  const ids = [];
  const edges = (data && data.customQuery && data.customQuery.edges) || [];
  for (const edge of edges) {
    for (const column of (edge && edge.node && edge.node.columns) || []) {
      for (const node of (column && column.value && column.value.nodes) || []) {
        const ari = (node && node.data && node.data.id) || (node && node.id);
        const match = typeof ari === 'string' ? ari.match(/:issue\/(\d+)$/) : null;
        if (match && !ids.includes(match[1])) ids.push(match[1]);
      }
    }
  }
  return ids;
}

/** Resolves with `fallback` if `promise` has not settled within `ms`. Rejections of `promise` still propagate. */
function withTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(0, ms));
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {object} [deps]
 * @param {object} [deps.client]        Jira client: getIssue, searchJql, queryTeamworkGraph (asUser)
 * @param {Function} [deps.readExamples] ({ issueKey }) => { found, examples }; defaults to the issue property reader
 * @param {Function} [deps.now]         clock in ms, injectable for tests
 * @param {number} [deps.budgetMs]      total budget (default 1500)
 * @param {number} [deps.graphBudgetMs] slice of the budget for Teamwork Graph (default 700)
 * @param {string} [deps.queryKey]      persisted query key; defaults to env TWG_RELATED_STORIES_QUERY_KEY
 */
export function createStorySuggester({
  client,
  readExamples,
  now = Date.now,
  budgetMs = TOTAL_BUDGET_MS,
  graphBudgetMs = GRAPH_BUDGET_MS,
  queryKey,
} = {}) {
  const getClient = () => client || createJiraClient();
  const read = readExamples || (({ issueKey }) => getAgreedExamples({ issueKey }));

  /**
   * @param {{ bugKey: string, cloudId?: string }} args
   * @returns {Promise<{ suggestions: Array<{key:string,summary:string,source:'GRAPH'|'LINK'|'JQL'}>, warnings: string[] }>}
   */
  async function suggestStories({ bugKey, cloudId } = {}) {
    const deadline = now() + budgetMs;
    const remaining = () => deadline - now();
    const warnings = [];
    const candidates = []; // { key, summary, source }, de-duplicated, in strategy order
    const seen = new Set([bugKey]);
    const addCandidate = (key, summary, source) => {
      if (typeof key !== 'string' || !key || seen.has(key)) return;
      seen.add(key);
      candidates.push({ key, summary: typeof summary === 'string' ? summary : '', source });
    };

    const jira = getClient();

    // One read of the bug gives us its id (for the graph), links and components.
    let bug = null;
    try {
      const result = await withTimeout(jira.getIssue(bugKey, BUG_FIELDS), remaining(), null);
      if (result && result.ok && result.data) bug = result.data;
      else warnings.push(`Could not read ${bugKey} to suggest stories`);
    } catch (error) {
      warnings.push(`Could not read ${bugKey} to suggest stories: ${error.message}`);
    }

    // Strategy 1: Teamwork Graph, with its own time slice.
    const graphKey = queryKey || (typeof process !== 'undefined' && process.env && process.env.TWG_RELATED_STORIES_QUERY_KEY);
    if (!graphKey) warnings.push('Teamwork Graph unavailable: no persisted query key configured');
    else if (!cloudId) warnings.push('Teamwork Graph unavailable: cloudId not provided');
    else if (!bug || !bug.id) warnings.push('Teamwork Graph unavailable: bug id not known');
    else if (remaining() > 0) {
      const graphRun = (async () => {
        const graph = await jira.queryTeamworkGraph(
          RELATED_STORIES_GRAPHQL,
          { queryKey: graphKey, queryParams: { id: buildIssueAri(cloudId, bug.id) } },
          GRAPH_STORIES_OPERATION_NAME
        );
        if (!graph || !graph.ok || !graph.data || (graph.errors && graph.errors.length)) return { failed: true };
        const found = [];
        for (const id of extractGraphIssueIds(graph.data).filter((i) => i !== String(bug.id))) {
          if (found.length >= MAX_SUGGESTIONS) break;
          const issue = await jira.getIssue(id, STORY_FIELDS);
          if (issue && issue.ok && issue.data && isStoryType(issue.data.fields && issue.data.fields.issuetype)) {
            found.push({ key: issue.data.key, summary: issue.data.fields.summary });
          }
        }
        return { found };
      })();
      try {
        const outcome = await withTimeout(graphRun, Math.min(graphBudgetMs, remaining()), { timedOut: true });
        if (outcome.timedOut) warnings.push('Teamwork Graph unavailable: timed out');
        else if (outcome.failed || outcome.found.length === 0) warnings.push('Teamwork Graph unavailable: no results');
        else outcome.found.forEach((s) => addCandidate(s.key, s.summary, 'GRAPH'));
      } catch (error) {
        warnings.push(`Teamwork Graph unavailable: ${error.message}`);
      }
    }

    // Strategy 2: stories linked to the bug.
    if (bug && remaining() > 0) {
      const links = (bug.fields && bug.fields.issuelinks) || [];
      for (const link of Array.isArray(links) ? links : []) {
        const other = link && (link.outwardIssue || link.inwardIssue);
        const f = other && other.fields;
        if (other && isStoryType(f && f.issuetype)) addCandidate(other.key, f.summary, 'LINK');
      }
    }

    // Strategy 3: stories sharing a component. Values are quoted against JQL injection.
    if (bug && remaining() > 0) {
      const components = ((bug.fields && bug.fields.components) || []).map((c) => c && c.name).filter(Boolean);
      if (components.length > 0) {
        // Type filtering is done in code: "issuetype = Story" is a JQL error on sites without that type.
        const jql =
          `issuetype in standardIssueTypes() AND component in (${components.map(quoteJqlValue).join(', ')})` +
          ` AND key != ${quoteJqlValue(bugKey)} ORDER BY updated DESC`;
        try {
          const result = await withTimeout(jira.searchJql(jql, STORY_FIELDS, MAX_SUGGESTIONS * 2), remaining(), null);
          if (result && result.ok && result.data && Array.isArray(result.data.issues)) {
            for (const issue of result.data.issues) {
              if (isStoryType(issue.fields && issue.fields.issuetype)) addCandidate(issue.key, issue.fields.summary, 'JQL');
            }
          } else if (result) {
            warnings.push(`Component story search failed (HTTP ${result.status})`);
          }
        } catch (error) {
          warnings.push(`Component story search failed: ${error.message}`);
        }
      }
    }

    // Keep only candidates that have agreed examples (at most 5 reads, within budget).
    const suggestions = [];
    let reads = 0;
    for (const candidate of candidates) {
      if (suggestions.length >= MAX_SUGGESTIONS || reads >= MAX_EXAMPLE_READS) break;
      if (remaining() <= 0) {
        warnings.push('Story suggestions stopped early: time budget reached');
        break;
      }
      reads += 1;
      try {
        const found = await withTimeout(read({ issueKey: candidate.key }), remaining(), null);
        if (found && found.found && Array.isArray(found.examples) && found.examples.length > 0) suggestions.push(candidate);
      } catch {
        // Unreadable candidate (no access or a transient error): leave it out quietly.
      }
    }

    return { suggestions, warnings };
  }

  return { suggestStories };
}
