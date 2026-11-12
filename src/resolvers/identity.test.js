import fs from 'fs';
import path from 'path';
import { AppError, ErrorCodes } from '../lib/errors';
import { getCallerAccountId, stripIdentityFields, toResolverError } from './identity';

describe('getCallerAccountId', () => {
  test('returns the context account id and ignores the payload', () => {
    const req = { context: { accountId: 'real' }, payload: { accountId: 'forged' } };
    expect(getCallerAccountId(req)).toBe('real');
  });

  test.each([
    [{ payload: { accountId: 'forged' } }],
    [{ context: {}, payload: { accountId: 'forged' } }],
    [{ context: { accountId: '' } }],
    [undefined],
  ])('rejects a missing context account id (%#)', (req) => {
    expect(() => getCallerAccountId(req)).toThrow(AppError);
    try {
      getCallerAccountId(req);
    } catch (e) {
      expect(e.code).toBe(ErrorCodes.FORBIDDEN);
    }
  });
});

describe('stripIdentityFields', () => {
  test('removes identity keys and keeps the rest', () => {
    const out = stripIdentityFields({
      accountId: 'a', pmAccountId: 'b', actorAccountId: 'c', userId: 'd', roundId: 'r1',
    });
    expect(out).toEqual({ roundId: 'r1' });
  });

  test('does not mutate the input and tolerates bad payloads', () => {
    const input = { accountId: 'a', x: 1 };
    stripIdentityFields(input);
    expect(input.accountId).toBe('a');
    expect(stripIdentityFields(undefined)).toEqual({});
    expect(stripIdentityFields('str')).toEqual({});
    expect(stripIdentityFields([1])).toEqual({});
  });
});

describe('toResolverError', () => {
  test.each(Object.values(ErrorCodes))('maps AppError %s', (code) => {
    expect(toResolverError(new AppError(code, 'msg'))).toEqual({ error: { code, message: 'msg' } });
  });

  test('hides details of unknown errors', () => {
    const out = toResolverError(new Error('db password=secret at line 5'));
    expect(out.error.code).toBe(ErrorCodes.INTERNAL);
    expect(JSON.stringify(out)).not.toMatch(/secret|line 5/);
  });
});

describe('static scan: no identity read from a payload (R-RE-4.12)', () => {
  const root = path.join(__dirname, '..');
  const files = ['services', 'resolvers'].flatMap((dir) =>
    fs
      .readdirSync(path.join(root, dir))
      .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
      .map((f) => path.join(root, dir, f)),
  );

  // Remove comments so doc text like "never the payload" does not match.
  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const keys = 'accountId|pmAccountId|actorAccountId|userId';
  const patterns = [
    new RegExp(`payload\\??\\.(${keys})\\b`),
    new RegExp(`payload\\??\\[\\s*['"](${keys})['"]`),
    new RegExp(`\\{[^}]*\\b(${keys})\\b[^}]*\\}\\s*=\\s*(req\\.)?payload\\b`),
  ];

  test('scans at least one file', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files.map((f) => [path.basename(f), f]))('%s', (_name, file) => {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    for (const p of patterns) {
      expect(code).not.toMatch(p);
    }
  });
});
