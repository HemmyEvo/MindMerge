import {
  fetchStory,
  fetchConfluencePages,
  extractConfluencePageId,
  collectAdfUrls,
  MAX_CONFLUENCE_PAGES,
  MAX_EXCERPT_CHARS,
  fetchRelatedBugsFromGraph,
  buildIssueAri,
  MAX_RELATED_BUGS,
  fetchRelatedBugsFallback,
  buildFallbackJql,
  quoteJqlValue,
  buildContext,
  getContext,
} from './contextService';

const heading = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

function fakeClient(response) {
  const calls = [];
  return {
    calls,
    getIssue: async (key, fields) => {
      calls.push({ key, fields });
      return response;
    },
  };
}

const issue = (fields) => ({ ok: true, status: 200, data: { key: 'KAN-1', fields } });

describe('fetchStory', () => {
  test('maps fields, splits AC from the description, and tags source_ref', async () => {
    const client = fakeClient(
      issue({
        summary: 'Pay with wallet',
        description: { type: 'doc', content: [para('As a shopper...'), heading('Acceptance criteria'), para('Balance is deducted')] },
        components: [{ name: 'Payments' }],
        labels: ['wallet'],
        issuelinks: [
          { type: { inward: 'relates to', outward: 'relates to' }, outwardIssue: { key: 'KAN-9', fields: { summary: 'Bug', issuetype: { name: 'Bug' }, status: { name: 'Open' } } } },
          { type: { inward: 'is blocked by', outward: 'blocks' } }, // malformed: skipped
        ],
      })
    );

    const story = await fetchStory('KAN-1', { client });

    expect(client.calls[0].key).toBe('KAN-1');
    expect(story).toMatchObject({
      key: 'KAN-1',
      summary: 'Pay with wallet',
      text: 'As a shopper...',
      acceptanceCriteria: 'Balance is deducted',
      components: ['Payments'],
      labels: ['wallet'],
      source_ref: 'KAN-1',
    });
    expect(story.links).toEqual([
      { key: 'KAN-9', summary: 'Bug', type: 'relates to', issueType: 'Bug', status: 'Open', source_ref: 'KAN-1' },
    ]);
  });

  test('uses the custom AC field when configured and requests it', async () => {
    const client = fakeClient(issue({ summary: 's', description: null, customfield_10050: 'Given X then Y' }));
    const story = await fetchStory('KAN-1', { client, acceptanceCriteriaFieldId: 'customfield_10050' });
    expect(client.calls[0].fields).toContain('customfield_10050');
    expect(story.acceptanceCriteria).toBe('Given X then Y');
    expect(story.text).toBe('');
  });

  test('returns empty AC and lists when absent', async () => {
    const story = await fetchStory('KAN-1', { client: fakeClient(issue({ summary: 's' })) });
    expect(story.acceptanceCriteria).toBe('');
    expect(story.components).toEqual([]);
    expect(story.labels).toEqual([]);
    expect(story.links).toEqual([]);
  });

  test('throws when the story cannot be read', async () => {
    const client = fakeClient({ ok: false, status: 403, data: null });
    await expect(fetchStory('KAN-1', { client })).rejects.toMatchObject({ status: 403 });
  });
});

describe('extractConfluencePageId / collectAdfUrls', () => {
  test('reads page IDs from path, pageId query and rejects short links', () => {
    expect(extractConfluencePageId('https://x.atlassian.net/wiki/spaces/ENG/pages/12345/Wallet+spec')).toBe('12345');
    expect(extractConfluencePageId('https://x.atlassian.net/wiki/pages/viewpage.action?pageId=777')).toBe('777');
    expect(extractConfluencePageId('appId=abc&pageId=42')).toBe('42');
    expect(extractConfluencePageId('https://x.atlassian.net/wiki/x/AbC')).toBeNull();
  });

  test('collects link marks and inline card urls', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'https://a' } }] }] },
        { type: 'inlineCard', attrs: { url: 'https://b' } },
      ],
    };
    expect(collectAdfUrls(doc)).toEqual(['https://a', 'https://b']);
  });
});

describe('fetchConfluencePages', () => {
  const wikiUrl = (id) => `https://x.atlassian.net/wiki/spaces/ENG/pages/${id}/Title`;
  const page = (title, html) => ({ ok: true, status: 200, data: { title, body: { storage: { value: html } } } });

  function fakeConfluenceClient({ links, pages }) {
    const fetched = [];
    return {
      fetched,
      getRemoteLinks: async () => links,
      getConfluencePage: async (id) => {
        fetched.push(id);
        return pages[id] || { ok: false, status: 404, data: null };
      },
    };
  }

  test('returns title, plain-text excerpt and source_ref; de-duplicates sources', async () => {
    const client = fakeConfluenceClient({
      links: { ok: true, status: 200, data: [{ object: { url: wikiUrl(1) } }, { object: { url: 'https://jira.example/other' } }] },
      pages: { 1: page('Wallet spec', '<p>Refunds go <b>back</b> to wallet</p>'), 2: page('Extra', '<p>x</p>') },
    });

    const result = await fetchConfluencePages('KAN-1', { client, descriptionUrls: [wikiUrl(1), wikiUrl(2), 'https://example.com'] });

    expect(client.fetched).toEqual(['1', '2']);
    expect(result.warnings).toEqual([]);
    expect(result.pages[0]).toMatchObject({
      pageId: '1',
      title: 'Wallet spec',
      excerpt: 'Refunds go back to wallet',
      source_ref: '1',
    });
  });

  test('omits pages the user cannot see and records a warning without failing', async () => {
    const client = fakeConfluenceClient({
      links: { ok: true, status: 200, data: [{ object: { url: wikiUrl(1) } }, { object: { url: wikiUrl(2) } }, { object: { url: wikiUrl(3) } }] },
      pages: { 1: { ok: false, status: 403, data: null }, 2: { ok: false, status: 401, data: null }, 3: page('Ok', '<p>fine</p>') },
    });

    const result = await fetchConfluencePages('KAN-1', { client });

    expect(result.pages.map((p) => p.pageId)).toEqual(['3']);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toMatch(/no access/);
  });

  test('treats thrown errors and remote-link failures as warnings', async () => {
    const client = {
      getRemoteLinks: async () => {
        throw new Error('boom');
      },
      getConfluencePage: async () => {
        throw new Error('network');
      },
    };
    const result = await fetchConfluencePages('KAN-1', { client, descriptionUrls: [wikiUrl(9)] });
    expect(result.pages).toEqual([]);
    expect(result.warnings.join(' ')).toMatch(/boom/);
    expect(result.warnings.join(' ')).toMatch(/network/);
  });

  test('caps page count and excerpt length', async () => {
    const ids = Array.from({ length: MAX_CONFLUENCE_PAGES + 2 }, (_, i) => String(i + 1));
    const pages = {};
    ids.forEach((id) => {
      pages[id] = page(`P${id}`, `<p>${'a'.repeat(MAX_EXCERPT_CHARS * 2)}</p>`);
    });
    const client = fakeConfluenceClient({
      links: { ok: true, status: 200, data: ids.map((id) => ({ object: { url: wikiUrl(id) } })) },
      pages,
    });

    const result = await fetchConfluencePages('KAN-1', { client });

    expect(result.pages).toHaveLength(MAX_CONFLUENCE_PAGES);
    expect(result.pages[0].excerpt.length).toBeLessThanOrEqual(MAX_EXCERPT_CHARS + 1);
    expect(result.warnings.join(' ')).toMatch(/limited/);
  });

  test('a 403 on remote links is silent; other remote-link failures warn', async () => {
    const forbidden = fakeConfluenceClient({ links: { ok: false, status: 403, data: null }, pages: {} });
    expect((await fetchConfluencePages('KAN-1', { client: forbidden })).warnings).toEqual([]);
    const broken = fakeConfluenceClient({ links: { ok: false, status: 500, data: null }, pages: {} });
    expect((await fetchConfluencePages('KAN-1', { client: broken })).warnings).toHaveLength(1);
  });
});

describe('fetchRelatedBugsFromGraph', () => {
  const ARI = (id) => `ari:cloud:jira:cloud-1:issue/${id}`;
  const graphData = (ids) => ({
    customQuery: {
      edges: [{ node: { columns: [{ key: 'bugs', value: { nodes: ids.map((id) => ({ id: ARI(id), data: { id: ARI(id) } })) } }] } }],
    },
  });
  const bugIssue = (id, over = {}) => ({
    ok: true,
    status: 200,
    data: {
      id: String(id),
      key: `KAN-${id}`,
      fields: { summary: `Bug ${id}`, status: { name: 'Done' }, components: [{ name: 'Payments' }], labels: ['wallet'], issuetype: { name: 'Bug' }, ...over },
    },
  });

  // Fake client: KAN-1 is the story; other issues are looked up by numeric id.
  function fakeGraphClient({ graph, issues = {} }) {
    const calls = { graph: [], issues: [] };
    return {
      calls,
      getIssue: async (key) => {
        calls.issues.push(key);
        if (key === 'KAN-1') return { ok: true, status: 200, data: { id: '1', key: 'KAN-1' } };
        return issues[key] || { ok: false, status: 404, data: null };
      },
      queryTeamworkGraph: async (query, variables, op) => {
        calls.graph.push({ query, variables, op });
        if (graph instanceof Error) throw graph;
        return graph;
      },
    };
  }
  const opts = (client) => ({ client, cloudId: 'cloud-1', queryKey: 'qk' });

  test('returns mapped bugs with source_ref and sends the issue ARI', async () => {
    const client = fakeGraphClient({ graph: { ok: true, status: 200, data: graphData([2]), errors: [] }, issues: { 2: bugIssue(2) } });
    const result = await fetchRelatedBugsFromGraph('KAN-1', opts(client));
    expect(result.available).toBe(true);
    expect(result.bugs).toEqual([
      { key: 'KAN-2', summary: 'Bug 2', status: 'Done', components: ['Payments'], labels: ['wallet'], source_ref: 'KAN-2' },
    ]);
    expect(client.calls.graph[0].variables).toEqual({ queryKey: 'qk', queryParams: { id: buildIssueAri('cloud-1', '1') } });
    expect(client.calls.graph[0].op).toBe('symmetry_relatedBugs');
  });

  test('caps at 10, skips non-bugs and inaccessible issues, ignores the story itself', async () => {
    const ids = Array.from({ length: 15 }, (_, i) => i + 2);
    const issues = {};
    ids.forEach((id) => {
      issues[id] = bugIssue(id);
    });
    issues[3] = bugIssue(3, { issuetype: { name: 'Story' } });
    delete issues[4]; // 404 for the user
    const client = fakeGraphClient({ graph: { ok: true, status: 200, data: graphData([1, ...ids]), errors: [] }, issues });
    const result = await fetchRelatedBugsFromGraph('KAN-1', opts(client));
    expect(result.bugs).toHaveLength(MAX_RELATED_BUGS);
    const keys = result.bugs.map((b) => b.key);
    expect(keys).not.toContain('KAN-3');
    expect(keys).not.toContain('KAN-4');
    expect(keys).not.toContain('KAN-1');
  });

  test.each([
    ['no query key', { cloudId: 'c' }],
    ['no cloud id', { queryKey: 'qk' }],
  ])('signals unavailable (no throw) with %s', async (_name, extra) => {
    const client = fakeGraphClient({ graph: { ok: true, status: 200, data: graphData([2]), errors: [] } });
    const result = await fetchRelatedBugsFromGraph('KAN-1', { client, ...extra });
    expect(result).toMatchObject({ available: false, bugs: [] });
    expect(result.warnings[0]).toMatch(/Teamwork Graph unavailable/);
    expect(client.calls.graph).toHaveLength(0);
  });

  test('signals unavailable on GraphQL errors in a 200, HTTP failure, thrown error, or empty result', async () => {
    const cases = [
      { ok: true, status: 200, data: null, errors: [{ message: 'User is not permitted' }] },
      { ok: false, status: 503, data: null, errors: [] },
      new Error('network down'),
      { ok: true, status: 200, data: graphData([]), errors: [] },
    ];
    for (const graph of cases) {
      const result = await fetchRelatedBugsFromGraph('KAN-1', opts(fakeGraphClient({ graph })));
      expect(result).toMatchObject({ available: false, bugs: [] });
      expect(result.warnings).toHaveLength(1);
    }
  });

  test('signals unavailable when the story cannot be read', async () => {
    const client = {
      getIssue: async () => ({ ok: false, status: 403, data: null }),
      queryTeamworkGraph: async () => {
        throw new Error('should not run');
      },
    };
    expect((await fetchRelatedBugsFromGraph('KAN-1', opts(client))).available).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Task 2.4: fallback bug search
// ---------------------------------------------------------------------------
describe('fetchRelatedBugsFallback', () => {
  const bugIssue = (key, extra = {}) => ({
    key,
    fields: { summary: `Bug ${key}`, status: { name: 'Open' }, components: [], labels: [], issuetype: { name: 'Bug' }, ...extra },
  });

  const makeStory = (over = {}) => ({ key: 'KAN-1', components: [], labels: [], links: [], ...over });

  function client({ issues = {}, search } = {}) {
    const calls = { jql: [] };
    return {
      calls,
      getIssue: async (key) => (issues[key] ? { ok: true, status: 200, data: issues[key] } : { ok: false, status: 404, data: null }),
      searchJql: async (jql) => {
        calls.jql.push(jql);
        return search ? search(jql) : { ok: true, status: 200, data: { issues: [] } };
      },
    };
  }

  test('quoteJqlValue escapes quotes, backslashes and newlines', () => {
    expect(quoteJqlValue('a"b\\c\nd')).toBe('"a\\"b\\\\c d"');
  });

  test('buildFallbackJql prefers components, then labels without the seed label, else null', () => {
    expect(buildFallbackJql('KAN-1', ['Pay"ments'], ['x'])).toBe(
      'issuetype = Bug AND component in ("Pay\\"ments") AND key != "KAN-1" ORDER BY created DESC'
    );
    expect(buildFallbackJql('KAN-1', [], ['symmetry-seed', 'wallet'])).toContain('labels in ("wallet")');
    expect(buildFallbackJql('KAN-1', [], ['symmetry-seed'])).toBeNull();
  });

  test('uses linked Bugs first, ignores non-Bug links, dedupes JQL results, and omits inaccessible links', async () => {
    const c = client({
      issues: { 'KAN-9': bugIssue('KAN-9') },
      search: () => ({ ok: true, status: 200, data: { issues: [bugIssue('KAN-9'), bugIssue('KAN-1'), bugIssue('KAN-10')] } }),
    });
    const story = makeStory({
      components: ['Payments'],
      links: [
        { key: 'KAN-9', issueType: 'Bug' },
        { key: 'KAN-5', issueType: 'Story' },
        { key: 'KAN-6', issueType: 'Bug' }, // 404 -> omitted
      ],
    });

    const result = await fetchRelatedBugsFallback('KAN-1', { client: c, story });

    expect(result.available).toBe(true);
    expect(result.bugs.map((b) => b.key)).toEqual(['KAN-9', 'KAN-10']);
    expect(result.bugs.every((b) => b.source_ref === b.key)).toBe(true);
  });

  test('caps at 10 bugs', async () => {
    const many = Array.from({ length: 15 }, (_, i) => bugIssue(`KAN-${100 + i}`));
    const c = client({ search: () => ({ ok: true, status: 200, data: { issues: many } }) });
    const result = await fetchRelatedBugsFallback('KAN-1', { client: c, story: makeStory({ components: ['A'] }) });
    expect(result.bugs).toHaveLength(MAX_RELATED_BUGS);
  });

  test('matches on labels when the story has no components', async () => {
    const c = client();
    await fetchRelatedBugsFallback('KAN-1', { client: c, story: makeStory({ labels: ['symmetry-seed', 'wallet'] }) });
    expect(c.calls.jql[0]).toContain('labels in ("wallet")');
  });

  test('never throws: failures become warnings', async () => {
    const c = client({ search: () => { throw new Error('boom'); } });
    const result = await fetchRelatedBugsFallback('KAN-1', { client: c, story: makeStory({ components: ['A'] }) });
    expect(result.available).toBe(false);
    expect(result.warnings[0]).toMatch(/boom/);

    const noMatch = await fetchRelatedBugsFallback('KAN-1', { client: client(), story: makeStory() });
    expect(noMatch.warnings[0]).toMatch(/skipped/);
  });
});

describe('buildContext', () => {
  const storyIssue = {
    ok: true,
    status: 200,
    data: { key: 'KAN-1', id: '10001', fields: { summary: 'S', description: null, components: [{ name: 'Pay' }], labels: [], issuelinks: [] } },
  };
  const bugIssue = (key) => ({ ok: true, status: 200, data: { key, fields: { summary: key, status: { name: 'Open' }, components: [], labels: [], issuetype: { name: 'Bug' } } } });

  // Fake client: no Teamwork Graph, JQL returns the supplied bug keys.
  function ctxClient({ story = storyIssue, jqlKeys = [], remoteThrows = false, jqlThrows = false } = {}) {
    return {
      getIssue: async () => story,
      getRemoteLinks: async () => {
        if (remoteThrows) throw new Error('remote boom');
        return { ok: true, status: 200, data: [] };
      },
      getConfluencePage: async () => ({ ok: false, status: 404 }),
      queryTeamworkGraph: async () => ({ ok: false, status: 500 }),
      searchJql: async () => {
        if (jqlThrows) throw new Error('jql boom');
        return { ok: true, status: 200, data: { issues: jqlKeys.map((k) => bugIssue(k).data) } };
      },
    };
  }

  test('falls back to JQL, caps bugs at 10, tags source_ref, merges warnings', async () => {
    const keys = Array.from({ length: 15 }, (_, i) => `KAN-${100 + i}`);
    const ctx = await buildContext('KAN-1', { client: ctxClient({ jqlKeys: keys }) });

    expect(ctx.source).toBe('FALLBACK');
    expect(ctx.story.source_ref).toBe('KAN-1');
    expect(ctx.pastBugs).toHaveLength(10);
    expect(ctx.pastBugs.every((b) => b.source_ref === b.key)).toBe(true);
    expect(ctx.warnings.some((w) => /Teamwork Graph unavailable/.test(w))).toBe(true);
  });

  test('sub-fetch failures become warnings and do not fail the round', async () => {
    const ctx = await buildContext('KAN-1', { client: ctxClient({ remoteThrows: true, jqlThrows: true }) });

    expect(ctx.pages).toEqual([]);
    expect(ctx.pastBugs).toEqual([]);
    expect(ctx.warnings.join(' ')).toMatch(/remote boom/);
    expect(ctx.warnings.join(' ')).toMatch(/jql boom/);
  });

  test('throws when the story is unreadable', async () => {
    const client = ctxClient({ story: { ok: false, status: 404 } });
    await expect(buildContext('KAN-1', { client })).rejects.toThrow(/Could not read story/);
  });
});

describe('getContext (JUDGE hook, R-RE-2.7)', () => {
  // A client whose every method records a call and fails the test if used.
  const spyClient = () => {
    const calls = [];
    const spy = (name) => async () => {
      calls.push(name);
      throw new Error(`unexpected client call: ${name}`);
    };
    return {
      calls,
      getIssue: spy('getIssue'),
      getRemoteLinks: spy('getRemoteLinks'),
      getConfluencePage: spy('getConfluencePage'),
      searchJql: spy('searchJql'),
      queryTeamworkGraph: spy('queryTeamworkGraph'),
    };
  };

  test('JUDGE returns sample context in buildContext shape with zero client calls', async () => {
    const client = spyClient();
    const ctx = await getContext('KAN-1', { mode: 'JUDGE', client });
    expect(client.calls).toEqual([]);
    expect(Object.keys(ctx).sort()).toEqual(['pastBugs', 'pages', 'source', 'source_ref', 'story', 'warnings'].sort());
    expect(ctx.story.source_ref).toBeTruthy();
    expect(ctx.pastBugs.length).toBeGreaterThan(0);
    expect(ctx.pastBugs.length).toBeLessThanOrEqual(MAX_RELATED_BUGS);
    ctx.pastBugs.forEach((bug) => expect(bug.source_ref).toBeTruthy());
  });

  test('LIVE (default) delegates to buildContext and uses the client', async () => {
    const client = spyClient();
    await expect(getContext('KAN-1', { client })).rejects.toThrow();
    expect(client.calls).toContain('getIssue');
  });
});
