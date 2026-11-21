/**
 * Static scan for forbidden APIs in the redesign (R-GP-25.15, R-GP-25.33).
 *
 * Scans every .jsx file in components/ and every file in styles/ for:
 * style=, <style, innerHTML, dangerouslySetInnerHTML, localStorage,
 * sessionStorage, http://, https://, inline on...= string attributes, and
 * url() values that are not relative.
 * Comments are stripped first. A self-test feeds a hostile string for each
 * pattern, so the scan is proven able to fail.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..');

// The SVG namespace is the one URL allowed: it is an XML name, not a network
// request. It is removed before scanning, and only this exact string.
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Removes block comments, and line comments that start a line or follow
// whitespace (so the "//" in "https://" inside a string is not a comment).
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
}

// True when a url() argument is a relative path (or an in-page #fragment).
function isRelativeUrl(raw) {
  const value = raw.trim().replace(/^['"]|['"]$/g, '');
  if (value === '') return false;
  if (value.startsWith('#')) return true;
  if (value.startsWith('/') || value.startsWith('\\')) return false;
  // Any scheme such as data:, blob:, javascript:, http: is not relative.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  return true;
}

const RULES = [
  { name: 'style attribute', test: (t) => /\bstyle\s*=/.test(t) },
  { name: '<style element', test: (t) => /<style/i.test(t) },
  { name: 'innerHTML', test: (t) => /innerHTML/.test(t) },
  { name: 'dangerouslySetInnerHTML', test: (t) => /dangerouslySetInnerHTML/.test(t) },
  { name: 'localStorage', test: (t) => /localStorage/.test(t) },
  { name: 'sessionStorage', test: (t) => /sessionStorage/.test(t) },
  { name: 'http:// URL', test: (t) => /http:\/\//i.test(t) },
  { name: 'https:// URL', test: (t) => /https:\/\//i.test(t) },
  // Lowercase HTML-style handler written as a string, e.g. onclick="...".
  // React props such as onClick={fn} do not match.
  { name: 'inline on...= attribute', test: (t) => /\son[a-z]+\s*=\s*["']/.test(t) },
  {
    name: 'non-relative url()',
    test: (t) => {
      const re = /url\(\s*([^)]*)\)/gi;
      let m = re.exec(t);
      while (m) {
        if (!isRelativeUrl(m[1])) return true;
        m = re.exec(t);
      }
      return false;
    },
  },
];

// Names of the rules a file's text breaks.
function violations(text) {
  const clean = stripComments(text.split(SVG_NAMESPACE).join(''));
  return RULES.filter((r) => r.test(clean)).map((r) => r.name);
}

function filesIn(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => (ext ? f.endsWith(ext) : true))
    .map((f) => path.join(dir, f))
    .filter((f) => fs.statSync(f).isFile());
}

describe('redesign compliance scan', () => {
  const files = [
    ...filesIn(path.join(SRC, 'components'), '.jsx'),
    ...filesIn(path.join(SRC, 'styles'), ''),
  ];

  it('finds the files to scan', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.map((f) => [path.relative(SRC, f), f]))('%s uses no forbidden API', (_name, file) => {
    expect(violations(fs.readFileSync(file, 'utf8'))).toEqual([]);
  });
});

describe('redesign compliance self-test', () => {
  const hostile = [
    ['style attribute', '<div style={{ color: "red" }} />'],
    ['<style element', 'const x = <style>.a{}</style>;'],
    ['innerHTML', 'el.innerHTML = value;'],
    ['dangerouslySetInnerHTML', '<p dangerouslySetInnerHTML={{ __html: v }} />'],
    ['localStorage', 'localStorage.setItem("a", "b");'],
    ['sessionStorage', 'sessionStorage.getItem("a");'],
    ['http:// URL', 'const u = "http://evil.example/x";'],
    ['https:// URL', 'fetch("https://evil.example/x");'],
    ['inline on...= attribute', '<button onclick="steal()">x</button>'],
    ['non-relative url()', '.a { background: url(https://evil.example/a.png); }'],
    ['non-relative url()', '.a { background: url("/abs/a.png"); }'],
    ['non-relative url()', '.a { background: url(data:image/png;base64,AAAA); }'],
    ['non-relative url()', '.a { background: url(//evil.example/a.png); }'],
  ];

  it.each(hostile)('flags %s', (rule, sample) => {
    expect(violations(sample)).toContain(rule);
  });

  it('accepts safe code: React handlers, relative url(), fragments, the SVG namespace', () => {
    const safe = [
      '<button onClick={go} onChange={set}>x</button>',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" />',
      '.a { background: url(./a.png); } .b { fill: url(#grad); } .c { src: url("../fonts/a.woff2"); }',
      'const classes = "sy-a"; // note: http://example.com in a comment',
      '/* style="x" and innerHTML only in a comment */ const a = 1;',
    ].join('\n');
    expect(violations(safe)).toEqual([]);
  });

  it('does not let the SVG allowance hide another URL', () => {
    expect(violations('<svg xmlns="http://www.w3.org/2000/svg" a="http://evil.example" />')).toContain(
      'http:// URL',
    );
  });

  it('does not treat a URL inside a string as a comment', () => {
    expect(violations('const u = "https://evil.example";')).toContain('https:// URL');
  });
});
