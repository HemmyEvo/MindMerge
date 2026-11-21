/**
 * Static guard (R-TB-6.7): the Test Check and Bug Check files never write to
 * Jira on their own. Only jiraWriter.js (after PM approval) may write.
 * Reads source as text; never runs app code.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..');

// Files added by the test-and-bug-check feature. Directories are scanned whole.
const TARGETS = [
  'services/testCheckService.js',
  'services/bugCheckService.js',
  'services/storySuggester.js',
  'triggers',
  'workers/testMatchConsumer.js',
  'workers/bugComparisonConsumer.js',
  'mcp/reportTests.js',
  'mcp/getTestCheck.js',
];

function expand(rel) {
  const full = path.join(SRC, rel);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isDirectory()) {
    return fs
      .readdirSync(full)
      .filter((n) => /\.jsx?$/.test(n) && !/\.test\.jsx?$/.test(n))
      .map((n) => path.join(full, n));
  }
  return [full];
}

// Drop comments so prose such as "never posts a comment" is not flagged.
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const NON_GET = /method\s*:\s*['"`](POST|PUT|DELETE|PATCH)['"`]/i;
// Jira REST routes that write comments, fields, or issue links.
const FORBIDDEN_ROUTE = /\/(comment|field|issueLink|remotelink)\b/i;

function findViolations(file, rawSource) {
  const base = path.basename(file);
  const source = stripComments(rawSource);
  const violations = [];
  if (/\basApp\b/.test(source)) violations.push(`${base}: references asApp`);
  if (/requestJira|requestConfluence/.test(source) && NON_GET.test(source)) {
    violations.push(`${base}: non-GET product request`);
  }
  if (FORBIDDEN_ROUTE.test(source)) violations.push(`${base}: comment/field/link route`);
  if (/\bjiraWriter\b/.test(source)) violations.push(`${base}: imports jiraWriter`);
  return violations;
}

describe('Test Check and Bug Check make no automatic Jira writes', () => {
  const files = TARGETS.flatMap(expand);

  test('scan covers the expected files', () => {
    const names = files.map((f) => path.relative(SRC, f).replace(/\\/g, '/'));
    expect(names).toEqual(
      expect.arrayContaining([
        'services/testCheckService.js',
        'services/bugCheckService.js',
        'workers/testMatchConsumer.js',
        'workers/bugComparisonConsumer.js',
        'mcp/reportTests.js',
        'mcp/getTestCheck.js',
        'triggers/bugCreatedTrigger.js',
      ])
    );
  });

  test('no target file imports asApp, sends a non-GET request, or touches comment/field/link routes', () => {
    const violations = files.flatMap((f) => findViolations(f, fs.readFileSync(f, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('scanner catches violations and ignores comments (self-check)', () => {
    expect(findViolations('x.js', "api.asApp().requestJira(route`/x`)")).not.toHaveLength(0);
    expect(
      findViolations('x.js', "api.asUser().requestJira(route`/issue/1/comment`, { method: 'POST' })")
    ).toHaveLength(2);
    expect(findViolations('x.js', '// asApp() and /comment are only mentioned here')).toHaveLength(0);
  });
});
