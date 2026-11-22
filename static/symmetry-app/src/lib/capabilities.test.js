import fs from 'fs';
import path from 'path';
import { CAPABILITIES, REQUIRED_RESOLVERS, isEnabled, missingResolvers } from './capabilities';

// Names passed to resolver.define('...') in the real backend resolver file, plus
// the names in the test check and bug check definition objects, which index.js
// registers in a loop (Object.entries) instead of with string literals.
function definedResolverNames() {
  const root = path.resolve(__dirname, '../../../../src/resolvers');
  const names = new Set();
  const source = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  const pattern = /resolver\.define\(\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = pattern.exec(source)) !== null) names.add(match[1]);
  ['testCheckResolvers.js', 'bugCheckResolvers.js'].forEach((file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const block = /ResolverDefinitions\s*=\s*\{([^}]*)\}/.exec(text);
    if (block) block[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((n) => names.add(n));
  });
  return names;
}

describe('capabilities', () => {
  test('defaults: testCheck, bugCheck and judgeMode are all on', () => {
    expect(CAPABILITIES).toEqual({ testCheck: true, bugCheck: true, judgeMode: true });
    expect(Object.isFrozen(CAPABILITIES)).toBe(true);
  });

  test('REQUIRED_RESOLVERS declares a non-empty list for every capability', () => {
    expect(Object.keys(REQUIRED_RESOLVERS).sort()).toEqual(Object.keys(CAPABILITIES).sort());
    Object.values(REQUIRED_RESOLVERS).forEach((list) => {
      expect(list.length).toBeGreaterThan(0);
    });
  });

  test('isEnabled is true for every capability with the real defaults', () => {
    Object.keys(CAPABILITIES).forEach((name) => expect(isEnabled(name)).toBe(true));
  });

  test('REQUIRED_RESOLVERS no longer names approveJudgeExamples and matches the design', () => {
    expect(REQUIRED_RESOLVERS.judgeMode).not.toContain('approveJudgeExamples');
    expect([...REQUIRED_RESOLVERS.judgeMode].sort()).toEqual(
      ['getJudgeRoundState', 'startJudgeRound', 'submitJudgeAnswers', 'resetJudgeRound', 'getUsers'].sort()
    );
  });

  test('missingResolvers lists only the gaps of enabled capabilities', () => {
    const required = { a: ['x', 'y'], b: ['z'] };
    expect(missingResolvers({ a: true, b: false }, required, new Set(['x']))).toEqual([
      { capability: 'a', resolver: 'y' },
    ]);
    expect(missingResolvers({ a: true, b: true }, required, ['x', 'y', 'z'])).toEqual([]);
    expect(missingResolvers({ a: 'yes' }, required, [])).toEqual([]);
    expect(missingResolvers(null, required, [])).toEqual([]);
  });

  test('missingResolvers is empty for the real flags against the real server', () => {
    expect(missingResolvers(CAPABILITIES, REQUIRED_RESOLVERS, definedResolverNames())).toEqual([]);
  });

  test('isEnabled reads injected flags', () => {
    const flags = { testCheck: true, bugCheck: false };
    expect(isEnabled('testCheck', flags)).toBe(true);
    expect(isEnabled('bugCheck', flags)).toBe(false);
    expect(isEnabled('judgeMode', flags)).toBe(false);
  });

  test('isEnabled returns false for unknown, inherited or non-string names', () => {
    expect(isEnabled('nope')).toBe(false);
    expect(isEnabled('toString', { testCheck: true })).toBe(false);
    expect(isEnabled(undefined, { testCheck: true })).toBe(false);
    expect(isEnabled('testCheck', null)).toBe(false);
  });

  test('isEnabled treats only the boolean true as on', () => {
    expect(isEnabled('testCheck', { testCheck: 'yes' })).toBe(false);
    expect(isEnabled('testCheck', { testCheck: 1 })).toBe(false);
  });

  test('every enabled capability has all its required resolvers defined in src/resolvers/index.js', () => {
    const defined = definedResolverNames();
    // Sanity check so a broken parse cannot make this test pass vacuously.
    expect(defined.size).toBeGreaterThan(0);

    Object.keys(CAPABILITIES)
      .filter((name) => CAPABILITIES[name] === true)
      .forEach((name) => {
        REQUIRED_RESOLVERS[name].forEach((resolverName) => {
          expect({ capability: name, resolver: resolverName, defined: defined.has(resolverName) })
            .toEqual({ capability: name, resolver: resolverName, defined: true });
        });
      });
  });
});
