/**
 * Static guard for R-CE-6.3: no code path edits a Jira issue description.
 *
 * The only Jira write allowed anywhere in src/ is jiraWriter's PUT to
 * /issue/{key}/properties/symmetry.agreedExamples. Reads of
 * `description` (contextService, jiraClient) stay allowed: they are GETs, and
 * a read never carries a non-GET method.
 *
 * How it works: the source text (comments removed) is cut into "request
 * chunks", one per requestJira/requestConfluence/requestTeamworkGraph call.
 * A chunk is a write when it contains a non-GET `method:`. Writes are checked
 * for edit-issue endpoints and description bodies. Source is read as text and
 * never executed.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..');
const FRONTEND = path.join(SRC, 'frontend');
const PROPERTY_KEY = 'symmetry.agreedExamples';

function listSourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(full);
    return /\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [full] : [];
  });
}

// Removes block and line comments so URLs mentioned in docs are not scanned.
// "https://" is kept because the char before "//" is a colon.
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const REQUEST_CALL = /request(?:Jira|Confluence|TeamworkGraph)\s*\(/g;
const NON_GET = /method\s*:\s*['"`](POST|PUT|DELETE|PATCH)['"`]/i;
// /issue/${key} or /issue/{key} or /issue/ABC-1 ending the path, a query, or /transitions.
const EDIT_ISSUE_PATH = /\/issue\/(?:\$\{[^}]*\}|\{[^}]*\}|[A-Z][A-Z0-9]+-\d+)(?=[`'"?\s]|\/transitions)/;
const DESCRIPTION_KEY = /['"]?description['"]?\s*:/;
const UPDATE_DESCRIPTION = /update\s*:\s*\{[^}]*description/;
const FIELDS_DESCRIPTION = /fields\.description|fields\s*:\s*\{[^}]*description/;

// One chunk per request call: from the call up to the next call (max 800 chars).
function requestChunks(code) {
  const starts = [];
  for (const m of code.matchAll(REQUEST_CALL)) starts.push(m.index);
  return starts.map((start, i) => code.slice(start, Math.min(starts[i + 1] ?? code.length, start + 800)));
}

// Returns violation messages for one file. `file` decides frontend/jiraWriter rules.
function findViolations(file, source) {
  const base = path.basename(file);
  const code = stripComments(source);
  const violations = [];
  const isFrontend = path.resolve(file).startsWith(FRONTEND + path.sep);

  if (FIELDS_DESCRIPTION.test(code)) violations.push(`${base}: writes fields.description`);
  if (UPDATE_DESCRIPTION.test(code)) violations.push(`${base}: update: { description }`);
  if (/editmeta/i.test(code)) violations.push(`${base}: uses editmeta`);

  for (const chunk of requestChunks(code)) {
    const isWrite = NON_GET.test(chunk);
    if (!isWrite) continue;
    if (isFrontend) violations.push(`${base}: frontend non-GET request`);

    if (base === 'jiraWriter.js') {
      // Allowed writes in jiraWriter: PUT .../properties/<agreedExamples key>
      // and POST .../issue/${...}/notify (free Jira email notifications, no issue edits).
      const isPropertyPut =
        /\/issue\/\$\{[^}]*\}\/properties\/\$\{AGREED_EXAMPLES_PROPERTY_KEY\}/.test(chunk) && /PUT/i.test(chunk);
      const isIssueNotifyPost =
        /\/issue\/\$\{[^}]*\}\/notify/.test(chunk) && /POST/i.test(chunk);
      if (!isPropertyPut && !isIssueNotifyPost) {
        violations.push(`${base}: write to a path other than /properties/${PROPERTY_KEY} or /notify`);
      }
    } else {
      if (EDIT_ISSUE_PATH.test(chunk) || /\/transitions/.test(chunk)) {
        violations.push(`${base}: non-GET issue-edit endpoint`);
      }
      if (DESCRIPTION_KEY.test(chunk)) violations.push(`${base}: description inside a write request`);
    }
  }
  return violations;
}

describe('R-CE-6.3: nothing edits the issue description', () => {
  const files = listSourceFiles(SRC);

  test('no source file (backend or frontend) contains an issue-edit pattern', () => {
    const violations = files.flatMap((f) => findViolations(f, fs.readFileSync(f, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('frontend never sends a non-GET bridge request', () => {
    const frontendFiles = files.filter((f) => f.startsWith(FRONTEND + path.sep));
    expect(frontendFiles.length).toBeGreaterThan(0);
    const violations = frontendFiles.flatMap((f) => findViolations(f, fs.readFileSync(f, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('jiraWriter writes only /properties/symmetry.agreedExamples and /notify', () => {
    const file = files.find((f) => path.basename(f) === 'jiraWriter.js');
    const source = fs.readFileSync(file, 'utf8');
    expect(source).toContain(`AGREED_EXAMPLES_PROPERTY_KEY = '${PROPERTY_KEY}'`);
    const writes = requestChunks(stripComments(source)).filter((c) => NON_GET.test(c));
    expect(writes).toHaveLength(2);
    expect(findViolations(file, source)).toEqual([]);
  });

  test('reading description is allowed', () => {
    const read =
      "split(f.description); api.asUser().requestJira(route`/rest/api/3/issue/${k}?fields=description`, { headers: {} })";
    expect(findViolations('contextService.js', read)).toEqual([]);
  });

  test('scanner catches bad snippets (self-check)', () => {
    const edit =
      "api.asApp().requestJira(route`/rest/api/3/issue/${key}`, { method: 'PUT', body: JSON.stringify({ fields: { description: 'x' } }) })";
    expect(findViolations('evil.js', edit).length).toBeGreaterThan(0);
    const transition = "api.asUser().requestJira(route`/rest/api/3/issue/${key}/transitions`, { method: 'POST' })";
    expect(findViolations('evil.js', transition)).toHaveLength(1);
    expect(findViolations('evil.js', 'const x = issue.fields.description = 1;')).toHaveLength(1);
    expect(findViolations('evil.js', 'update: { description: [] }').length).toBeGreaterThan(0);
    const frontend = "requestJira('/rest/api/3/myself', { method: 'POST' })";
    expect(findViolations(path.join(FRONTEND, 'x.jsx'), frontend).length).toBeGreaterThan(0);
    const otherPath = "forgeApi.asApp().requestJira(forgeRoute`/rest/api/3/issue/${key}/comment`, { method: 'PUT' })";
    expect(findViolations('jiraWriter.js', otherPath)).toHaveLength(1);
  });
});
