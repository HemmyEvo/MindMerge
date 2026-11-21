/**
 * Tests for storySuggester (R-TB-4.3, R-TB-4.4). A fake Jira client and a fake
 * examples reader are used, so no network or storage is touched.
 */
import { createStorySuggester } from './storySuggester';

const STORY = { name: 'Story', hierarchyLevel: 0 };
const BUG = { name: 'Bug', hierarchyLevel: 0 };

const linkTo = (key, issuetype = STORY, summary = `Summary ${key}`) => ({
  outwardIssue: { key, fields: { summary, issuetype } },
});
const jiraIssue = (key, issuetype = STORY) => ({ key, fields: { summary: `Summary ${key}`, issuetype } });

/** Builds a fake client. `bugFields` is what getIssue returns for the bug. */
function makeClient({ bugFields = {}, graph, stories = {}, jqlIssues = [], jqlResult } = {}) {
  return {
    getIssue: jest.fn(async (key) => {
      if (key === 'BUG-1') return { ok: true, status: 200, data: { id: '100', key: 'BUG-1', fields: bugFields } };
      const story = stories[key];
      return story ? { ok: true, status: 200, data: story } : { ok: false, status: 404, data: null };
    }),
    searchJql: jest.fn(async () => jqlResult || { ok: true, status: 200, data: { issues: jqlIssues } }),
    queryTeamworkGraph: jest.fn(graph || (async () => ({ ok: false, status: 500, data: null }))),
  };
}

/** Reader that reports examples for the listed keys only. */
const readerFor = (withExamples) =>
  jest.fn(async ({ issueKey }) =>
    withExamples.includes(issueKey) ? { found: true, examples: [{ id: 'e1' }] } : { found: false, examples: null }
  );

const graphResponse = (ids) => ({
  ok: true,
  status: 200,
  data: {
    customQuery: {
      edges: [{ node: { columns: [{ key: 's', value: { nodes: ids.map((id) => ({ id: `ari:cloud:jira:c1:issue/${id}` })) } }] } }],
    },
  },
});

describe('storySuggester', () => {
  let savedKey;
  beforeEach(() => {
    // Make sure the env key never leaks into tests that expect "no key".
    savedKey = process.env.TWG_RELATED_STORIES_QUERY_KEY;
    delete process.env.TWG_RELATED_STORIES_QUERY_KEY;
  });
  afterEach(() => {
    if (savedKey !== undefined) process.env.TWG_RELATED_STORIES_QUERY_KEY = savedKey;
  });

  it('falls back to links when the graph key is missing', async () => {
    const client = makeClient({ bugFields: { issuelinks: [linkTo('S-1')] } });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor(['S-1']) });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });

    expect(result.suggestions).toEqual([{ key: 'S-1', summary: 'Summary S-1', source: 'LINK' }]);
    expect(result.warnings.join(' ')).toMatch(/Teamwork Graph unavailable/);
    expect(client.queryTeamworkGraph).not.toHaveBeenCalled();
  });

  it('reads the persisted query key from env TWG_RELATED_STORIES_QUERY_KEY', async () => {
    process.env.TWG_RELATED_STORIES_QUERY_KEY = 'env-key';
    const client = makeClient({ graph: async () => graphResponse(['201']), stories: { 201: jiraIssue('S-1') } });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor(['S-1']) });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(client.queryTeamworkGraph.mock.calls[0][1].queryKey).toBe('env-key');
    expect(result.suggestions.map((s) => s.source)).toEqual(['GRAPH']);
  });

  it('reports the graph as unavailable when cloudId is missing', async () => {
    const client = makeClient({ bugFields: { issuelinks: [linkTo('S-1')] } });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor(['S-1']), queryKey: 'k' });
    const result = await suggestStories({ bugKey: 'BUG-1' });
    expect(client.queryTeamworkGraph).not.toHaveBeenCalled();
    expect(result.warnings.join(' ')).toMatch(/cloudId/);
    expect(result.suggestions).toHaveLength(1);
  });

  it('uses graph results first and tags them GRAPH', async () => {
    const client = makeClient({
      bugFields: { issuelinks: [linkTo('S-2')] },
      graph: async () => graphResponse(['201']),
      stories: { 201: jiraIssue('S-1') },
    });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor(['S-1', 'S-2']), queryKey: 'k' });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions.map((s) => [s.key, s.source])).toEqual([
      ['S-1', 'GRAPH'],
      ['S-2', 'LINK'],
    ]);
  });

  it('still returns links when the graph times out', async () => {
    const client = makeClient({
      bugFields: { issuelinks: [linkTo('S-1')] },
      graph: () => new Promise(() => {}), // never settles
    });
    const { suggestStories } = createStorySuggester({
      client,
      readExamples: readerFor(['S-1']),
      queryKey: 'k',
      graphBudgetMs: 20,
    });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions.map((s) => s.key)).toEqual(['S-1']);
    expect(result.warnings.join(' ')).toMatch(/timed out/);
  });

  it('de-duplicates across strategies and never suggests the bug itself', async () => {
    const client = makeClient({
      bugFields: { issuelinks: [linkTo('S-1'), linkTo('S-1')], components: [{ name: 'Checkout' }] },
      jqlIssues: [jiraIssue('S-1'), jiraIssue('BUG-1'), jiraIssue('S-2')],
    });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor(['S-1', 'S-2', 'BUG-1']) });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions.map((s) => [s.key, s.source])).toEqual([
      ['S-1', 'LINK'],
      ['S-2', 'JQL'],
    ]);
  });

  it('quotes component names and the bug key in the JQL', async () => {
    const client = makeClient({ bugFields: { components: [{ name: 'Pay"ments\\ x' }, { name: 'Web' }] } });
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor([]) });
    await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    const jql = client.searchJql.mock.calls[0][0];
    expect(jql).toContain('component in ("Pay\\"ments\\\\ x", "Web")');
    expect(jql).toContain('key != "BUG-1"');
  });

  it('keeps only stories that have agreed examples and ignores bugs', async () => {
    const client = makeClient({
      bugFields: { issuelinks: [linkTo('S-1'), linkTo('S-2'), linkTo('B-9', BUG)] },
    });
    const reader = readerFor(['S-2']);
    const { suggestStories } = createStorySuggester({ client, readExamples: reader });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions.map((s) => s.key)).toEqual(['S-2']);
    expect(reader).not.toHaveBeenCalledWith({ issueKey: 'B-9' });
  });

  it('returns at most 5 suggestions and reads examples at most 5 times', async () => {
    const keys = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5', 'S-6', 'S-7'];
    const client = makeClient({ bugFields: { issuelinks: keys.map((k) => linkTo(k)) } });
    const reader = readerFor(keys);
    const { suggestStories } = createStorySuggester({ client, readExamples: reader });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions).toHaveLength(5);
    expect(reader).toHaveBeenCalledTimes(5);
  });

  it('stops and returns what it has when the 1500 ms budget passes (injected clock)', async () => {
    let t = 0;
    const keys = ['S-1', 'S-2', 'S-3', 'S-4'];
    const client = makeClient({ bugFields: { issuelinks: keys.map((k) => linkTo(k)) } });
    const reader = jest.fn(async () => {
      t += 800; // each example read "takes" 800 ms
      return { found: true, examples: [{ id: 'e1' }] };
    });
    const { suggestStories } = createStorySuggester({ client, readExamples: reader, now: () => t });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions.map((s) => s.key)).toEqual(['S-1', 'S-2']);
    expect(reader).toHaveBeenCalledTimes(2);
    expect(result.warnings.join(' ')).toMatch(/time budget/);
  });

  it('returns an empty result with a warning when the bug cannot be read', async () => {
    const client = makeClient();
    client.getIssue = jest.fn(async () => ({ ok: false, status: 404, data: null }));
    const { suggestStories } = createStorySuggester({ client, readExamples: readerFor([]) });
    const result = await suggestStories({ bugKey: 'BUG-1', cloudId: 'c1' });
    expect(result.suggestions).toEqual([]);
    expect(result.warnings.join(' ')).toMatch(/Could not read BUG-1/);
  });
});
