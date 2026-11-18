/**
 * Static guard: the issue panel must work with the Rovo agent module removed
 * (R-MCP-7.5).
 *
 * Direction rule: Rovo/MCP adapters may import services, but panel code
 * (frontend, resolvers, services, workers, storage, ...) must never import
 * src/rovo/, src/rovo-agent.js, src/mcp/ or src/symmetry-mcp-tools.js. If it
 * did, deleting the `rovo:agent` module would break the panel.
 *
 * The test reads source files as text; it never runs app code. Same style as
 * src/dev/noDevInAdapters.test.js (no new dependencies, line based manifest scan).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

// Forbidden import targets (a folder or a single file).
const FORBIDDEN_DIRS = [path.join(SRC, 'rovo'), path.join(SRC, 'mcp')];
const FORBIDDEN_FILES = [
  path.join(SRC, 'rovo-agent.js'),
  path.join(SRC, 'symmetry-mcp-tools.js'),
];

// Panel-side code: everything in src except the adapters themselves.
const PANEL_DIRS = ['frontend', 'resolvers', 'services', 'workers', 'storage', 'lib', 'judge', 'ai', 'dev'];
const PANEL_FILES = [path.join(SRC, 'index.js')];

// ---------------------------------------------------------------------------
// Import scanner
// ---------------------------------------------------------------------------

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

// True when an absolute path (extension optional) is an adapter location.
function isForbiddenTarget(absNoExt) {
  const inDir = FORBIDDEN_DIRS.some(
    (dir) => absNoExt === dir || absNoExt.startsWith(dir + path.sep)
  );
  const isFile = FORBIDDEN_FILES.some(
    (file) => absNoExt === file || `${absNoExt}.js` === file
  );
  return inDir || isFile;
}

// Returns "file -> specifier" strings for every forbidden direct import.
function findForbiddenImports(file, source) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  return relativeSpecifiers(source)
    .filter((spec) => isForbiddenTarget(path.resolve(path.dirname(file), spec)))
    .map((spec) => `${rel} -> ${spec}`);
}

// Recursively list source files (tests excluded: they may import adapters).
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

// ---------------------------------------------------------------------------
// Manifest helper: split `modules:` into blocks keyed by module type
// ---------------------------------------------------------------------------

function moduleBlocks(text) {
  const blocks = {};
  let current = null;
  let inModules = false;
  for (const raw of text.split(/\r?\n/)) {
    if (/^modules:\s*$/.test(raw)) {
      inModules = true;
      continue;
    }
    if (/^\S/.test(raw)) inModules = false; // next top-level section
    if (!inModules) continue;
    const header = raw.match(/^ {2}([\w:-]+):\s*$/);
    if (header) {
      current = header[1];
      blocks[current] = [];
    } else if (current) {
      blocks[current].push(raw.replace(/#.*$/, '')); // drop comments
    }
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('panel code never imports the Rovo agent or MCP adapters (R-MCP-7.5)', () => {
  const files = [
    ...PANEL_FILES,
    ...PANEL_DIRS.flatMap((dir) => listSourceFiles(path.join(SRC, dir))),
  ];

  test('scan covers the panel folders', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files).toContain(path.join(SRC, 'index.js'));
    expect(files.some((f) => f.includes(`${path.sep}frontend${path.sep}`))).toBe(true);
    expect(files.some((f) => f.includes(`${path.sep}resolvers${path.sep}`))).toBe(true);
    expect(files.some((f) => f.includes(`${path.sep}services${path.sep}`))).toBe(true);
    expect(files.some((f) => f.includes(`${path.sep}workers${path.sep}`))).toBe(true);
  });

  test('no panel, resolver, service or worker source imports src/rovo, src/mcp or the adapter entry files', () => {
    const violations = files.flatMap((file) =>
      findForbiddenImports(file, fs.readFileSync(file, 'utf8'))
    );
    expect(violations).toEqual([]);
  });
});

describe('manifest: removing rovo:agent leaves the panel untouched (R-MCP-7.5)', () => {
  const blocks = moduleBlocks(fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8'));
  const ROVO_ACTIONS = ['start-round', 'get-round-result'];
  const ROVO_FUNCTIONS = ['rovo-start-round', 'rovo-get-round-result'];
  const mentionsRovo = (line) =>
    [...ROVO_ACTIONS, ...ROVO_FUNCTIONS, 'rovo-agent', 'symmetry-agent'].some((id) =>
      line.includes(id)
    );

  test('manifest has the modules this test reasons about', () => {
    for (const type of ['jira:issuePanel', 'jira:projectPage', 'consumer', 'function', 'action', 'rovo:agent']) {
      expect(blocks[type]).toBeDefined();
    }
  });

  test('panel, project page and consumer modules never mention the agent, its actions or rovo functions', () => {
    for (const type of ['jira:issuePanel', 'jira:projectPage', 'consumer']) {
      expect(blocks[type].filter(mentionsRovo)).toEqual([]);
    }
  });

  test('rovo:mcp tools do not list the two Rovo-only actions', () => {
    expect((blocks['rovo:mcp'] || []).filter(mentionsRovo)).toEqual([]);
  });

  test('only the two rovo-* functions point at rovo-agent handlers', () => {
    const lines = blocks.function;
    const handlers = lines.filter((l) => /handler:\s*rovo-agent\./.test(l));
    expect(handlers).toHaveLength(2);
    const keys = lines.map((l) => l.match(/-\s*key:\s*(\S+)/)).filter(Boolean).map((m) => m[1]);
    expect(keys.filter((k) => k.startsWith('rovo-')).sort()).toEqual([...ROVO_FUNCTIONS].sort());
  });

  test('only the two Rovo-only actions use rovo-* functions', () => {
    const usesRovoFn = blocks.action.filter((l) => /function:\s*rovo-/.test(l));
    expect(usesRovoFn).toHaveLength(2);
  });
});

describe('scanner self-test', () => {
  test('flags imports of src/rovo, src/mcp and rovo-agent from a panel file', () => {
    const file = path.join(SRC, 'resolvers', 'x.js');
    const source = [
      "import a from '../rovo/startRound';",
      "import b from '../mcp/schemas';",
      "export { c } from '../rovo-agent';",
      "const d = require('../symmetry-mcp-tools');",
    ].join('\n');
    expect(findForbiddenImports(file, source)).toHaveLength(4);
  });

  test('allows services, storage and package imports', () => {
    const file = path.join(SRC, 'resolvers', 'x.js');
    const source = "import a from '../services/roundService'; import r from '@forge/resolver';";
    expect(findForbiddenImports(file, source)).toEqual([]);
  });
});
