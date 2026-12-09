/**
 * Context service: gathers the facts a round's questions are grounded in.
 *
 * Task 2.1 (this file today): fetch the Jira story.
 * Later tasks add to this module without changing `fetchStory`:
 *   2.2 linked Confluence pages   2.3 Teamwork Graph bugs
 *   2.4 JQL / link fallback       2.5 final context + warnings
 *   2.6 JUDGE-mode sample hook
 *
 * Why asUser(): the Jira client (jiraClient.js) calls
 * `api.asUser().requestJira(route`...`)`, so every read runs with the
 * permissions of the person who started the round. Symmetry therefore never
 * shows a story someone couldn't open in Jira (R-RE-2.1, tech.md section 5).
 *
 * Why a client is injected: unit tests pass a fake, so no Forge runtime or
 * network is needed.
 */
import { adfToText, splitAcceptanceCriteria, stripMarkup } from '../lib/adf';
import { createJiraClient } from './jiraClient';
import { getJudgeSampleContext } from '../judge/sampleContext';

// Standard Jira fields we need. A custom Acceptance Criteria field is added
// on demand (see fetchStory options).
const STORY_FIELDS = ['summary', 'description', 'components', 'labels', 'issuelinks', 'issuetype', 'status'];

/** Reads the readable value of a custom field (string, ADF, or option). */
function customFieldText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (value.type === 'doc') return adfToText(value);
  if (typeof value.value === 'string') return value.value.trim();
  return '';
}

/**
 * Collects every URL in an ADF document (link marks, inline cards).
 * Used to spot Confluence page links written into a description.
 */
export function collectAdfUrls(doc) {
  const urls = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.attrs && typeof node.attrs.url === 'string') urls.push(node.attrs.url);
    if (Array.isArray(node.marks)) {
      node.marks.forEach((m) => {
        if (m && m.type === 'link' && m.attrs && typeof m.attrs.href === 'string') urls.push(m.attrs.href);
      });
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(doc);
  return urls;
}

/** Flattens Jira's issuelinks into one item per linked issue. */
function mapIssueLinks(issueKey, links) {
  return (Array.isArray(links) ? links : [])
    .map((link) => {
      // A link has either an outwardIssue or an inwardIssue, never both.
      const outward = Boolean(link.outwardIssue);
      const other = link.outwardIssue || link.inwardIssue;
      if (!other) return null;
      const fields = other.fields || {};
      return {
        key: other.key,
        summary: fields.summary || '',
        type: (link.type && (outward ? link.type.outward : link.type.inward)) || '',
        issueType: (fields.issuetype && fields.issuetype.name) || '',
        status: (fields.status && fields.status.name) || '',
        source_ref: issueKey, // the link lives on this story
      };
    })
    .filter(Boolean);
}

/**
 * Fetches the story (R-RE-2.1).
 *
 * @param {string} issueKey
 * @param {object} [options]
 * @param {object} [options.client]  Jira client with getIssue(); defaults to the real one.
 * @param {string} [options.acceptanceCriteriaFieldId]  e.g. "customfield_10050", if the site has one.
 * @returns {Promise<object>} story with `source_ref`; throws if the story itself can't be read.
 */
export async function fetchStory(issueKey, options = {}) {
  const client = options.client || createJiraClient();
  const acFieldId = options.acceptanceCriteriaFieldId;
  const fields = acFieldId ? [...STORY_FIELDS, acFieldId] : STORY_FIELDS;

  const result = await client.getIssue(issueKey, fields);
  if (!result.ok || !result.data) {
    // The story is the one thing a round cannot start without, so fail loudly.
    const error = new Error(`Could not read story ${issueKey} (HTTP ${result.status})`);
    error.status = result.status;
    throw error;
  }

  const f = result.data.fields || {};

  // Prefer the dedicated field; otherwise look for an "Acceptance criteria"
  // heading inside the description.
  const split = splitAcceptanceCriteria(f.description);
  const fieldCriteria = acFieldId ? customFieldText(f[acFieldId]) : '';
  const acceptanceCriteria = fieldCriteria || split.acceptanceCriteria;

  return {
    key: result.data.key || issueKey,
    summary: f.summary || '',
    text: split.storyText, // description without the AC section, as plain text
    acceptanceCriteria,
    components: (f.components || []).map((c) => c.name),
    labels: Array.isArray(f.labels) ? f.labels : [],
    links: mapIssueLinks(issueKey, f.issuelinks),
    // URLs found in the description; fetchConfluencePages scans them for pages.
    descriptionUrls: collectAdfUrls(f.description),
    source_ref: issueKey,
  };
}

// ---------------------------------------------------------------------------
// Task 2.2: linked Confluence pages (R-RE-2.2, R-RE-2.6)
// ---------------------------------------------------------------------------

// Caps keep the AI prompt small and the round start fast.
export const MAX_CONFLUENCE_PAGES = 5;
export const MAX_EXCERPT_CHARS = 500;

// HTTP statuses meaning "you may not see this page" -> omit quietly (R-RE-2.6).
const NO_ACCESS_STATUSES = new Set([401, 403, 404]);

/**
 * Extracts a Confluence page ID from a URL or applink globalId.
 * Handles /wiki/spaces/KEY/pages/12345/Title and ...?pageId=12345.
 * Short links (/wiki/x/AbC) carry no ID and return null.
 */
export function extractConfluencePageId(text) {
  const value = String(text || '');
  const fromPath = value.match(/\/wiki\/(?:spaces\/[^/]+|display\/[^/]+)\/pages\/(\d+)/);
  if (fromPath) return fromPath[1];
  const fromQuery = value.match(/[?&]pageId=(\d+)/);
  return fromQuery ? fromQuery[1] : null;
}

/** True when a URL points at a Confluence wiki. */
function isConfluenceUrl(url) {
  return /\/wiki\//.test(String(url || ''));
}

/** Collapses a storage-format body into a short plain-text excerpt. */
function makeExcerpt(storageHtml) {
  const text = stripMarkup(storageHtml);
  return text.length > MAX_EXCERPT_CHARS ? `${text.slice(0, MAX_EXCERPT_CHARS).trimEnd()}…` : text;
}

/**
 * Finds linked Confluence pages (remote links + description URLs), fetches
 * each with asUser(), and returns title + short excerpt.
 *
 * Never throws: a page the user can't open is omitted (R-RE-2.6) and any
 * problem is recorded in `warnings`, so the round still starts.
 *
 * @param {string} issueKey
 * @param {object} [options]
 * @param {object} [options.client]  needs getRemoteLinks() and getConfluencePage()
 * @param {string[]} [options.descriptionUrls]  e.g. `story.descriptionUrls`
 * @returns {Promise<{ pages: Array<{pageId:string,title:string,excerpt:string,url:string,source_ref:string}>, warnings: string[] }>}
 */
export async function fetchConfluencePages(issueKey, options = {}) {
  const client = options.client || createJiraClient();
  const warnings = [];
  const candidates = new Map(); // pageId -> url, de-duplicated, insertion order kept

  // 1) Remote links on the issue.
  try {
    const result = await client.getRemoteLinks(issueKey);
    if (result.ok && Array.isArray(result.data)) {
      for (const link of result.data) {
        const url = link && link.object && link.object.url;
        const pageId = extractConfluencePageId(url) || extractConfluencePageId(link && link.globalId);
        if (pageId && (isConfluenceUrl(url) || !url) && !candidates.has(pageId)) candidates.set(pageId, url || '');
      }
    } else if (!NO_ACCESS_STATUSES.has(result.status)) {
      warnings.push(`Could not read remote links for ${issueKey} (HTTP ${result.status})`);
    }
  } catch (error) {
    warnings.push(`Could not read remote links for ${issueKey}: ${error.message}`);
  }

  // 2) Confluence URLs written in the description.
  for (const url of options.descriptionUrls || []) {
    const pageId = isConfluenceUrl(url) ? extractConfluencePageId(url) : null;
    if (pageId && !candidates.has(pageId)) candidates.set(pageId, url);
  }

  // 3) Fetch up to the cap, one at a time (few pages, gentle on rate limits).
  const ids = [...candidates.keys()];
  if (ids.length > MAX_CONFLUENCE_PAGES) {
    warnings.push(`Linked Confluence pages limited to ${MAX_CONFLUENCE_PAGES} of ${ids.length}`);
  }

  const pages = [];
  for (const pageId of ids.slice(0, MAX_CONFLUENCE_PAGES)) {
    try {
      const result = await client.getConfluencePage(pageId);
      if (NO_ACCESS_STATUSES.has(result.status)) {
        warnings.push(`Confluence page ${pageId} omitted: no access (HTTP ${result.status})`);
      } else if (!result.ok || !result.data) {
        warnings.push(`Confluence page ${pageId} omitted: HTTP ${result.status}`);
      } else {
        const body = result.data.body && result.data.body.storage && result.data.body.storage.value;
        pages.push({
          pageId,
          title: result.data.title || '',
          excerpt: makeExcerpt(body),
          url: candidates.get(pageId),
          source_ref: pageId,
        });
      }
    } catch (error) {
      warnings.push(`Confluence page ${pageId} omitted: ${error.message}`);
    }
  }

  return { pages, warnings };
}

// ---------------------------------------------------------------------------
// Task 2.3: Teamwork Graph related bugs (R-RE-2.3)
// ---------------------------------------------------------------------------
//
// Teamwork Graph (TWG) is a Preview API. Facts from Atlassian's docs:
//  - Forge calls it with api.asUser().requestTeamworkGraph(query, variables, operationName)
//    (asUser only, so results are filtered to what the user may see).
//  - Apps cannot send raw Cypher. There is no curated query for "bugs related
//    to a work item", so we run a *persisted Cypher query* that the team
//    registers once (TWG Query Builder) and whose `queryKey` is supplied via
//    options.queryKey or the TWG_RELATED_BUGS_QUERY_KEY environment variable.
//    The Cypher takes `$id` (the issue ARI) and returns `collect(distinct bug) as bugs`.
//  - Operation names must look like `company_operation`.
//  - A scope is needed per object type: read:graph:issue:jira.
//  - HTTP 200 can still carry `errors`, and a missing scope yields EMPTY
//    results rather than an error.
// So any failure OR empty result is reported as `available: false`, letting
// task 2.4 fall back to issue links / components / JQL.

export const MAX_RELATED_BUGS = 10;
export const GRAPH_OPERATION_NAME = 'symmetry_relatedBugs';

// Selects only `id` (documented on every node) and resolves the rest through
// Jira REST, so we never guess at GraphQL field names.
export const RELATED_BUGS_GRAPHQL = `
query ${GRAPH_OPERATION_NAME}($queryKey: String!, $queryParams: CypherRequestParams) {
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

/** Builds the issue ARI TWG expects: ari:cloud:jira:{cloudId}:issue/{issueId}. */
export function buildIssueAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

/** Pulls numeric Jira issue IDs out of a customQuery response. */
function extractGraphIssueIds(data) {
  const ids = [];
  const edges = (data && data.customQuery && data.customQuery.edges) || [];
  for (const edge of edges) {
    for (const column of (edge && edge.node && edge.node.columns) || []) {
      for (const node of (column && column.value && column.value.nodes) || []) {
        // Prefer the hydrated JiraWorkItem id, else the node id; both are issue ARIs.
        const ari = (node && node.data && node.data.id) || (node && node.id);
        const match = typeof ari === 'string' ? ari.match(/:issue\/(\d+)$/) : null;
        if (match && !ids.includes(match[1])) ids.push(match[1]);
      }
    }
  }
  return ids;
}

/**
 * Finds up to 10 related past bugs through Teamwork Graph.
 *
 * Never throws. When TWG is absent, unconfigured, errors, or returns nothing,
 * it returns `available: false` (with a warning) so the caller can fall back.
 *
 * @param {string} issueKey
 * @param {object} [options]
 * @param {object} [options.client]  needs getIssue() and queryTeamworkGraph()
 * @param {string} [options.cloudId]  site cloud ID (from the resolver's `req.context.cloudId`)
 * @param {string} [options.queryKey]  persisted query key; defaults to env TWG_RELATED_BUGS_QUERY_KEY
 * @returns {Promise<{ available: boolean, bugs: Array<{key:string,summary:string,status:string,components:string[],labels:string[],source_ref:string}>, warnings: string[] }>}
 */
export async function fetchRelatedBugsFromGraph(issueKey, options = {}) {
  const client = options.client || createJiraClient();
  const queryKey = options.queryKey || (typeof process !== 'undefined' && process.env && process.env.TWG_RELATED_BUGS_QUERY_KEY);
  const unavailable = (reason) => ({ available: false, bugs: [], warnings: [`Teamwork Graph unavailable: ${reason}`] });

  if (!queryKey) return unavailable('no persisted query key configured');
  if (!options.cloudId) return unavailable('cloudId not provided');

  try {
    // 1) The graph needs the numeric issue ID to build the ARI.
    const story = await client.getIssue(issueKey, ['summary']);
    if (!story.ok || !story.data || !story.data.id) return unavailable(`could not read ${issueKey} (HTTP ${story.status})`);

    // 2) Ask the graph. Success = data present AND no errors (HTTP 200 is not enough).
    const graph = await client.queryTeamworkGraph(
      RELATED_BUGS_GRAPHQL,
      { queryKey, queryParams: { id: buildIssueAri(options.cloudId, story.data.id) } },
      GRAPH_OPERATION_NAME
    );
    if (!graph.ok || !graph.data || (graph.errors && graph.errors.length)) {
      const detail = graph.errors && graph.errors[0] ? graph.errors[0].message : `HTTP ${graph.status}`;
      return unavailable(String(detail).slice(0, 160));
    }

    const ids = extractGraphIssueIds(graph.data).filter((id) => id !== String(story.data.id));
    // Empty is ambiguous (no bugs vs. missing scope), so let the fallback run.
    if (ids.length === 0) return unavailable('query returned no results (check read:graph:issue:jira scope)');

    // 3) Resolve details with asUser() Jira reads; this also drops anything the user can't open.
    const warnings = [];
    const bugs = [];
    for (const id of ids) {
      if (bugs.length >= MAX_RELATED_BUGS) break;
      try {
        const result = await client.getIssue(id, ['summary', 'status', 'components', 'labels', 'issuetype']);
        if (!result.ok || !result.data) continue; // no access or gone: omit quietly
        const f = result.data.fields || {};
        if (!f.issuetype || f.issuetype.name !== 'Bug') continue;
        bugs.push({
          key: result.data.key,
          summary: f.summary || '',
          status: (f.status && f.status.name) || '',
          components: (f.components || []).map((c) => c.name),
          labels: Array.isArray(f.labels) ? f.labels : [],
          source_ref: result.data.key,
        });
      } catch (error) {
        warnings.push(`Related bug ${id} omitted: ${error.message}`);
      }
    }

    if (bugs.length === 0) return { available: false, bugs: [], warnings: [...warnings, 'Teamwork Graph unavailable: no readable bugs in results'] };
    return { available: true, bugs, warnings };
  } catch (error) {
    return unavailable(error.message);
  }
}

// ---------------------------------------------------------------------------
// Task 2.4: fallback when Teamwork Graph is unavailable (R-RE-2.4)
// ---------------------------------------------------------------------------
//
// Order of preference (most to least specific):
//   1) Bug-type issues the story is directly linked to.
//   2) Bugs in the same component(s) found with JQL.
//   3) Only when the story has NO components: bugs sharing a label (task 7.7),
//      ignoring the seed-data marker label so it never links unrelated bugs.
// All reads use asUser() through the client, so users only see bugs they may open.

// Label added by scripts/seed-jira.js; it marks seed data, not a topic.
export const SEED_LABEL = 'symmetry-seed';

/**
 * Quotes a value for safe use inside JQL. JQL strings are wrapped in double
 * quotes, so we escape backslashes first and then double quotes. Newlines are
 * collapsed so a value can never break out of its quoted string (JQL injection).
 */
export function quoteJqlValue(value) {
  const clean = String(value).replace(/[\r\n\t]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${clean}"`;
}

/**
 * Builds the fallback JQL, or returns null when there is nothing to match on.
 * Components win; labels are used only when the story has no components.
 */
export function buildFallbackJql(issueKey, components, labels) {
  const comps = (components || []).filter(Boolean);
  const usefulLabels = (labels || []).filter((l) => l && l !== SEED_LABEL);
  let match;
  if (comps.length > 0) match = `component in (${comps.map(quoteJqlValue).join(', ')})`;
  else if (usefulLabels.length > 0) match = `labels in (${usefulLabels.map(quoteJqlValue).join(', ')})`;
  else return null;
  return `issuetype = Bug AND ${match} AND key != ${quoteJqlValue(issueKey)} ORDER BY created DESC`;
}

const BUG_FIELDS = ['summary', 'status', 'components', 'labels', 'issuetype'];

/** Maps a Jira issue payload to the same bug shape fetchRelatedBugsFromGraph returns. */
function toBug(issue) {
  const f = issue.fields || {};
  return {
    key: issue.key,
    summary: f.summary || '',
    status: (f.status && f.status.name) || '',
    components: (f.components || []).map((c) => c.name),
    labels: Array.isArray(f.labels) ? f.labels : [],
    source_ref: issue.key,
  };
}

/**
 * Finds up to 10 related past bugs without Teamwork Graph.
 *
 * Never throws; problems become `warnings`. Same return shape as
 * fetchRelatedBugsFromGraph, with `available` meaning "found at least one bug".
 *
 * @param {string} issueKey
 * @param {object} [options]
 * @param {object} [options.client]  needs getIssue() and searchJql()
 * @param {object} [options.story]   result of fetchStory, to avoid a second read
 * @returns {Promise<{ available: boolean, bugs: Array<object>, warnings: string[] }>}
 */
export async function fetchRelatedBugsFallback(issueKey, options = {}) {
  const client = options.client || createJiraClient();
  const warnings = [];
  const bugs = [];
  const seen = new Set([issueKey]); // dedupe, and never list the story itself

  const add = (bug) => {
    if (!bug.key || seen.has(bug.key) || bugs.length >= MAX_RELATED_BUGS) return;
    seen.add(bug.key);
    bugs.push(bug);
  };

  try {
    // Need the story's links, components and labels.
    let story = options.story;
    if (!story) {
      try {
        story = await fetchStory(issueKey, { client });
      } catch (error) {
        return { available: false, bugs: [], warnings: [`Fallback bug search skipped: ${error.message}`] };
      }
    }

    // 1) Directly linked Bug issues. Hydrate each so components/labels are present.
    for (const link of story.links || []) {
      if (bugs.length >= MAX_RELATED_BUGS) break;
      if (link.issueType !== 'Bug') continue;
      try {
        const result = await client.getIssue(link.key, BUG_FIELDS);
        if (result.ok && result.data) add(toBug(result.data)); // no access -> omit quietly (R-RE-2.6)
      } catch (error) {
        warnings.push(`Linked bug ${link.key} omitted: ${error.message}`);
      }
    }

    // 2) + 3) JQL by component, or by label when there are no components.
    if (bugs.length < MAX_RELATED_BUGS) {
      const jql = buildFallbackJql(issueKey, story.components, story.labels);
      if (!jql) {
        warnings.push('No components or usable labels on the story; JQL bug search skipped');
      } else {
        try {
          const result = await client.searchJql(jql, BUG_FIELDS, MAX_RELATED_BUGS);
          if (result.ok && result.data && Array.isArray(result.data.issues)) {
            result.data.issues.forEach((issue) => add(toBug(issue)));
          } else {
            warnings.push(`JQL bug search failed (HTTP ${result.status})`);
          }
        } catch (error) {
          warnings.push(`JQL bug search failed: ${error.message}`);
        }
      }
    }
  } catch (error) {
    warnings.push(`Fallback bug search failed: ${error.message}`);
  }

  return { available: bugs.length > 0, bugs, warnings };
}

// ---------------------------------------------------------------------------
// Task 2.5: the single context object (R-RE-2.5)
// ---------------------------------------------------------------------------

/**
 * Gathers story + Confluence pages + related bugs into ONE object.
 *
 * Only an unreadable story throws; every other sub-fetch failure is turned
 * into a warning so the round can still start (R-RE-2.6).
 *
 * @param {string} issueKey
 * @param {object} [options]
 * @param {object} [options.client]  Jira client (injected in tests)
 * @param {string} [options.cloudId]  site cloud ID, for Teamwork Graph
 * @param {string} [options.acceptanceCriteriaFieldId]
 * @param {string} [options.queryKey]  persisted Teamwork Graph query key
 * @returns {Promise<{ story: object, pages: object[], pastBugs: object[], warnings: string[], source: 'GRAPH'|'FALLBACK', source_ref: string }>}
 */
export async function buildContext(issueKey, options = {}) {
  const client = options.client || createJiraClient();
  const warnings = [];

  // 1) The story is mandatory: let its error propagate.
  const story = await fetchStory(issueKey, { client, acceptanceCriteriaFieldId: options.acceptanceCriteriaFieldId });

  // 2) Confluence pages (never throws by design; guard anyway).
  let pages = [];
  try {
    const result = await fetchConfluencePages(issueKey, { client, descriptionUrls: story.descriptionUrls });
    pages = result.pages || [];
    warnings.push(...(result.warnings || []));
  } catch (error) {
    warnings.push(`Confluence pages skipped: ${error.message}`);
  }

  // 3) Related bugs: Teamwork Graph first, then the Jira fallback.
  let pastBugs = [];
  let source = 'FALLBACK';
  try {
    const graph = await fetchRelatedBugsFromGraph(issueKey, { client, cloudId: options.cloudId, queryKey: options.queryKey });
    warnings.push(...(graph.warnings || []));
    if (graph.available) {
      pastBugs = graph.bugs || [];
      source = 'GRAPH';
    } else {
      const fallback = await fetchRelatedBugsFallback(issueKey, { client, story });
      pastBugs = fallback.bugs || [];
      warnings.push(...(fallback.warnings || []));
    }
  } catch (error) {
    warnings.push(`Related bugs skipped: ${error.message}`);
  }

  const bugSource = source === 'GRAPH' ? 'teamwork-graph' : 'jira-search';
  return {
    story,
    pages,
    pastBugs: pastBugs.slice(0, MAX_RELATED_BUGS).map((bug) => ({ ...bug, source: bugSource })),
    warnings,
    source,
    source_ref: issueKey,
  };
}

// ---------------------------------------------------------------------------
// Task 2.6: JUDGE-mode hook point (R-RE-2.7)
// ---------------------------------------------------------------------------

/**
 * Entry point the round engine should call to get context.
 *
 * - mode 'JUDGE': returns bundled sample data from src/judge/sampleContext.js.
 *   It does NOT create or use any client, so Jira and Confluence are never
 *   called and no real issue can be touched (judge-mode isolation).
 * - any other mode (LIVE): delegates to buildContext().
 *
 * @param {string} issueKey
 * @param {object} [options]  same options as buildContext, plus:
 * @param {'LIVE'|'JUDGE'} [options.mode]
 */
export async function getContext(issueKey, options = {}) {
  if (options.mode === 'JUDGE') return getJudgeSampleContext();
  return buildContext(issueKey, options);
}
