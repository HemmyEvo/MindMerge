/** Tests for lib/router.js (R-GP-4.2, R-GP-4.4). */
import { ROUTES, parsePath, buildPath, titleFor } from './router';

describe('parsePath: every route', () => {
  test.each([
    ['/', 'home'],
    ['/start', 'start'],
    ['/test-check', 'testCheck'],
    ['/bug-check', 'bugCheck'],
    ['/judge', 'judge'],
    ['/settings', 'settings'],
  ])('%s -> %s', (path, name) => {
    expect(parsePath(path)).toEqual({ name, params: {} });
  });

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
    expect(titleFor(parsePath('/start'))).toBe('Start a round');
    expect(titleFor(parsePath('/round/SYM-3'))).toBe('Round SYM-3');
    expect(titleFor(parsePath('/test-check'))).toBe('Test Check');
    expect(titleFor(parsePath('/bug-check'))).toBe('Bug Check');
    expect(titleFor(parsePath('/judge'))).toBe('Judge Mode');
    expect(titleFor(parsePath('/settings'))).toBe('Settings');
    expect(titleFor(parsePath('/zzz'))).toBe('Page not found');
  });

  test('never throws on odd input', () => {
    expect(titleFor(null)).toBe('Page not found');
    expect(titleFor({ name: 'round' })).toBe('Page not found');
    expect(titleFor({ name: 'x' })).toBe('Page not found');
  });
});

describe('ROUTES', () => {
  test('is frozen and lists every name', () => {
    expect(Object.isFrozen(ROUTES)).toBe(true);
    expect(Object.keys(ROUTES).sort()).toEqual(
      ['bugCheck', 'home', 'judge', 'round', 'settings', 'start', 'testCheck', 'unknown']
    );
  });
});
