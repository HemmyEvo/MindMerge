import fs from 'fs';
import path from 'path';
import { CAPABILITIES, REQUIRED_RESOLVERS, isEnabled } from './capabilities';

// Names passed to resolver.define('...') in the real backend resolver file.
function definedResolverNames() {
  const file = path.resolve(__dirname, '../../../../src/resolvers/index.js');
  const source = fs.readFileSync(file, 'utf8');
  const names = new Set();
  const pattern = /resolver\.define\(\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = pattern.exec(source)) !== null) names.add(match[1]);
  return names;
}

describe('capabilities', () => {
  test('defaults: testCheck, bugCheck and judgeMode are all off', () => {
    expect(CAPABILITIES).toEqual({ testCheck: false, bugCheck: false, judgeMode: false });
    expect(Object.isFrozen(CAPABILITIES)).toBe(true);
  });

  test('REQUIRED_RESOLVERS declares a non-empty list for every capability', () => {
    expect(Object.keys(REQUIRED_RESOLVERS).sort()).toEqual(Object.keys(CAPABILITIES).sort());
    Object.values(REQUIRED_RESOLVERS).forEach((list) => {
      expect(list.length).toBeGreaterThan(0);
    });
  });

  test('isEnabled is false for every capability with the real defaults', () => {
    Object.keys(CAPABILITIES).forEach((name) => expect(isEnabled(name)).toBe(false));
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
