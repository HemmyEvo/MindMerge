/** Tests for lib/router.js (R-GP-4.2, R-GP-4.4). */
import { ROUTES, parsePath, buildPath, titleFor, resolveLegacyRoute } from './router';

describe('parsePath: every route', () => {
  test.each([
    ['/', 'home'],
    ['/start', 'start'],
    ['/test-check', 'testCheck'],
    ['/bug-check', 'bugCheck'],
    ['/judge', 'judge'],
    ['/settings', 'settings'],
    ['/rounds', 'rounds'],
    ['/rounds/', 'rounds'],
  ])('%s -> %s', (path, name) => {
    expect(parsePath(path)).toEqual({ name, params: {} });
  });

  test.each(['/connections', '/help'])('new route %s', (path) => {
    expect(parsePath(path)).toEqual({ name: path.slice(1), params: {} });
  });

  test.each(['rovo', 'mcp'])('/settings?section=%s maps to connections with the section', (section) => {
    expect(parsePath(`/settings?section=${section}`)).toEqual({ name: 'connections', params: { section } });
    expect(parsePath(`/settings/?section=${section}`)).toEqual({ name: 'connections', params: { section } });
    expect(parsePath(`/connections?section=${section}`)).toEqual({ name: 'connections', params: { section } });
  });

  test('/settings?section=help maps to help', () => {
    expect(parsePath('/settings?section=help')).toEqual({ name: 'help', params: {} });
  });

  test('/settings?section=about maps to settings with no section', () => {
    expect(parsePath('/settings?section=about')).toEqual({ name: 'settings', params: {} });
  });

  test.each(['/settings?section=bad', '/settings?section=', '/settings?section=MCP', '/settings?x=1'])(
    '%s stays settings with no section',
    (path) => {
      expect(parsePath(path)).toEqual({ name: 'settings', params: {} });
    }
  );

  test.each(['/connections?section=bad', '/connections?section=help', '/connections?section=', '/connections?x=1'])(
    '%s drops the section on connections',
    (path) => {
      expect(parsePath(path)).toEqual({ name: 'connections', params: {} });
    }
  );

  test('round with a valid key', () => {
    expect(parsePath('/round/SYM-12')).toEqual({ name: 'round', params: { issueKey: 'SYM-12' } });
  });

  test('empty string is Home', () => {
    expect(parsePath('')).toEqual({ name: 'home', params: {} });
  });
});

describe('parsePath: bad input', () => {
  test.each([
    '/round/sym-1',
    '/round/SYM-0',
    '/round/SYM-',
    '/round/',
    '/round',
    '/round/SYM-1/extra',
    '/round/<b>',
    '/nope',
    '/START',
    'start',
  ])('%p is unknown', (path) => {
    expect(parsePath(path)).toEqual({ name: 'unknown', params: {} });
  });

  test.each([null, undefined, 42, {}, []])('non-string %p is unknown and does not throw', (v) => {
    expect(parsePath(v)).toEqual({ name: 'unknown', params: {} });
  });
});

describe('parsePath: slashes, query, hash', () => {
  test('strips trailing slashes', () => {
    expect(parsePath('/settings/')).toEqual({ name: 'settings', params: {} });
    expect(parsePath('/round/SYM-1/')).toEqual({ name: 'round', params: { issueKey: 'SYM-1' } });
  });

  test('keeps a valid issue on /start', () => {
    expect(parsePath('/start?issue=SYM-5')).toEqual({ name: 'start', params: { issue: 'SYM-5' } });
    expect(parsePath('/start/?issue=SYM-5&x=1')).toEqual({ name: 'start', params: { issue: 'SYM-5' } });
  });

  test('drops a lowercase or invalid issue on /start', () => {
    expect(parsePath('/start?issue=sym-5')).toEqual({ name: 'start', params: {} });
    expect(parsePath('/start?issue=')).toEqual({ name: 'start', params: {} });
  });

  test('ignores the query on other routes', () => {
    expect(parsePath('/judge?issue=SYM-1')).toEqual({ name: 'judge', params: {} });
    expect(parsePath('/round/SYM-1?x=1')).toEqual({ name: 'round', params: { issueKey: 'SYM-1' } });
  });

  test('ignores the hash', () => {
    expect(parsePath('/settings#top')).toEqual({ name: 'settings', params: {} });
  });
});

describe('buildPath', () => {
  test('builds each route', () => {
    expect(buildPath('home')).toBe('/');
    expect(buildPath('start')).toBe('/start');
    expect(buildPath('start', { issue: 'SYM-1' })).toBe('/start?issue=SYM-1');
    expect(buildPath('round', { issueKey: 'SYM-1' })).toBe('/round/SYM-1');
    expect(buildPath('testCheck')).toBe('/test-check');
    expect(buildPath('bugCheck')).toBe('/bug-check');
    expect(buildPath('judge')).toBe('/judge');
    expect(buildPath('settings')).toBe('/settings');
    expect(buildPath('rounds')).toBe('/rounds');
    expect(buildPath('connections')).toBe('/connections');
    expect(buildPath('connections', { section: 'mcp' })).toBe('/connections?section=mcp');
    expect(buildPath('connections', { section: 'help' })).toBe('/connections');
    expect(buildPath('help')).toBe('/help');
    expect(buildPath('settings', { section: 'about' })).toBe('/settings');
    expect(buildPath('settings', { section: 'bad' })).toBe('/settings');
    // Legacy callers keep working through the mapping.
    expect(buildPath('settings', { section: 'mcp' })).toBe('/connections?section=mcp');
    expect(buildPath('settings', { section: 'help' })).toBe('/help');
  });

  test('bad input falls back safely', () => {
    expect(buildPath('round', { issueKey: 'bad' })).toBe('/');
    expect(buildPath('round')).toBe('/');
    expect(buildPath('start', { issue: 'bad' })).toBe('/start');
    expect(buildPath('nope')).toBe('/');
    expect(buildPath('unknown')).toBe('/');
  });

  test.each([
    '/',
    '/start',
    '/start?issue=SYM-9',
    '/round/KAN-123',
    '/test-check',
    '/bug-check',
    '/judge',
    '/settings',
    '/rounds',
    '/connections',
    '/connections?section=rovo',
    '/connections?section=mcp',
    '/help',
  ])('round trip %s', (path) => {
    const route = parsePath(path);
    expect(buildPath(route.name, route.params)).toBe(path);
  });

  test('parse(build) round trip', () => {
    const route = { name: 'round', params: { issueKey: 'AB_C1-42' } };
    expect(parsePath(buildPath(route.name, route.params))).toEqual(route);
  });
});

describe('titleFor', () => {
  test('titles for routes', () => {
    expect(titleFor(parsePath('/'))).toBe('Home');
    expect(titleFor(parsePath('/start'))).toBe('Start an alignment');
    expect(titleFor(parsePath('/round/SYM-3'))).toBe('Round SYM-3');
    expect(titleFor(parsePath('/test-check'))).toBe('Test Check');
    expect(titleFor(parsePath('/bug-check'))).toBe('Bug Check');
    expect(titleFor(parsePath('/judge'))).toBe('MindMerge Challenge');
    expect(titleFor(parsePath('/settings'))).toBe('Settings');
    expect(titleFor(parsePath('/rounds'))).toBe('Rounds');
    expect(titleFor(parsePath('/connections'))).toBe('Connections');
    expect(titleFor(parsePath('/help'))).toBe('Help');
    expect(titleFor(parsePath('/settings?section=mcp'))).toBe('Connections');
    expect(titleFor(parsePath('/zzz'))).toBe('Page not found');
  });

  test('never throws on odd input', () => {
    expect(titleFor(null)).toBe('Page not found');
    expect(titleFor({ name: 'round' })).toBe('Page not found');
    expect(titleFor({ name: 'x' })).toBe('Page not found');
  });
});

describe('Connections ?section= handling (Requirement 9.4)', () => {
  test.each(['rovo', 'mcp'])('keeps section=%s and rebuilds the same path', (section) => {
    const route = parsePath(`/connections?section=${section}`);
    expect(route).toEqual({ name: 'connections', params: { section } });
    expect(buildPath(route.name, route.params)).toBe(`/connections?section=${section}`);
  });

  test.each(['bad', 'MCP', 'help', ''])('drops invalid section %p', (section) => {
    expect(parsePath(`/connections?section=${section}`)).toEqual({ name: 'connections', params: {} });
    expect(buildPath('connections', { section })).toBe('/connections');
  });

  test('the title ignores the section', () => {
    expect(titleFor(parsePath('/connections?section=mcp'))).toBe('Connections');
  });
});

describe('ROUTES', () => {
  test('is frozen and lists every name', () => {
    expect(Object.isFrozen(ROUTES)).toBe(true);
    expect(Object.keys(ROUTES).sort()).toEqual(
      ['bugCheck', 'connections', 'help', 'home', 'judge', 'round', 'rounds', 'settings', 'start', 'testCheck', 'unknown']
    );
  });
});

describe('resolveLegacyRoute', () => {
  test.each([
    [{ name: 'settings', params: { section: 'rovo' } }, { name: 'connections', params: { section: 'rovo' } }],
    [{ name: 'settings', params: { section: 'mcp' } }, { name: 'connections', params: { section: 'mcp' } }],
    [{ name: 'settings', params: { section: 'help' } }, { name: 'help', params: {} }],
    [{ name: 'settings', params: { section: 'about' } }, { name: 'settings', params: {} }],
    [{ name: 'settings', params: { section: 'zzz' } }, { name: 'settings', params: {} }],
    [{ name: 'settings', params: {} }, { name: 'settings', params: {} }],
    [{ name: 'connections', params: { section: 'mcp' } }, { name: 'connections', params: { section: 'mcp' } }],
    [{ name: 'connections', params: { section: 'help' } }, { name: 'connections', params: {} }],
    [{ name: 'home', params: {} }, { name: 'home', params: {} }],
  ])('%j -> %j', (input, expected) => {
    expect(resolveLegacyRoute(input)).toEqual(expected);
  });

  test('never throws on odd input', () => {
    expect(resolveLegacyRoute(null)).toEqual({ name: 'unknown', params: {} });
    expect(resolveLegacyRoute(undefined)).toEqual({ name: 'unknown', params: {} });
  });
});
