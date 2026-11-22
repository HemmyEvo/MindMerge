/** Tests for lib/routeEffects.js (Requirements 9.1 to 9.6). */
import { routeKey, routeChangeEffect, titleFor } from './routeEffects';
import { parsePath } from './router';

const r = (path) => parsePath(path);

describe('routeKey', () => {
  test('equal for the same screen and query', () => {
    expect(routeKey(r('/rounds'))).toBe(routeKey(r('/rounds/')));
    expect(routeKey(r('/round/SYM-1'))).toBe(routeKey(r('/round/SYM-1?x=1')));
  });

  test('different for different screens, keys and sections', () => {
    expect(routeKey(r('/round/SYM-1'))).not.toBe(routeKey(r('/round/SYM-2')));
    expect(routeKey(r('/connections'))).not.toBe(routeKey(r('/connections?section=mcp')));
    expect(routeKey(r('/connections?section=mcp'))).not.toBe(routeKey(r('/connections?section=rovo')));
  });

  test('never throws on odd input', () => {
    expect(routeKey(null)).toBe('/');
    expect(routeKey(undefined)).toBe('/');
    expect(routeKey({})).toBe('/');
  });
});

describe('routeChangeEffect', () => {
  test('null when the route did not change', () => {
    expect(routeChangeEffect(r('/rounds'), r('/rounds'))).toBeNull();
    expect(routeChangeEffect(r('/connections?section=mcp'), r('/connections?section=mcp'))).toBeNull();
  });

  test('scrolls to the top and focuses the heading on a normal change', () => {
    expect(routeChangeEffect(r('/'), r('/rounds'))).toEqual({
      scroll: 'TOP',
      focusHeading: true,
      title: 'Rounds',
    });
    expect(routeChangeEffect(r('/'), r('/round/SYM-4'))).toEqual({
      scroll: 'TOP',
      focusHeading: true,
      title: 'Round SYM-4',
    });
  });

  test('Connections with a valid section scrolls to the section and keeps the focus', () => {
    expect(routeChangeEffect(r('/'), r('/connections?section=mcp'))).toEqual({
      scroll: 'SECTION',
      focusHeading: false,
      title: 'Connections',
    });
    expect(routeChangeEffect(r('/connections'), r('/connections?section=rovo')).scroll).toBe('SECTION');
  });

  test('Connections without a section, or with a bad one, scrolls to the top', () => {
    expect(routeChangeEffect(r('/'), r('/connections')).scroll).toBe('TOP');
    expect(routeChangeEffect(r('/'), r('/connections?section=bad')).scroll).toBe('TOP');
  });

  test('an old Settings deep link behaves like Connections', () => {
    expect(routeChangeEffect(r('/'), r('/settings?section=mcp')).scroll).toBe('SECTION');
  });

  test('unknown route still gives a non-empty title', () => {
    const effect = routeChangeEffect(r('/rounds'), r('/nope'));
    expect(effect).toEqual({ scroll: 'TOP', focusHeading: true, title: 'Page not found' });
  });

  test('unknown shares the Home key (buildPath gives "/"), so Home -> unknown is no change', () => {
    expect(routeChangeEffect(r('/'), r('/nope'))).toBeNull();
  });

  test('title matches titleFor(next)', () => {
    const next = r('/help');
    expect(routeChangeEffect(r('/'), next).title).toBe(titleFor(next));
  });
});
