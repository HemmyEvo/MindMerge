/**
 * Static check for R-MCP-7.6 (mcp-tools spec, task 6.4): the Rovo agent and the
 * MCP tools have NO approval or Jira write path.
 *
 * Why a static test: only the PM, in the issue panel, may approve and write back
 * (asApp PUT in jiraWriter). A future import of resolutionService / jiraWriter
 * into an agent-facing file would silently open a write path, so we fail the
 * build if that happens.
 *
 * It reads source files and manifest.yml as plain text. js-yaml is not a
 * dependency, so the manifest is parsed with simple line scanning.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

/** Agent-facing source files: src/rovo, src/mcp, rovo-agent.js, symmetry-mcp-tools.js (no tests). */
function agentFacingFiles() {
  const files = [path.join(SRC, 'rovo-agent.js'), path.join(SRC, 'symmetry-mcp-tools.js')];
  for (const dir of ['rovo', 'mcp']) {
    for (const name of fs.readdirSync(path.join(SRC, dir))) {
      if (name.endsWith('.js') && !name.endsWith('.test.js')) files.push(path.join(SRC, dir, name));
    }
  }
  return files;
}

/** Removes block and line comments so words in comments do not cause false alarms. */
function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** Module paths from `import ... from 'x'` and `export ... from 'x'`, plus require('x'). */
function importedModules(code) {
  const found = [];
  const re = /(?:from\s+|require\(\s*|import\(\s*)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(code)) !== null) found.push(m[1]);
  return found;
}

/** Module name fragments an agent-facing file must never import. */
const FORBIDDEN_IMPORTS = [
  'resolutionService', // approveExamples lives here
  'jiraWriter', // the only asApp() Jira write
  'comparisonService', // overrideVerdict lives here
  'resolvers', // panel resolvers (approve / override / resolve)
  '/dev/',
  '@forge/api', // agent files must reach Jira only through services (asUser)
];

/** Code tokens that must not appear at all (comments removed). */
const FORBIDDEN_TOKENS = [
  'asApp',
  'requestJira',
  'requestConfluence',
  'overrideVerdict',
  'approveExamples',
  'writeAgreedExamples',
  'resolutionService',
  'jiraWriter',
];

/** Returns the manifest lines of one module block under `modules:` (e.g. rovo:agent). */
function moduleBlock(manifestText, moduleName) {
  const lines = manifestText.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `${moduleName}:` && /^ {2}\S/.test(l));
  if (start === -1) return [];
  const block = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    // The next two-space-indented line (key or comment) or a top-level key ends this block.
    if (/^ {0,2}\S/.test(lines[i])) break;
    block.push(lines[i]);
  }
  return block;
}

/** Reads the `- item` list under a `listKey:` line inside a block. */
function listUnder(block, listKey) {
  const at = block.findIndex((l) => l.trim() === `${listKey}:`);
  if (at === -1) return [];
  const indent = block[at].search(/\S/);
  const items = [];
  for (let i = at + 1; i < block.length; i += 1) {
    const line = block[i];
    if (line.trim() === '') continue;
    if (line.search(/\S/) <= indent) break;
    const m = line.match(/^\s*-\s+(\S+)\s*$/);
    if (m) items.push(m[1]);
  }
  return items;
}

const manifestText = fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8');
const files = agentFacingFiles();
const fileCases = files.map((f) => [path.relative(SRC, f).replace(/\\/g, '/'), f]);

describe('no approval or write path from Rovo / MCP (R-MCP-7.6)', () => {
  test('the scan covers the expected files', () => {
    const names = fileCases.map(([name]) => name);
    expect(names).toEqual(
      expect.arrayContaining([
        'rovo-agent.js',
        'symmetry-mcp-tools.js',
        'rovo/startRound.js',
        'rovo/getRoundResult.js',
        'mcp/withToolGuard.js',
        'mcp/submitAnswer.js',
      ])
    );
  });

  test.each(fileCases)('%s imports no approval, write, override or resolver module', (_name, file) => {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    const imports = importedModules(code);
    for (const banned of FORBIDDEN_IMPORTS) {
      expect(imports.filter((i) => i.includes(banned))).toEqual([]);
    }
  });

  test.each(fileCases)('%s contains no Jira write or approval call', (_name, file) => {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    for (const token of FORBIDDEN_TOKENS) {
      expect(code).not.toContain(token);
    }
  });

  test('rovo:agent actions are exactly start-round and get-round-result', () => {
    const block = moduleBlock(manifestText, 'rovo:agent');
    expect(block.length).toBeGreaterThan(0);
    expect(listUnder(block, 'actions')).toEqual(['start-round', 'get-round-result']);
  });

  test('rovo:mcp tools are exactly the five MCP tools and exclude agent, approval and write actions', () => {
    const block = moduleBlock(manifestText, 'rovo:mcp');
    const tools = listUnder(block, 'tools');
    expect(tools).toEqual(['get-open-questions', 'submit-answer', 'get-agreed-examples', 'report-tests', 'get-test-check']);
    for (const tool of tools) {
      expect(tool).not.toMatch(/approve|override|resolve|resolution|write|start-round|get-round-result/);
    }
  });

  test('rovo agent action functions point only at the rovo-agent handlers', () => {
    const lines = manifestText.split(/\r?\n/);
    const expected = {
      'rovo-start-round': 'rovo-agent.startRoundHandler',
      'rovo-get-round-result': 'rovo-agent.getRoundResultHandler',
    };
    for (const [key, handler] of Object.entries(expected)) {
      const at = lines.findIndex((l) => l.trim() === `- key: ${key}`);
      expect(at).toBeGreaterThan(-1);
      expect(lines[at + 1].trim()).toBe(`handler: ${handler}`);
    }
  });
});
