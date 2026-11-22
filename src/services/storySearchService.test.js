/**
 * Tests for storySearchService (global-page-ui R-GP-22, global-page-improvements D2).
 * A fake Jira client and a fake repository are used, so no network or storage is touched.
 */
import {
  buildStoryJql,
  validateStorySearchInput,
  toStory,
  createStorySearchService,
  STORY_FIELDS,
  roundStateOf,
} from './storySearchService';
import { AppError, ErrorCodes } from '../lib/errors';

const BASE = 'issuetype in standardIssueTypes()';

/** Builds a Jira issue; `level` is the issue type hierarchy level. */
function issue(key, { name = 'Story', level = 0, summary = `Summary ${key}`, extra = {} } = {}) {
  return {
    key,
    fields: {
      summary,
      status: { name: 'To Do' },
      issuetype: { name, hierarchyLevel: level },
      project: { key: key.split('-')[0] },
      updated: '2024-01-02T03:04:05.000+0000',
      ...extra,
    },
  };
}

/**
 * `rounds` maps issue key -> round record (or an Error to throw on read).
 * The fake round id is derived from the key.
 */
function setup({ issues = [], nextPageToken, clientResult, rounds = {} } = {}) {
  const client = {
    searchJql: jest.fn(async () => clientResult || { ok: true, status: 200, data: { issues, nextPageToken } }),
  };
  const repo = {
    getActiveRoundId: jest.fn(async (mode, key) => {
      const r = rounds[key];
      if (r instanceof Error) throw r;
      return r ? `round-${key}` : null;
    }),
    getRound: jest.fn(async (id) => rounds[id.replace('round-', '')] || null),
    listAllActiveRounds: jest.fn(),
  };
  return { client, repo, service: createStorySearchService({ client, repo }) };
}

/** Counts double quotes that are not escaped with a backslash. */
function unescapedQuotes(jql) {
  let count = 0;
  for (let i = 0; i < jql.length; i += 1) {
    if (jql[i] === '\\') i += 1; // skip the escaped character
    else if (jql[i] === '"') count += 1;
  }
  return count;
}

describe('buildStoryJql', () => {
  it('builds the base query for empty input', () => {
    expect(buildStoryJql({})).toBe(`${BASE} ORDER BY updated DESC`);
    expect(buildStoryJql()).toBe(`${BASE} ORDER BY updated DESC`);
  });

  it('adds the project clause for a valid key', () => {
    expect(buildStoryJql({ projectKey: 'ABC' })).toBe(`${BASE} AND project = "ABC" ORDER BY updated DESC`);
  });

  it('ignores an invalid project key in the builder', () => {
    expect(buildStoryJql({ projectKey: 'abc"; DROP' })).not.toContain('project');
  });

  it('uses the exact Bug clause for BUG and the story clause for STORY', () => {
    expect(buildStoryJql({ issueType: 'BUG' })).toBe('issuetype = "Bug" ORDER BY updated DESC');
    expect(buildStoryJql({ issueType: 'STORY' })).toBe(`${BASE} ORDER BY updated DESC`);
  });

  it('escapes quotes and backslashes and strips JQL special characters', () => {
    const jql = buildStoryJql({ text: 'a"b\\c*(d)~e😀' });
    expect(unescapedQuotes(jql) % 2).toBe(0);
    expect(jql).toContain('summary ~ "a\\"b\\\\c d e😀*"');
    // Only the quoted search term is inspected: the clause is wrapped in
    // "( ... )" by the builder, so the surrounding parenthesis is expected.
    const term = jql.slice(jql.indexOf('summary ~ "') + 'summary ~ '.length, jql.lastIndexOf('"') + 1);
    for (const ch of ['(', ')', '~']) {
      expect(term.split(ch).length - 1).toBe(0);
    }
    expect(term).not.toMatch(/[*](?!")/);
  });

  it('omits the text clause when the text is only special characters', () => {
    const jql = buildStoryJql({ text: '*()~!?' });
    expect(jql).toBe(`${BASE} ORDER BY updated DESC`);
  });

  it('adds a key alternative for issue-key-shaped text', () => {
    const jql = buildStoryJql({ text: 'ABC-12' });
    expect(jql).toContain('key = "ABC-12"');
    expect(jql).toContain(' OR ');
    expect(unescapedQuotes(jql) % 2).toBe(0);
  });

  it('does not add a key alternative for ordinary text', () => {
    expect(buildStoryJql({ text: 'login page' })).not.toContain('key =');
  });
});

describe('validateStorySearchInput', () => {
  it('returns empty strings and the STORY default for missing input', () => {
    expect(validateStorySearchInput()).toEqual({ text: '', projectKey: '', cursor: '', issueType: 'STORY' });
  });

  it('accepts STORY and BUG only', () => {
    expect(validateStorySearchInput({ issueType: 'BUG' }).issueType).toBe('BUG');
    expect(validateStorySearchInput({ issueType: 'STORY' }).issueType).toBe('STORY');
    for (const t of ['EPIC', 'bug', '', 5, {}]) {
      expect(() => validateStorySearchInput({ issueType: t })).toThrow(AppError);
    }
  });

  it('rejects 101 characters of text', () => {
    expect(() => validateStorySearchInput({ text: 'a'.repeat(101) })).toThrow(AppError);
    expect(() => validateStorySearchInput({ text: 'a'.repeat(100) })).not.toThrow();
  });

  it('rejects bad project keys', () => {
    for (const key of ['abc"; DROP', 'abc', 'A', 42]) {
      expect(() => validateStorySearchInput({ projectKey: key })).toThrow(AppError);
    }
  });

  it('rejects a cursor that is too long or not a string', () => {
    expect(() => validateStorySearchInput({ cursor: 'x'.repeat(2001) })).toThrow(AppError);
    expect(() => validateStorySearchInput({ cursor: 5 })).toThrow(AppError);
  });
});

describe('roundStateOf', () => {
  it('maps a round to a chip state', () => {
    expect(roundStateOf(null)).toBeNull();
    expect(roundStateOf(undefined)).toBeNull();
    expect(roundStateOf({ mode: 'JUDGE', status: 'DONE' })).toBeNull();
    expect(roundStateOf({ mode: 'LIVE', status: 'DONE' })).toBe('DONE');
    for (const status of ['OPEN', 'ANSWERING', 'REVEALED']) {
      expect(roundStateOf({ mode: 'LIVE', status })).toBe('ACTIVE');
    }
  });
});

describe('searchStories', () => {
  it('rejects over-long text with INVALID_INPUT and does not call Jira', async () => {
    const { service, client } = setup();
    await expect(service.searchStories({ text: 'a'.repeat(101) })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_INPUT,
    });
    expect(client.searchJql).not.toHaveBeenCalled();
  });

  it('rejects a hostile project key and does not call Jira', async () => {
    const { service, client } = setup();
    await expect(service.searchStories({ projectKey: 'abc"; DROP' })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_INPUT,
    });
    await expect(service.searchStories({ projectKey: 'abc' })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_INPUT,
    });
    expect(client.searchJql).not.toHaveBeenCalled();
  });

  it('rejects an unknown issueType and does not call Jira', async () => {
    const { service, client } = setup();
    await expect(service.searchStories({ issueType: 'EPIC' })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_INPUT,
    });
    expect(client.searchJql).not.toHaveBeenCalled();
  });

  it('sends the fields, a page size of 20, and the cursor to the client', async () => {
    const { service, client } = setup();
    await service.searchStories({ text: 'login', projectKey: 'ABC', cursor: 'tok-1' });
    const [jql, fields, max, cursor] = client.searchJql.mock.calls[0];
    expect(jql).toContain('project = "ABC"');
    expect(fields).toEqual(['summary', 'status', 'issuetype', 'project', 'updated']);
    expect(fields).toEqual(STORY_FIELDS);
    expect(max).toBe(20);
    expect(cursor).toBe('tok-1');
  });

  it('passes no cursor when none is given', async () => {
    const { service, client } = setup();
    await service.searchStories({});
    expect(client.searchJql.mock.calls[0][3]).toBeUndefined();
  });

  it('drops epics, Bug and bug issues', async () => {
    const { service } = setup({
      issues: [
        issue('ABC-1'),
        issue('ABC-2', { name: 'Epic', level: 1 }),
        issue('ABC-3', { name: 'Bug' }),
        issue('ABC-4', { name: 'bug' }),
        issue('ABC-5', { name: 'Task' }),
      ],
    });
    const { stories } = await service.searchStories({});
    expect(stories.map((s) => s.issueKey)).toEqual(['ABC-1', 'ABC-5']);
  });

  it('BUG search uses the Bug clause and keeps only types named exactly Bug', async () => {
    const { service, client } = setup({
      issues: [issue('ABC-1', { name: 'Bug' }), issue('ABC-2', { name: 'bug' }), issue('ABC-3', { name: 'Story' })],
    });
    const { stories } = await service.searchStories({ issueType: 'BUG' });
    expect(client.searchJql.mock.calls[0][0]).toContain('issuetype = "Bug"');
    expect(stories.map((s) => s.issueKey)).toEqual(['ABC-1']);
  });

  it('BUG search treats HTTP 400 as an empty list, but a STORY search still fails', async () => {
    const bad = { ok: false, status: 400, data: {} };
    const bug = setup({ clientResult: bad });
    expect(await bug.service.searchStories({ issueType: 'BUG' })).toEqual({ stories: [], nextPageToken: null });
    const story = setup({ clientResult: bad });
    await expect(story.service.searchStories({})).rejects.toMatchObject({ code: ErrorCodes.INTERNAL });
  });

  it('returns exactly the whitelisted keys and no hostile extras', async () => {
    const hostile = issue('ABC-1', {
      extra: {
        description: 'SECRET DESCRIPTION',
        assignee: { accountId: 'someone' },
        comment: { comments: ['secret'] },
      },
    });
    hostile.self = 'https://example/rest/api/3/issue/1';
    hostile.renderedFields = { description: 'secret' };
    const { service } = setup({ issues: [hostile] });
    const { stories } = await service.searchStories({});
    expect(Object.keys(stories[0]).sort()).toEqual(
      ['hasActiveRound', 'issueKey', 'issueType', 'projectKey', 'roundState', 'status', 'summary', 'updatedAt'].sort(),
    );
    const text = JSON.stringify(stories);
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('someone');
    expect(stories[0]).toMatchObject({
      issueKey: 'ABC-1',
      projectKey: 'ABC',
      status: 'To Do',
      issueType: 'Story',
      updatedAt: '2024-01-02T03:04:05.000+0000',
    });
  });

  it('cuts the summary to 255 characters', async () => {
    const { service } = setup({ issues: [issue('ABC-1', { summary: 'x'.repeat(400) })] });
    const { stories } = await service.searchStories({});
    expect(stories[0].summary).toHaveLength(255);
  });

  it('reads each story round by exact key and sets roundState and hasActiveRound', async () => {
    const { service, repo } = setup({
      issues: [issue('ABC-1'), issue('ABC-2'), issue('ABC-3'), issue('ABC-4')],
      rounds: {
        'ABC-2': { mode: 'LIVE', status: 'OPEN', players: ['x'] },
        'ABC-3': { mode: 'LIVE', status: 'DONE' },
        'ABC-4': { mode: 'JUDGE', status: 'OPEN' },
      },
    });
    const { stories } = await service.searchStories({});
    expect(stories.map((s) => [s.issueKey, s.roundState, s.hasActiveRound])).toEqual([
      ['ABC-1', null, false],
      ['ABC-2', 'ACTIVE', true],
      ['ABC-3', 'DONE', false],
      ['ABC-4', null, false],
    ]);
    expect(repo.getActiveRoundId).toHaveBeenCalledTimes(4);
    expect(repo.getActiveRoundId).toHaveBeenCalledWith('LIVE', 'ABC-2');
    expect(JSON.stringify(stories)).not.toContain('players');
    // The capped listing query is no longer used.
    expect(repo.listAllActiveRounds).not.toHaveBeenCalled();
  });

  it('gives roundState null for a story whose round read fails', async () => {
    const { service } = setup({
      issues: [issue('ABC-1'), issue('ABC-2')],
      rounds: { 'ABC-1': new Error('storage down'), 'ABC-2': { mode: 'LIVE', status: 'OPEN' } },
    });
    const { stories } = await service.searchStories({});
    expect(stories.map((s) => [s.issueKey, s.roundState, s.hasActiveRound])).toEqual([
      ['ABC-1', null, false],
      ['ABC-2', 'ACTIVE', true],
    ]);
  });

  it('maps 401 and 403 to FORBIDDEN and returns no stories', async () => {
    for (const status of [401, 403]) {
      const { service } = setup({ clientResult: { ok: false, status, data: { issues: [issue('ABC-1')] } } });
      await expect(service.searchStories({})).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    }
  });

  it('maps other failures to INTERNAL without leaking upstream text', async () => {
    for (const status of [400, 429, 500]) {
      const { service } = setup({ clientResult: { ok: false, status, data: { errorMessages: ['UPSTREAM-LEAK'] } } });
      const err = await service.searchStories({}).catch((e) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err.code).toBe(ErrorCodes.INTERNAL);
      expect(err.message).not.toContain('UPSTREAM-LEAK');
    }
  });

  it('maps a thrown client error to INTERNAL', async () => {
    const client = { searchJql: jest.fn(async () => { throw new Error('network'); }) };
    const repo = { getActiveRoundId: jest.fn(), getRound: jest.fn() };
    const service = createStorySearchService({ client, repo });
    await expect(service.searchStories({})).rejects.toMatchObject({ code: ErrorCodes.INTERNAL });
  });

  it('passes nextPageToken through, and returns null when absent', async () => {
    const withToken = setup({ issues: [issue('ABC-1')], nextPageToken: 'next-1' });
    expect((await withToken.service.searchStories({})).nextPageToken).toBe('next-1');
    const without = setup({ issues: [issue('ABC-1')] });
    expect((await without.service.searchStories({})).nextPageToken).toBeNull();
  });
});

describe('toStory', () => {
  it('returns null for an issue without a key', () => {
    expect(toStory({ fields: {} })).toBeNull();
    expect(toStory(null)).toBeNull();
  });
});
