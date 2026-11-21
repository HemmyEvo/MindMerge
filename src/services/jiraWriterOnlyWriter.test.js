/**
 * Static guard: jiraWriter.js is the only module under src/ that writes to
 * Jira (R-CE-5.7). Reads source as text; never runs app code.
 *
 * Allowed exception: jiraClient.js sends ONE POST to /search/jql with asUser().
 * That is a read (JQL goes in the body to keep it out of the URL).
 */
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..');

function listSourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(full);
    return /\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [full] : [];
  });
}

const NON_GET = /method\s*:\s*['"`](POST|PUT|DELETE|PATCH)['"`]/gi;

// Returns violation messages for one file's source text.
function findViolations(file, source) {
  const base = path.basename(file);
  if (base === 'jiraWriter.js') return [];
  if (!/requestJira|requestConfluence/.test(source)) return [];
  const writes = source.match(NON_GET) || [];
  const violations = [];
  if (/asApp\(\)\s*\.\s*request(Jira|Confluence)/.test(source)) {
    violations.push(`${base}: asApp() product request outside jiraWriter`);
  }
  if (base === 'jiraClient.js') {
    const onlySearch = writes.length === 1 && /search\/jql/.test(source) && /POST/i.test(writes[0]);
    if (!onlySearch) violations.push(`${base}: unexpected non-GET request`);
  } else if (writes.length > 0) {
    violations.push(`${base}: non-GET request`);
  }
  return violations;
}

describe('jiraWriter is the only Jira writer', () => {
  test('no other file under src/ sends a non-GET Jira request', () => {
    const violations = listSourceFiles(SRC).flatMap((f) => findViolations(f, fs.readFileSync(f, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('scan covers src/judge/ and judgeService.js (R-JM-6.2)', () => {
    const files = listSourceFiles(SRC).map((f) => path.relative(SRC, f).replace(/\\/g, '/'));
    expect(files).toContain('services/judgeService.js');
    expect(files.some((f) => f.startsWith('judge/'))).toBe(true);
  });

  test('scanner catches asApp() product requests outside jiraWriter (self-check)', () => {
    const bad = "api.asApp()\n  .requestJira(route`/x`)";
    expect(findViolations('judgeService.js', bad)).toHaveLength(1);
  });

  // Catches aliased use (`const a = asApp(); a.requestJira(...)`) that the
  // regex above misses. Today only jiraWriter.js calls asApp() in code.
  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const findAsAppCalls = (file, source) =>
    path.basename(file) !== 'jiraWriter.js' && /\basApp\s*\(/.test(stripComments(source))
      ? [`${path.basename(file)}: asApp() call outside jiraWriter`]
      : [];

  test('no code outside jiraWriter.js calls asApp()', () => {
    const violations = listSourceFiles(SRC).flatMap((f) => findAsAppCalls(f, fs.readFileSync(f, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('asApp() scanner catches an aliased call but ignores comments (self-check)', () => {
    expect(findAsAppCalls('x.js', 'const a = api.asApp();\na.requestJira(r);')).toHaveLength(1);
    expect(findAsAppCalls('x.js', '// uses asApp() semantics\n/* asApp() */')).toHaveLength(0);
  });

  test('scanner catches a writer (self-check)', () => {
    const bad = "api.asUser().requestJira(route`/x`, { method: 'PUT' })";
    expect(findViolations('evil.js', bad)).toHaveLength(1);
    expect(findViolations('jiraWriter.js', bad)).toHaveLength(0);
  });
});
