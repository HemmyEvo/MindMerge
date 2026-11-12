/**
 * Static guard: MCP and Rovo adapters must never reach `src/dev/` (R-RE-7.12).
 *
 * The dev helper (simulated teammates) is a PM-only tool exposed through
 * the Jira issue panel resolvers. It must never be callable by an external AI
 * agent through MCP tools or Rovo actions. This test reads source files as
 * text and follows relative imports; it never runs any app code.
 *
 * We parse manifest.yml with a small regex/line parser on purpose: js-yaml is
 * only a transitive dependency here and we do not add dependencies.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const DEV_DIR = path.join(SRC, 'dev');
const RESOLVERS_FILE = path.join(SRC, 'resolvers', 'index.js');

// ---------------------------------------------------------------------------
// Import scanner (pure: file access is injected so it can be self-tested)
// ---------------------------------------------------------------------------

// Matches: import x from './a', import './a', export ... from './a',
// require('./a') and dynamic import('./a'). Only relative specifiers matter.
const IMPORT_PATTERNS = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function relativeSpecifiers(source) {
  const found = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      if (match[1].startsWith('.')) found.add(match[1]);
    }
  }
  return [...found];
}

// Resolve a relative specifier the way Node/bundlers would for our file types.
function resolveImport(fromFile, specifier, exists) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.js'),
    path.join(base, 'index.jsx'),
  ];
  return candidates.find((candidate) => exists(candidate)) || null;
}

// Walks imports from `entry`; returns every reachable file with its chain.
function collectReachable(entry, { readFile, exists }) {
  const chains = new Map([[entry, [entry]]]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift();
    const source = readFile(file);
    for (const spec of relativeSpecifiers(source)) {
      const target = resolveImport(file, spec, exists);
      if (target && !chains.has(target)) {
        chains.set(target, [...chains.get(file), target]);
        queue.push(target);
      }
    }
  }
  return chains;
}

// Returns human-readable violations for one adapter file.
function findViolations(entry, io) {
  const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
  const violations = [];
  for (const [file, chain] of collectReachable(entry, io)) {
    const inDev = file === DEV_DIR || file.startsWith(DEV_DIR + path.sep);
    if (inDev || file === RESOLVERS_FILE) {
      violations.push(chain.map(rel).join(' -> '));
    }
  }
  return violations;
}

const realIo = {
  readFile: (file) => fs.readFileSync(file, 'utf8'),
  exists: (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
};

// ---------------------------------------------------------------------------
// Manifest parsing (line based; the manifest uses simple 2-space YAML)
// ---------------------------------------------------------------------------

function parseManifest(text) {
  const lines = text.split(/\r?\n/);
  const actions = {}; // action key -> function key
  const functions = {}; // function key -> handler
  const handlers = []; // every `handler:` value
  const referenced = new Set(); // action keys used by rovo:mcp tools / rovo:agent actions

  let moduleType = null;
  let currentKey = null;
  let listOwnerIndent = null; // indent of a `tools:` / `actions:` line being read

  for (const raw of lines) {
    if (/^\s*(#.*)?$/.test(raw)) continue;
    const indent = raw.match(/^ */)[0].length;
    const line = raw.trim();

    // A new top-level section (modules:, resources:, ...) ends module context.
    if (indent === 0) {
      moduleType = null;
      currentKey = null;
      listOwnerIndent = null;
      continue;
    }
    // Module type headers sit at indent 2 under `modules:`.
    if (indent === 2 && /^[\w:-]+:\s*$/.test(line)) {
      moduleType = line.slice(0, -1);
      listOwnerIndent = null;
      continue;
    }

    const keyMatch = line.match(/^-\s*key:\s*(\S+)/);
    if (keyMatch) {
      currentKey = keyMatch[1];
      listOwnerIndent = null;
      continue;
    }

    // Reading list items under `tools:` or `actions:` of rovo modules.
    if (listOwnerIndent !== null) {
      const item = line.match(/^-\s*(\S+)\s*$/);
      if (indent > listOwnerIndent && item) {
        referenced.add(item[1]);
        continue;
      }
      listOwnerIndent = null;
    }
    if (
      (moduleType === 'rovo:mcp' && /^tools:\s*$/.test(line)) ||
      (moduleType === 'rovo:agent' && /^actions:\s*$/.test(line))
    ) {
      listOwnerIndent = indent;
      continue;
    }

    const handler = line.match(/^handler:\s*(\S+)/);
    if (handler) {
      handlers.push(handler[1]);
      if (moduleType === 'function' && currentKey) functions[currentKey] = handler[1];
      continue;
    }
    const fn = line.match(/^function:\s*(\S+)/);
    if (fn && moduleType === 'action' && currentKey) actions[currentKey] = fn[1];
  }

  return { actions, functions, handlers, referenced: [...referenced] };
}

// 'consumers/foo.handler' -> <root>/src/consumers/foo.js
function handlerToFile(handler) {
  const withoutFn = handler.slice(0, handler.lastIndexOf('.'));
  return path.join(SRC, `${withoutFn}.js`);
}

// Files backing every action referenced by rovo:mcp tools or rovo:agent actions.
function manifestAdapterFiles(parsed) {
  const files = [];
  for (const actionKey of parsed.referenced) {
    const fnKey = parsed.actions[actionKey];
    const handler = fnKey && parsed.functions[fnKey];
    if (handler) files.push(handlerToFile(handler));
  }
  return files;
}

// Recursively list .js/.jsx files in a folder that may not exist.
function listSourceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (/\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function discoverAdapterFiles(parsed) {
  const set = new Set();
  const fixed = path.join(SRC, 'symmetry-mcp-tools.js');
  if (fs.existsSync(fixed)) set.add(fixed);
  for (const folder of ['mcp', 'rovo', 'adapters']) {
    listSourceFiles(path.join(SRC, folder)).forEach((f) => set.add(f));
  }
  manifestAdapterFiles(parsed).forEach((f) => set.add(f));
  return [...set];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MCP and Rovo adapters never import src/dev/ (R-RE-7.12)', () => {
  const manifestText = fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8');
  const parsed = parseManifest(manifestText);
  const adapters = discoverAdapterFiles(parsed);

  test('adapter discovery finds the MCP tools file and manifest-backed handlers', () => {
    expect(adapters).toContain(path.join(SRC, 'symmetry-mcp-tools.js'));
    // Every referenced action must resolve to a real file.
    for (const file of manifestAdapterFiles(parsed)) {
      expect(fs.existsSync(file)).toBe(true);
    }
  });

  test('no adapter transitively reaches src/dev/ or src/resolvers/index.js', () => {
    const violations = adapters.flatMap((file) => findViolations(file, realIo));
    expect(violations).toEqual([]);
  });

  test('manifest handlers never point at a dev module', () => {
    expect(parsed.handlers.length).toBeGreaterThan(0);
    const devHandlers = parsed.handlers.filter((h) => h.includes('dev/'));
    expect(devHandlers).toEqual([]);
  });

  test('roundService.js does not import src/dev/', () => {
    const file = path.join(SRC, 'services', 'roundService.js');
    const source = fs.readFileSync(file, 'utf8');
    const devImports = relativeSpecifiers(source).filter((spec) => {
      const target = path.resolve(path.dirname(file), spec);
      return target === DEV_DIR || target.startsWith(DEV_DIR + path.sep);
    });
    expect(devImports).toEqual([]);
  });
});

describe('scanner self-test (in-memory fixtures)', () => {
  // Build a fake file system keyed by absolute path.
  function fakeIo(files) {
    const abs = {};
    for (const [rel, src] of Object.entries(files)) abs[path.join(SRC, rel)] = src;
    return {
      readFile: (f) => abs[f],
      exists: (f) => Object.prototype.hasOwnProperty.call(abs, f),
    };
  }

  test('detects a direct import of ../dev/x', () => {
    const io = fakeIo({
      'mcp/adapter.js': "import { x } from '../dev/x';",
      'dev/x.js': 'export const x = 1;',
    });
    expect(findViolations(path.join(SRC, 'mcp/adapter.js'), io)).toEqual([
      'src/mcp/adapter.js -> src/dev/x.js',
    ]);
  });

  test('passes a clean adapter', () => {
    const io = fakeIo({
      'mcp/adapter.js': "const s = require('../services/s'); import('../lib/l');",
      'services/s.js': "import { e } from '../lib/l';",
      'lib/l.js': 'export const e = 1;',
    });
    expect(findViolations(path.join(SRC, 'mcp/adapter.js'), io)).toEqual([]);
  });

  test('detects a transitive chain and reports it', () => {
    const io = fakeIo({
      'mcp/adapter.js': "import { s } from '../services/s';",
      'services/s.js': "import { d } from '../dev/index';",
      'dev/index.js': 'export const d = 1;',
    });
    expect(findViolations(path.join(SRC, 'mcp/adapter.js'), io)).toEqual([
      'src/mcp/adapter.js -> src/services/s.js -> src/dev/index.js',
    ]);
  });

  test('detects an import of the resolvers file', () => {
    const io = fakeIo({
      'mcp/adapter.js': "import handler from '../resolvers';",
      'resolvers/index.js': 'export default 1;',
    });
    expect(findViolations(path.join(SRC, 'mcp/adapter.js'), io)).toEqual([
      'src/mcp/adapter.js -> src/resolvers/index.js',
    ]);
  });

  test('manifest parser maps rovo tools to handler files and flags dev handlers', () => {
    const yml = [
      'modules:',
      '  rovo:mcp:',
      '    - key: m',
      '      tools:',
      '        - act-1',
      '  action:',
      '    - key: act-1',
      '      function: fn-1',
      '    - key: act-2',
      '      function: fn-2',
      '  function:',
      '    - key: fn-1',
      '      handler: tools.run',
      '    - key: fn-2',
      '      handler: dev/x.run',
      'resources:',
      '  - key: main',
    ].join('\n');
    const p = parseManifest(yml);
    expect(manifestAdapterFiles(p)).toEqual([path.join(SRC, 'tools.js')]);
    expect(p.handlers.filter((h) => h.includes('dev/'))).toEqual(['dev/x.run']);
  });
});
