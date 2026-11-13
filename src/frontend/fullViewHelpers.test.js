import fs from 'fs';
import path from 'path';

jest.mock('@forge/bridge', () => ({ router: { open: jest.fn() } }));

import { router } from '@forge/bridge';
import { FULL_VIEW_MODULE_KEY } from './constants';
import {
  buildFullViewLocation,
  openFullView,
  readKeysFromContext,
  shouldShowFullViewLink,
} from './fullViewHelpers';

describe('shouldShowFullViewLink', () => {
  it.each(['REVEALED', 'RESOLVING', 'DONE'])('shows for %s', (status) => {
    expect(shouldShowFullViewLink(status, 'SYM', 'SYM-1')).toBe(true);
  });

  it.each(['DRAFT', 'OPEN', 'GENERATING', undefined])('hides for %s', (status) => {
    expect(shouldShowFullViewLink(status, 'SYM', 'SYM-1')).toBe(false);
  });

  it('hides when a key is missing', () => {
    expect(shouldShowFullViewLink('DONE', null, 'SYM-1')).toBe(false);
    expect(shouldShowFullViewLink('DONE', 'SYM', null)).toBe(false);
  });
});

describe('readKeysFromContext', () => {
  it('reads project.key and issue.key', () => {
    const context = { extension: { project: { key: 'SYM' }, issue: { key: 'SYM-1' } } };
    expect(readKeysFromContext(context)).toEqual({ projectKey: 'SYM', issueKey: 'SYM-1' });
  });

  it('returns nulls for missing context', () => {
    expect(readKeysFromContext(undefined)).toEqual({ projectKey: null, issueKey: null });
    expect(readKeysFromContext({ extension: {} })).toEqual({ projectKey: null, issueKey: null });
  });
});

describe('buildFullViewLocation', () => {
  it('builds a module location with the issue in the path', () => {
    expect(buildFullViewLocation('SYM', 'SYM-12')).toEqual({
      target: 'module',
      moduleKey: 'symmetry-reveal-page',
      projectKey: 'SYM',
      path: '/?issue=SYM-12',
    });
  });

  it('keeps the module key in sync with manifest.yml', () => {
    const manifest = fs.readFileSync(path.join(__dirname, '..', '..', 'manifest.yml'), 'utf8');
    expect(manifest).toMatch(new RegExp(`jira:projectPage:\\s*\\n\\s*- key: ${FULL_VIEW_MODULE_KEY}\\b`));
  });
});

describe('openFullView', () => {
  beforeEach(() => router.open.mockReset());

  it('calls router.open with the location', async () => {
    router.open.mockResolvedValue(undefined);
    await expect(openFullView('SYM', 'SYM-1')).resolves.toEqual({ ok: true });
    expect(router.open).toHaveBeenCalledWith(buildFullViewLocation('SYM', 'SYM-1'));
  });

  it('returns the error instead of throwing', async () => {
    const boom = new Error('blocked');
    router.open.mockRejectedValue(boom);
    await expect(openFullView('SYM', 'SYM-1')).resolves.toEqual({ ok: false, error: boom });
  });
});
