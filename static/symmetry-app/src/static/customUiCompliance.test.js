/**
 * Static guard for the Global Page Custom UI (R-GP-3.11, R-GP-19.3).
 *
 * The Custom UI app runs in a browser iframe, so it must not reach server code,
 * call Jira directly, load anything from an outside origin, or inject raw HTML.
 * This test reads the source files as TEXT. It never runs app code.
 *
 * Checks (numbers match design.md, "Testing Strategy"):
 *   1. Imports: only react, react-dom/client, @forge/bridge, and files inside
 *      static/symmetry-app/src/. The one exception is shared/helpers.js, which
 *      may import the allow-listed pure helper files in src/frontend/.
 *   2. @forge/bridge: only { invoke, view, router } as named imports, and
 *      `invoke` only inside api/client.js.
 *   3. No direct network or storage APIs (requestJira, fetch(, localStorage ...).
 *   4. No raw HTML injection, eval, JSX style=, <style>, or inline script.
 *   5. No external URL (outside a short host allow-list), no external
 *      src/href in index.html, no external @import or external url() in CSS.
 *   6. No hardcoded site, cloud ID, account ID, or dev-only name.
 *   7. Every resolver named in api/resolvers.js is defined in
 *      src/resolvers/index.js and is not a dev resolver. Skipped only while
 *      api/resolvers.js does not exist (task 3.3 adds it).
 *   8. The self-test at the bottom proves each rule catches a violation.
 *
 * Scanned: index.html, and every .js, .jsx and .css file under
 * static/symmetry-app/src/ EXCEPT *.test.js files (this file contains
 * forbidden words on purpose, as samples). Comments are stripped first so
 * words in comments never fail the test.
 *
 * Style follows src/dev/noDevInAdapters.test.js: pure scanners with the text
 * passed in, so they can be self-tested with in-memory samples.
 */
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Paths and constants
// ---------------------------------------------------------------------------

const APP_DIR = path.resolve(__dirname, '..', '..'); // static/symmetry-app
const SRC_DIR = path.join(APP_DIR, 'src');
const ROOT = path.resolve(APP_DIR, '..', '..'); // repository root
const FRONTEND_DIR = path.join(ROOT, 'src', 'frontend');
const SERVER_RESOLVERS_FILE = path.join(ROOT, 'src', 'resolvers', 'index.js');

const HELPERS_FILE = path.join(SRC_DIR, 'shared', 'helpers.js');
const CLIENT_FILE = path.join(SRC_DIR, 'api', 'client.js');
const API_RESOLVERS_FILE = path.join(SRC_DIR, 'api', 'resolvers.js');

// Must match the allow-list in shared/helpers.test.js and design.md.
const BARREL_ALLOW_LIST = [
  'pickView',
  'errorHelpers',
  'constants',
  'roundStateReducer',
  'answerFormHelpers',
  'approveHelpers',
  'approveExamplesHelpers',
  'agreedExamplesHelpers',
  'generatingHelpers',
  'playerInviteHelpers',
  'questionEditHelpers',
  'questionReviewHelpers',
  'resolutionHelpers',
  'resolveHelpers',
  'revealHelpers',
  'revealPageHelpers',
  'testCheckHelpers',
  'waitingHelpers',
];

// Packages the app may import. Anything else needs an owner decision.
// Owner decision 9 (global-page-ui): bundled Inter and JetBrains Mono fonts, SIL OFL 1.1, served from the same origin.
// Only these two exact specifiers are allowed. Check 1 compares the whole string, so any other
// @fontsource package, another file in the same package, or any other CSS package still fails.
const ALLOWED_PACKAGES = [
  'react',
  'react-dom/client',
  '@forge/bridge',
  '@fontsource-variable/inter/wght.css',
  '@fontsource-variable/jetbrains-mono/wght.css',
  // Owner decision 10 (global-page-ui): lucide-react icons. ISC licence, inline SVG React
  // components, no network access. Named imports only (see checkLucide) so the bundler can
  // tree-shake to the icons we use. Subpaths such as 'lucide-react/dynamic' stay disallowed.
  'lucide-react',
];
// The only names the app may take from @forge/bridge.
const ALLOWED_BRIDGE_NAMES = ['invoke', 'view', 'router'];
// Hosts that may appear in links or text.
// Official documentation hosts used by the MCP client setup guides.
const ALLOWED_HOSTS = [
  'developer.atlassian.com',
  'support.atlassian.com',
  'mcp.atlassian.com',
  'kiro.dev',
  'code.claude.com',
  'support.claude.com',
  'developers.openai.com',
  'code.visualstudio.com',
  'modelcontextprotocol.io',
];
// Dev-only names (R-GP-1.6). Matched as plain text, so devToolsPanel is caught too.
const DEV_NAMES = [
  'devTools',
  'devAddSimulatedPlayers',
  'devSimulateAnswers',
  'devAnswerAs',
  'SYMMETRY_DEV_TOOLS',
];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Path relative to static/symmetry-app, with forward slashes, for messages. */
function relName(file) {
  return path.relative(APP_DIR, file).split(path.sep).join('/');
}

/** Builds one violation message. The "[check N]" tag lets tests assert on it. */
function violation(file, check, message) {
  return `${relName(file)} [check ${check}] ${message}`;
}

/** Removes block and line comments (URLs like https:// are kept). */
function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // `//` after ':' or a quote is part of a URL or string, not a comment.
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

function stripCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

function stripHtmlComments(source) {
  return source.replace(/<!--[\s\S]*?-->/g, '');
}

/** Every module specifier a JS file imports, re-exports, requires, or imports dynamically. */
function moduleSpecifiers(code) {
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g, // import x from 'a' / export { x } from 'a'
    /\bimport\s*['"]([^'"]+)['"]/g, // import 'a'
    /\bimport\s*\(\s*['"]([^'"]+)['"]/g, // import('a')
    /\brequire\s*\(\s*['"]([^'"]+)['"]/g, // require('a')
  ];
  const found = [];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) found.push(match[1]);
  }
  return found;
}

// ---------------------------------------------------------------------------
// Check 1: imports
// ---------------------------------------------------------------------------

function checkImports(file, code) {
  const out = [];
  for (const spec of moduleSpecifiers(code)) {
    if (spec.startsWith('.')) {
      const target = path.resolve(path.dirname(file), spec);
      if (file === HELPERS_FILE) {
        // The barrel may import only allow-listed pure helpers from src/frontend/.
        const name = path.basename(target).replace(/\.jsx?$/, '');
        const ok = path.dirname(target) === FRONTEND_DIR && BARREL_ALLOW_LIST.includes(name);
        if (!ok) out.push(violation(file, 1, `barrel imports a file that is not allow-listed: ${spec}`));
      } else {
        // Every other file may only import files inside static/symmetry-app/src/.
        const rel = path.relative(SRC_DIR, target);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
          out.push(violation(file, 1, `imports outside the app folder (go through shared/helpers.js): ${spec}`));
        }
      }
    } else if (!ALLOWED_PACKAGES.includes(spec)) {
      out.push(violation(file, 1, `imports a package that is not allowed: ${spec}`));
    }
  }
  return out;
}

// lucide-react must be imported with named imports only: import { Home } from 'lucide-react'.
// A namespace or default import would pull in the whole icon set. Reported as check 1.
const LUCIDE_IMPORT = /import\s+([^'"]*?)\s*from\s*['"]lucide-react['"]\s*;?/g;

function checkLucide(file, code) {
  const out = [];
  for (const match of code.matchAll(LUCIDE_IMPORT)) {
    const clause = match[1].trim();
    if (!(clause.startsWith('{') && clause.endsWith('}'))) {
      out.push(violation(file, 1, `lucide-react must use named imports only, found: import ${clause}`));
    }
  }
  // Side-effect import, re-export, require, or dynamic import: forms we cannot verify.
  const rest = code.replace(LUCIDE_IMPORT, '');
  if (/['"]lucide-react['"]/.test(rest)) {
    out.push(violation(file, 1, "lucide-react used in an unsupported form (use `import { ... } from 'lucide-react'`)"));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Check 2: @forge/bridge usage
// ---------------------------------------------------------------------------

// Matches the plain form: import <clause> from '@forge/bridge'
const BRIDGE_IMPORT = /import\s+([^'"]*?)\s*from\s*['"]@forge\/bridge['"]\s*;?/g;

function checkBridge(file, code) {
  const out = [];
  for (const match of code.matchAll(BRIDGE_IMPORT)) {
    const clause = match[1].trim();
    if (!(clause.startsWith('{') && clause.endsWith('}'))) {
      out.push(violation(file, 2, `@forge/bridge must use named imports only, found: import ${clause}`));
      continue;
    }
    const names = clause
      .slice(1, -1)
      .split(',')
      .map((part) => part.trim().split(/\s+as\s+/)[0])
      .filter(Boolean);
    for (const name of names) {
      if (!ALLOWED_BRIDGE_NAMES.includes(name)) {
        out.push(violation(file, 2, `@forge/bridge import not allowed: ${name} (allowed: invoke, view, router)`));
      } else if (name === 'invoke' && file !== CLIENT_FILE) {
        out.push(violation(file, 2, 'invoke may only be imported in api/client.js'));
      }
    }
  }
  // Anything left that still names the bridge is a form we cannot verify
  // (side-effect import, re-export, require, dynamic import).
  const rest = code.replace(BRIDGE_IMPORT, '');
  if (/['"]@forge\/bridge['"]/.test(rest)) {
    out.push(violation(file, 2, "@forge/bridge used in an unsupported form (use `import { ... } from '@forge/bridge'`)"));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Checks 3 and 4: forbidden APIs and unsafe DOM (JS and JSX only)
// ---------------------------------------------------------------------------

const FORBIDDEN_APIS = [
  ['requestJira', /\brequestJira\b/],
  ['requestConfluence', /\brequestConfluence\b/],
  ['requestRemote', /\brequestRemote\b/],
  ['invokeRemote', /\binvokeRemote\b/],
  ['fetch(', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['document.cookie', /\bdocument\s*\.\s*cookie\b/],
];

// The walkthrough saves its step in the browser's localStorage (R-GP-10.6, 10.8).
// Exactly one file may name it: the hook that hands it to the guarded store in
// lib/tourProgress.js. Every other file stays under the full rule.
const LOCAL_STORAGE_ALLOWED_FILE = 'src/hooks/useTourEngine.js';

function forbiddenApisFor(file) {
  if (relName(file) !== LOCAL_STORAGE_ALLOWED_FILE) return FORBIDDEN_APIS;
  return FORBIDDEN_APIS.filter(([label]) => label !== 'localStorage');
}

const UNSAFE_DOM = [
  ['dangerouslySetInnerHTML', /\bdangerouslySetInnerHTML\b/],
  ['innerHTML/outerHTML', /\b(?:inner|outer)HTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['eval(', /\beval\s*\(/],
  ['new Function', /\bnew\s+Function\b/],
  ['document.write', /\bdocument\s*\.\s*write(?:ln)?\b/],
  // JSX attribute: whitespace, then style= directly followed by { " or '.
  // `const style = {}` has a space before `=` and is not matched.
  ['JSX style attribute', /\sstyle=[{"']/],
  ['<style> tag', /<style\b/i],
  ['element.style assignment', /\.style\s*(?:\.|=(?!=))/],
  ['setAttribute("style")', /setAttribute\s*\(\s*['"]style['"]/],
];

function checkPatterns(file, code, table, check) {
  return table
    .filter(([, pattern]) => pattern.test(code))
    .map(([label]) => violation(file, check, `forbidden: ${label}`));
}

// ---------------------------------------------------------------------------
// Checks 5 and 6: URLs, hardcoded site/account, dev names (all file types)
// ---------------------------------------------------------------------------

function checkUrls(file, code) {
  const out = [];
  // Absolute URLs. The host stops at / : ? # or a quote, so ports are ignored.
  for (const match of code.matchAll(/\b(?:https?|wss?|ftp):\/\/([^\s/"'`)<>\\:?#,;]+)/gi)) {
    const host = match[1].toLowerCase();
    if (!ALLOWED_HOSTS.includes(host)) out.push(violation(file, 5, `external URL host not allowed: ${host}`));
  }
  // Protocol-relative URL in a string, like "//cdn.example.com/a.js".
  for (const match of code.matchAll(/['"`(]\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi)) {
    const host = match[1].toLowerCase();
    if (!ALLOWED_HOSTS.includes(host)) out.push(violation(file, 5, `external URL host not allowed: ${host}`));
  }
  return out;
}

const HARDCODED = [
  ['.atlassian.net site URL', /\.atlassian\.net\b/i],
  ['ari:cloud identifier', /ari:cloud/i],
  // Old style account ID: 123456:uuid
  [
    'account ID',
    /\b\d{5,6}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  ],
  // New style account ID: 24 hex characters (needs a digit and a letter, so plain words never match).
  ['account ID', /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{24}\b/],
  ...DEV_NAMES.map((name) => [`dev-only name ${name}`, new RegExp(name)]),
];

function checkHardcoded(file, code) {
  return HARDCODED.filter(([, pattern]) => pattern.test(code)).map(([label]) =>
    violation(file, 6, `forbidden: ${label}`)
  );
}

// ---------------------------------------------------------------------------
// Scanners per file type (pure: take the text, return violation strings)
// ---------------------------------------------------------------------------

function scanJs(file, source) {
  const code = stripJsComments(source);
  return [
    ...checkImports(file, code),
    ...checkLucide(file, code),
    ...checkBridge(file, code),
    ...checkPatterns(file, code, forbiddenApisFor(file), 3),
    ...checkPatterns(file, code, UNSAFE_DOM, 4),
    ...checkUrls(file, code),
    ...checkHardcoded(file, code),
  ];
}

function scanHtml(file, source) {
  const code = stripHtmlComments(source);
  const out = [];
  if (/<style\b/i.test(code)) out.push(violation(file, 4, 'forbidden: <style> element'));
  if (/\sstyle\s*=/i.test(code)) out.push(violation(file, 4, 'forbidden: style attribute'));
  // A <script> tag with no src attribute is an inline script.
  if (/<script\b(?![^>]*\bsrc\s*=)/i.test(code)) out.push(violation(file, 4, 'forbidden: inline <script>'));
  // src/href/action/poster/srcset/data values must be local paths: no scheme, no //host.
  for (const match of code.matchAll(/\b(?:src|href|action|poster|srcset|data)\s*=\s*["']([^"']*)["']/gi)) {
    if (/^\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(match[1])) {
      out.push(violation(file, 5, `external or non-local reference in HTML: ${match[1]}`));
    }
  }
  return [...out, ...checkUrls(file, code), ...checkHardcoded(file, code)];
}

// Note on CSS imports: Tailwind's local package import is allowed only in tailwind.css.
// The font package's CSS lives in node_modules and is NOT scanned here
// (listSourceFiles skips node_modules). Its @font-face rules use relative url() paths to
// font files. Vite copies those files into build/ and keeps them as files, because
// vite.config.mjs sets assetsInlineLimit: 0 (no data: URLs) and base: './' (relative paths),
// so after the build the fonts are same-origin. Only the one allow-listed import above reaches it.
function scanCss(file, source) {
  let code = stripCssComments(source);
  const out = [];
  const tailwindStylesheet = path.join(SRC_DIR, 'styles', 'tailwind.css');
  if (file === tailwindStylesheet) {
    code = code.replace(/^\s*@import\s+["']tailwindcss["'];/i, '');
  }
  if (/@import\b/i.test(code)) out.push(violation(file, 5, 'forbidden: @import'));
  if (/url\(\s*['"]?\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(code)) {
    out.push(violation(file, 5, 'forbidden: external or data: url()'));
  }
  return [...out, ...checkUrls(file, code), ...checkHardcoded(file, code)];
}

function scanFile(file, source) {
  if (/\.html$/.test(file)) return scanHtml(file, source);
  if (/\.css$/.test(file)) return scanCss(file, source);
  if (/\.jsx?$/.test(file)) return scanJs(file, source);
  return [];
}

// ---------------------------------------------------------------------------
// Check 7: resolver names
// ---------------------------------------------------------------------------

function parseDefinedResolvers(source) {
  return [...source.matchAll(/resolver\.define\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

/**
 * All resolver names the server defines. index.js registers the test check and
 * bug check resolvers in a loop, so their names are read from the definition
 * objects in testCheckResolvers.js and bugCheckResolvers.js as well.
 */
function readDefinedResolverNames() {
  const names = new Set(parseDefinedResolvers(fs.readFileSync(SERVER_RESOLVERS_FILE, 'utf8')));
  const dir = path.dirname(SERVER_RESOLVERS_FILE);
  ['testCheckResolvers.js', 'bugCheckResolvers.js'].forEach((file) => {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) return;
    const block = /ResolverDefinitions\s*=\s*\{([^}]*)\}/.exec(fs.readFileSync(full, 'utf8'));
    if (block) {
      block[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((n) => names.add(n));
    }
  });
  return [...names];
}

/** Names passed to callResolver('name', ...). `nonLiteral` counts calls we cannot verify. */
function parseCalledResolvers(source) {
  const code = stripJsComments(source);
  const names = [...code.matchAll(/\bcallResolver\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const total = (code.match(/\bcallResolver\s*\(/g) || []).length;
  return { names, nonLiteral: total - names.length };
}

const isDevResolver = (name) => DEV_NAMES.includes(name) || /^dev[A-Z]/.test(name);

function findResolverViolations({ called, nonLiteral, defined }) {
  const out = [];
  for (const name of new Set(called)) {
    if (isDevResolver(name)) out.push(`api/resolvers.js [check 7] calls a dev resolver: ${name}`);
    else if (!defined.includes(name)) out.push(`api/resolvers.js [check 7] calls an undefined resolver: ${name}`);
  }
  if (nonLiteral > 0) {
    out.push(`api/resolvers.js [check 7] ${nonLiteral} callResolver call(s) do not use a string literal name`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// File discovery
// ---------------------------------------------------------------------------

/** Recursively lists .js/.jsx/.css files, skipping node_modules, build, and *.test.js. */
function listSourceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'build') out.push(...listSourceFiles(full));
    } else if (/\.(jsx?|css)$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const scannedFiles = [path.join(APP_DIR, 'index.html'), ...listSourceFiles(SRC_DIR)];

// ---------------------------------------------------------------------------
// Tests on the real files
// ---------------------------------------------------------------------------

describe('Global Page Custom UI static compliance (R-GP-3.11, R-GP-19.3)', () => {
  test('scans index.html and the app source, but no test files', () => {
    const names = scannedFiles.map(relName);
    expect(names).toContain('index.html');
    expect(names).toContain('src/main.jsx');
    expect(names).toContain('src/App.jsx');
    expect(names).toContain('src/shared/helpers.js');
    expect(names.filter((n) => /\.test\.jsx?$/.test(n))).toEqual([]);
    expect(names).not.toContain('src/static/customUiCompliance.test.js');
  });

  test('checks 1 to 6: no file breaks an import, API, DOM, URL, or hardcoding rule', () => {
    const violations = scannedFiles.flatMap((file) => scanFile(file, fs.readFileSync(file, 'utf8')));
    expect(violations).toEqual([]);
  });

  test('check 7 setup: the server resolvers file defines resolvers and dev ones are known', () => {
    const defined = parseDefinedResolvers(fs.readFileSync(SERVER_RESOLVERS_FILE, 'utf8'));
    expect(defined).toContain('getRoundState');
    expect(defined).toContain('startRound');
    // The dev resolvers exist on the server, which is why the UI must never name them.
    expect(defined.filter(isDevResolver).sort()).toEqual(
      ['devAddSimulatedPlayers', 'devAnswerAs', 'devSimulateAnswers'].sort()
    );
  });

  // api/resolvers.js is created in task 3.3. Until then this check is skipped, not failed.
  // Task 3.3 adds a test that the file exists, so it cannot stay skipped.
  const resolversFileExists = fs.existsSync(API_RESOLVERS_FILE);
  (resolversFileExists ? test : test.skip)(
    'check 7: api/resolvers.js names only resolvers defined on the server, and no dev resolver',
    () => {
      const defined = readDefinedResolverNames();
      const { names, nonLiteral } = parseCalledResolvers(fs.readFileSync(API_RESOLVERS_FILE, 'utf8'));
      expect(names.length).toBeGreaterThan(0);
      expect(findResolverViolations({ called: names, nonLiteral, defined })).toEqual([]);
    }
  );
});

// ---------------------------------------------------------------------------
// Check 8: self-test with in-memory samples
// ---------------------------------------------------------------------------

describe('scanner self-test (in-memory samples)', () => {
  const viewFile = (name) => path.join(SRC_DIR, 'views', name);
  /** Sorted unique check numbers found in a list of violations. */
  const checksOf = (violations) =>
    [...new Set(violations.map((v) => Number(v.match(/\[check (\d+)\]/)[1])))].sort((a, b) => a - b);
  const jsChecks = (source, file = viewFile('X.jsx')) => checksOf(scanJs(file, source));

  test('main.jsx style code is clean (view from @forge/bridge is allowed)', () => {
    const sample = [
      "import React from 'react';",
      "import { createRoot } from 'react-dom/client';",
      "import { view } from '@forge/bridge';",
      "import '@fontsource-variable/inter/wght.css';",
      "import '@fontsource-variable/jetbrains-mono/wght.css';",
      "import './styles/base.css';",
      "import App from './App.jsx';",
      '// invoke, fetch( and localStorage in a comment are ignored',
      'try { view.theme.enable(); } catch (error) { console.warn("x"); }',
      "createRoot(document.getElementById('root')).render(<App />);",
    ].join('\n');
    expect(scanJs(path.join(SRC_DIR, 'main.jsx'), sample)).toEqual([]);
  });

  describe('check 1: imports', () => {
    test('flags server code, other packages, and @forge packages other than bridge', () => {
      expect(jsChecks("import s from '../../../../src/services/roundService';")).toContain(1);
      expect(jsChecks("import api from '@forge/api';")).toContain(1);
      expect(jsChecks("import _ from 'lodash';")).toContain(1);
      expect(jsChecks("const x = require('../../../../src/resolvers');")).toContain(1);
    });

    test('flags a direct import of src/frontend outside the barrel', () => {
      expect(jsChecks("import { pickView } from '../../../../src/frontend/pickView';")).toContain(1);
    });

    test('the barrel may import allow-listed helpers but not other src/frontend files', () => {
      const ok = "export { pickView } from '../../../../src/frontend/pickView';";
      const bad = "export { callResolver } from '../../../../src/frontend/callResolver';";
      expect(scanJs(HELPERS_FILE, ok)).toEqual([]);
      expect(checksOf(scanJs(HELPERS_FILE, bad))).toContain(1);
    });

    test('allows exactly the bundled Inter and JetBrains Mono font CSS (owner decision 9)', () => {
      expect(jsChecks("import '@fontsource-variable/inter/wght.css';")).toEqual([]);
      expect(jsChecks("import '@fontsource-variable/jetbrains-mono/wght.css';")).toEqual([]);
    });

    test('rejects the old Bricolage font, a different @fontsource package or font file, and other CSS packages', () => {
      expect(jsChecks("import '@fontsource-variable/bricolage-grotesque/wght.css';")).toContain(1);
      expect(jsChecks("import '@fontsource-variable/roboto/wght.css';")).toContain(1);
      expect(jsChecks("import '@fontsource/inter';")).toContain(1);
      expect(jsChecks("import '@fontsource-variable/inter';")).toContain(1);
      expect(jsChecks("import '@fontsource-variable/inter/index.css';")).toContain(1);
      expect(jsChecks("import 'normalize.css';")).toContain(1);
    });

    test('allows named lucide-react imports (owner decision 10)', () => {
      expect(jsChecks("import { Home } from 'lucide-react';")).toEqual([]);
      expect(jsChecks("import { Home, Check as Tick } from 'lucide-react';")).toEqual([]);
    });

    test('an unlisted package and lucide-react subpaths still fail', () => {
      expect(jsChecks("import { Home } from 'react-icons';")).toContain(1);
      expect(jsChecks("import { Home } from 'lucide-react/dynamic';")).toContain(1);
      expect(jsChecks("import { Home } from 'lucide';")).toContain(1);
    });

    test('rejects namespace, default, side-effect, and require forms of lucide-react', () => {
      expect(jsChecks("import * as Icons from 'lucide-react';")).toContain(1);
      expect(jsChecks("import Icons from 'lucide-react';")).toContain(1);
      expect(jsChecks("import 'lucide-react';")).toContain(1);
      expect(jsChecks("export { Home } from 'lucide-react';")).toContain(1);
      expect(jsChecks("const i = require('lucide-react');")).toContain(1);
    });

    test('lucide icon code in our own source is clean; xmlns URLs inside node_modules are not scanned', () => {
      const sample = "import { Home } from 'lucide-react';\nconst x = <Home size={16} aria-hidden />;";
      expect(jsChecks(sample)).toEqual([]);
      expect(listSourceFiles(SRC_DIR).some((f) => f.includes('node_modules'))).toBe(false);
    });

    test('allows react, react-dom/client, and files inside the app', () => {
      const ok = "import React from 'react';\nimport A from './A.jsx';\nimport h from '../shared/helpers';";
      expect(jsChecks(ok)).toEqual([]);
    });
  });

  describe('check 2: @forge/bridge', () => {
    test('invoke is allowed only in api/client.js', () => {
      const sample = "import { invoke } from '@forge/bridge';";
      expect(jsChecks(sample)).toContain(2);
      expect(scanJs(CLIENT_FILE, sample)).toEqual([]);
    });

    test('allows view and router, including renamed imports', () => {
      expect(jsChecks("import { view, router } from '@forge/bridge';")).toEqual([]);
      expect(jsChecks("import { view as v } from '@forge/bridge';")).toEqual([]);
    });

    test('flags other bridge names, default, namespace, and unverifiable forms', () => {
      expect(jsChecks("import { requestJira } from '@forge/bridge';")).toContain(2);
      expect(jsChecks("import { view, showFlag } from '@forge/bridge';")).toContain(2);
      expect(jsChecks("import bridge from '@forge/bridge';")).toContain(2);
      expect(jsChecks("import * as bridge from '@forge/bridge';")).toContain(2);
      expect(jsChecks("import '@forge/bridge';")).toContain(2);
      expect(jsChecks("export { view } from '@forge/bridge';")).toContain(2);
      expect(jsChecks("const b = require('@forge/bridge');")).toContain(2);
    });
  });

  describe('check 3: forbidden APIs', () => {
    test.each([
      'requestJira("/x")',
      'requestConfluence("/x")',
      'requestRemote("k")',
      'invokeRemote("k")',
      'fetch("/x")',
      'window.fetch ("/x")',
      'new XMLHttpRequest()',
      'new WebSocket("x")',
      'new EventSource("x")',
      'navigator.sendBeacon("x")',
      'localStorage.setItem("a", "b")',
      'sessionStorage.getItem("a")',
      'document.cookie = "a=b"',
    ])('flags %s', (sample) => {
      expect(jsChecks(sample)).toContain(3);
    });

    test('ignores the same words in comments', () => {
      expect(jsChecks('// requestJira and fetch( here\n/* localStorage */ const a = 1;')).toEqual([]);
    });
  });

  describe('check 4: unsafe DOM and styles', () => {
    test.each([
      '<div dangerouslySetInnerHTML={{ __html: x }} />',
      'el.innerHTML = x;',
      'el.insertAdjacentHTML("beforeend", x);',
      'eval("1")',
      'const f = new Function("return 1");',
      'document.write("x");',
      '<div style={{ color: "red" }} />',
      "<div style='color:red' />",
      'const css = "<style>a{}</style>";',
      'el.style.color = "red";',
      'el.setAttribute("style", "a:b");',
    ])('flags %s', (sample) => {
      expect(jsChecks(sample)).toContain(4);
    });

    test('does not flag a variable named style or a className', () => {
      expect(jsChecks('const style = { a: 1 };\nconst x = <div className="sy-card" />;')).toEqual([]);
    });

    test('flags style, <style>, and inline script in index.html, but not a module script with src', () => {
      const html = path.join(APP_DIR, 'index.html');
      expect(checksOf(scanHtml(html, '<style>a{}</style>'))).toContain(4);
      expect(checksOf(scanHtml(html, '<div style="color:red"></div>'))).toContain(4);
      expect(checksOf(scanHtml(html, '<script>alert(1)</script>'))).toContain(4);
      expect(scanHtml(html, '<script type="module" src="/src/main.jsx"></script><noscript>x</noscript>')).toEqual([]);
    });
  });

  describe('check 5: external URLs', () => {
    test('flags a host that is not allow-listed, including template and protocol-relative hosts', () => {
      expect(jsChecks('const u = "https://evil.example.com/a.js";')).toContain(5);
      expect(jsChecks('const u = "http://developer.atlassian.com.evil.io/";')).toContain(5);
      expect(jsChecks('const u = `https://${host}/x`;')).toContain(5);
      expect(jsChecks('const u = "//cdn.example.com/a.js";')).toContain(5);
    });

    test('allows the documented Atlassian hosts, with or without a path or port', () => {
      expect(jsChecks('const a = "https://developer.atlassian.com/platform/forge/";')).toEqual([]);
      expect(jsChecks('const b = `https://mcp.atlassian.com/forge/${appId}`;')).toEqual([]);
      expect(jsChecks('const c = "https://support.atlassian.com:443/x";')).toEqual([]);
    });

    test('a URL in a comment is ignored', () => {
      expect(jsChecks('// see https://evil.example.com\nconst a = 1;')).toEqual([]);
    });

    test('index.html: flags external or non-local src and href, allows local paths', () => {
      const html = path.join(APP_DIR, 'index.html');
      expect(checksOf(scanHtml(html, '<script src="https://cdn.example.com/a.js"></script>'))).toContain(5);
      expect(checksOf(scanHtml(html, '<link rel="stylesheet" href="//cdn.example.com/a.css">'))).toContain(5);
      expect(checksOf(scanHtml(html, '<img src="data:image/png;base64,AAAA">'))).toContain(5);
      expect(scanHtml(html, '<script type="module" src="/src/main.jsx"></script>')).toEqual([]);
      expect(scanHtml(html, '<link rel="icon" href="./icon.svg">')).toEqual([]);
    });

    test('CSS: flags @import and external or data: url()', () => {
      const css = path.join(SRC_DIR, 'styles', 'x.css');
      expect(checksOf(scanCss(css, '@import "other.css";'))).toContain(5);
      const tailwindCss = path.join(SRC_DIR, 'styles', 'tailwind.css');
      expect(scanCss(tailwindCss, '@import "tailwindcss";\n@theme inline {}')).toEqual([]);
      expect(checksOf(scanCss(tailwindCss, '@import "tailwindcss";\n@import "other.css";'))).toContain(5);
      expect(checksOf(scanCss(css, 'a { background: url(https://cdn.example.com/a.png); }'))).toContain(5);
      expect(checksOf(scanCss(css, 'a { background: url("data:image/png;base64,AAAA"); }'))).toContain(5);
      expect(scanCss(css, '/* url(https://x.com) */ a { color: var(--ds-text, #172b4d); }')).toEqual([]);
    });
  });

  describe('check 6: hardcoded site, account, and dev names', () => {
    test.each([
      'const site = "acme.atlassian.net";',
      'const id = "ari:cloud:jira::site/abc";',
      'const a = "712020:0f1e2d3c-1234-4abc-8def-0123456789ab";',
      'const a = "5b10ac8d82e05b22cc7d4ef5";',
      'invoke("devAddSimulatedPlayers")',
      'invoke("devSimulateAnswers")',
      'invoke("devAnswerAs")',
      'const on = SYMMETRY_DEV_TOOLS;',
      'import { x } from "./devToolsPanel";',
    ])('flags %s', (sample) => {
      expect(jsChecks(sample)).toContain(6);
    });

    test('does not flag colors, short hex, or ordinary words', () => {
      expect(jsChecks('const c = "#172b4d"; const w = "deadbeefdeadbeefdeadbeef";')).toEqual([]);
    });
  });

  describe('check 7: resolver names', () => {
    const defined = ['getRoundState', 'startRound', 'devAnswerAs'];

    test('passes defined, non-dev names', () => {
      expect(findResolverViolations({ called: ['getRoundState', 'startRound'], nonLiteral: 0, defined })).toEqual([]);
    });

    test('flags an undefined name, a dev name (even if defined), and a non-literal call', () => {
      expect(findResolverViolations({ called: ['nope'], nonLiteral: 0, defined })).toHaveLength(1);
      expect(findResolverViolations({ called: ['devAnswerAs'], nonLiteral: 0, defined })).toHaveLength(1);
      expect(findResolverViolations({ called: [], nonLiteral: 1, defined })).toHaveLength(1);
    });

    test('parsers read names from source text', () => {
      expect(parseDefinedResolvers("resolver.define('a', f);\nresolver.define(\"b\", g);")).toEqual(['a', 'b']);
      const parsed = parseCalledResolvers(
        "callResolver('x', {});\n// callResolver('ignored')\ncallResolver(name, {});"
      );
      expect(parsed.names).toEqual(['x']);
      expect(parsed.nonLiteral).toBe(1);
    });
  });

  test('check 8: a file with one violation per class reports every class', () => {
    const all = scanJs(
      viewFile('Bad.jsx'),
      [
        "import s from '../../../../src/services/s';",
        "import { requestJira } from '@forge/bridge';",
        'fetch("/x");',
        'el.innerHTML = x;',
        'const u = "https://evil.example.com";',
        'const site = "acme.atlassian.net";',
      ].join('\n')
    );
    expect(checksOf(all)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

// ---------------------------------------------------------------------------
// global-page-improvements (task 17.1): text scans, committed images, build budget
// ---------------------------------------------------------------------------
// Same style as above: the source is read as TEXT (comments stripped first) and never run.

const VIEWS_DIR = path.join(SRC_DIR, 'views');
const COMPONENTS_DIR = path.join(SRC_DIR, 'components');
const BUILD_DIR = path.join(APP_DIR, 'build');
const GUIDE_PUBLIC_DIR = path.join(APP_DIR, 'public', 'kiro-guide');
const MANIFEST_FILE = path.join(ROOT, 'manifest.yml');

// The three page views and the capability whose REQUIRED_RESOLVERS list covers each of them.
const CHECK_PAGES = [
  { file: path.join(VIEWS_DIR, 'TestCheckView.jsx'), capability: 'testCheck' },
  { file: path.join(VIEWS_DIR, 'BugCheckView.jsx'), capability: 'bugCheck' },
  { file: path.join(VIEWS_DIR, 'JudgeView.jsx'), capability: 'judgeMode' },
];

// Files that make up the tour engine and the Help tour. None may call the backend.
const TOUR_FILES = [
  path.join(COMPONENTS_DIR, 'TourCard.jsx'),
  path.join(COMPONENTS_DIR, 'TourEngine.jsx'),
  path.join(SRC_DIR, 'hooks', 'useTourEngine.js'),
  path.join(SRC_DIR, 'lib', 'tourEngine.js'),
  path.join(SRC_DIR, 'lib', 'tourProgress.js'),
];

// Files of the demo walkthrough (R-GP-15.8, 15.16): the host, the guide, the
// hooks, the pure libraries and every demo scene. They show made-up data only.
const WALKTHROUGH_FILES = [
  path.join(COMPONENTS_DIR, 'WalkthroughHost.jsx'),
  path.join(COMPONENTS_DIR, 'GuideAvatar.jsx'),
  path.join(SRC_DIR, 'hooks', 'useWalkthrough.js'),
  path.join(SRC_DIR, 'hooks', 'useTyping.js'),
  path.join(SRC_DIR, 'hooks', 'useSpeech.js'),
  path.join(SRC_DIR, 'lib', 'walkthroughPhases.js'),
  path.join(SRC_DIR, 'lib', 'typing.js'),
  path.join(SRC_DIR, 'lib', 'speechVoice.js'),
  path.join(SRC_DIR, 'styles', 'Walkthrough.css'),
  ...fs.readdirSync(path.join(COMPONENTS_DIR, 'demo')).map((name) => path.join(COMPONENTS_DIR, 'demo', name)),
];

const readCode = (file) => stripJsComments(fs.readFileSync(file, 'utf8'));

/** Names a file imports from api/resolvers.js (the only file that names backend resolvers). */
function namesImportedFromResolvers(code) {
  const names = [];
  for (const match of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.\.\/api\/resolvers(?:\.js)?['"]/g)) {
    match[1]
      .split(',')
      .map((part) => part.trim().split(/\s+as\s+/)[0])
      .filter(Boolean)
      .forEach((name) => names.push(name));
  }
  return names;
}

/** True when the file imports anything from api/resolvers, in any form. */
function importsApiResolvers(code) {
  return moduleSpecifiers(code).some((spec) => /(^|\/)api\/resolvers(\.js)?$/.test(spec));
}

/** Text of one top-level `function Name(...) { ... }`, up to the closing brace at column 0. */
function functionBody(code, name) {
  const start = code.search(new RegExp(`^(?:export\\s+default\\s+)?function\\s+${name}\\b`, 'm'));
  if (start < 0) return null;
  const end = code.indexOf('\n}', start);
  return end < 0 ? code.slice(start) : code.slice(start, end + 2);
}

/** Violations of the placeholder-text rule for one page source. */
function findPlaceholderText(code) {
  const out = [];
  if (/\bSoon\b/.test(code)) out.push('Soon');
  if (/coming soon/i.test(code)) out.push('Coming soon');
  if (/Example, not real data/i.test(code)) out.push('Example, not real data');
  return out;
}

/** Sorted unique check numbers of the violations scanJs finds in a sample. */
function checkNumbersOf(source) {
  const found = scanJs(path.join(VIEWS_DIR, 'X.jsx'), source);
  return [...new Set(found.map((v) => Number(v.match(/\[check (\d+)\]/)[1])))];
}

describe('global-page-improvements compliance (task 17.1)', () => {
  test('the three check pages name only resolvers from their REQUIRED_RESOLVERS list (R-5.4)', () => {
    const { REQUIRED_RESOLVERS } = require('../lib/capabilities');
    CHECK_PAGES.forEach(({ file, capability }) => {
      const used = namesImportedFromResolvers(readCode(file));
      expect(used.length).toBeGreaterThan(0);
      const outside = used.filter((name) => !REQUIRED_RESOLVERS[capability].includes(name));
      expect({ page: relName(file), outside }).toEqual({ page: relName(file), outside: [] });
    });
  });

  test('missingResolvers is empty for the resolvers the real pages use, against the real server (R-5.5)', () => {
    const { CAPABILITIES, missingResolvers } = require('../lib/capabilities');
    const defined = readDefinedResolverNames();
    const usedByCapability = {};
    CHECK_PAGES.forEach(({ file, capability }) => {
      usedByCapability[capability] = namesImportedFromResolvers(readCode(file));
    });
    expect(missingResolvers(CAPABILITIES, usedByCapability, defined)).toEqual([]);
  });

  test('the three check pages have no "Soon", "Coming soon" or "Example, not real data" text (R-5.6)', () => {
    CHECK_PAGES.forEach(({ file }) => {
      expect({ page: relName(file), found: findPlaceholderText(readCode(file)) }).toEqual({
        page: relName(file),
        found: [],
      });
    });
  });

  test('no ChecksScreen anywhere in the app source (R-1.10, R-2.9)', () => {
    const offenders = scannedFiles.filter((file) => /ChecksScreen/.test(readCode(file))).map(relName);
    expect(offenders).toEqual([]);
  });

  test('StartRoundView.jsx has no <input and no FindByKey (R-6.1)', () => {
    const code = readCode(path.join(VIEWS_DIR, 'StartRoundView.jsx'));
    expect(/<input\b/.test(code)).toBe(false);
    expect(/FindByKey/.test(code)).toBe(false);
  });

  test('the tour files import nothing from api/resolvers (R-11.14)', () => {
    TOUR_FILES.forEach((file) => {
      expect(fs.existsSync(file)).toBe(true);
      expect({ file: relName(file), imports: importsApiResolvers(readCode(file)) }).toEqual({
        file: relName(file),
        imports: false,
      });
    });
  });

  test('the demo walkthrough files exist and import nothing from api/resolvers (R-15.8)', () => {
    expect(WALKTHROUGH_FILES.length).toBeGreaterThan(10);
    WALKTHROUGH_FILES.filter((file) => /\.jsx?$/.test(file)).forEach((file) => {
      expect(fs.existsSync(file)).toBe(true);
      expect({ file: relName(file), imports: importsApiResolvers(readCode(file)) }).toEqual({
        file: relName(file),
        imports: false,
      });
    });
  });

  test('the demo walkthrough has no inline style, no storage, no network call and no bridge import (R-15.8, 15.16)', () => {
    const banned = [
      ['JSX style attribute', /\sstyle=[{"']/],
      ['element.style', /\.style\s*(?:\.|=(?!=))/],
      ['localStorage', /\blocalStorage\b/],
      ['sessionStorage', /\bsessionStorage\b/],
      ['fetch', /\bfetch\s*\(/],
      ['@forge/bridge', /@forge\/bridge/],
      ['url()', /\burl\s*\(/],
      ['http link', /https?:\/\//],
    ];
    WALKTHROUGH_FILES.forEach((file) => {
      const raw = fs.readFileSync(file, 'utf8');
      const code = file.endsWith('.css') ? stripCssComments(raw) : stripJsComments(raw);
      const found = banned.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
      expect({ file: relName(file), found }).toEqual({ file: relName(file), found: [] });
    });
  });

  test('the walkthrough CSS animates only inside the no-preference media query (R-15.16)', () => {
    const css = stripCssComments(fs.readFileSync(path.join(SRC_DIR, 'styles', 'Walkthrough.css'), 'utf8'));
    // Remove the no-preference block (it ends at the first line holding only "}" at column 0).
    const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/, '');
    expect(/animation\s*:/.test(outside.replace(/@keyframes[\s\S]*$/, ''))).toBe(false);
    expect(/transition\s*:/.test(outside)).toBe(false);
  });

  test('the old highlight tour is gone and the Help page uses the walkthrough (R-15.17)', () => {
    ['components/TourHost.jsx', 'hooks/useTour.jsx', 'lib/tourSteps.js'].forEach((name) => {
      expect({ name, exists: fs.existsSync(path.join(SRC_DIR, name)) }).toEqual({ name, exists: false });
    });
    const help = readCode(path.join(VIEWS_DIR, 'HelpView.jsx'));
    expect(help).toContain('Start the guided walkthrough');
    expect(help).toContain('WalkthroughHost');
    // The Kiro walkthrough keeps the inline Tour_Engine.
    expect(readCode(path.join(COMPONENTS_DIR, 'KiroGuide.jsx'))).toContain('TourEngine');
  });

  test('RouteEffects.jsx has no "smooth" scrolling (R-12.5)', () => {
    expect(/smooth/i.test(readCode(path.join(COMPONENTS_DIR, 'RouteEffects.jsx')))).toBe(false);
  });

  test('round cards in RoundsView.jsx and HomeView.jsx have no Start button (R-13.12)', () => {
    const cards = [
      { file: path.join(VIEWS_DIR, 'RoundsView.jsx'), name: 'RoundCard' },
      { file: path.join(VIEWS_DIR, 'HomeView.jsx'), name: 'RecentRow' },
    ];
    cards.forEach(({ file, name }) => {
      const body = functionBody(readCode(file), name);
      expect({ card: name, found: body !== null }).toEqual({ card: name, found: true });
      expect({ card: name, hasStart: /Start/.test(body) || /navigate\(\s*['"]start['"]/.test(body) }).toEqual({
        card: name,
        hasStart: false,
      });
    });
  });

  describe('scan self-test (in-memory samples)', () => {
    test('placeholder text is found, and ordinary words are not', () => {
      expect(findPlaceholderText('<p>Coming soon</p>')).toEqual(['Coming soon']);
      expect(findPlaceholderText('<span>Soon</span> Example, not real data')).toEqual(['Soon', 'Example, not real data']);
      expect(findPlaceholderText('as soon as the PM is ready')).toEqual([]);
    });

    test('resolver imports are parsed, and an api/resolvers import is detected', () => {
      const code = "import { a, b as c } from '../api/resolvers';\nimport x from './x';";
      expect(namesImportedFromResolvers(code)).toEqual(['a', 'b']);
      expect(importsApiResolvers(code)).toBe(true);
      expect(importsApiResolvers("import { useTour } from '../hooks/useTour';")).toBe(false);
    });

    test('functionBody returns only the named function', () => {
      const code = 'function A() {\n  return 1;\n}\n\nfunction B() {\n  return "Start";\n}\n';
      expect(functionBody(code, 'A')).not.toMatch(/Start/);
      expect(functionBody(code, 'B')).toMatch(/Start/);
      expect(functionBody(code, 'C')).toBeNull();
    });

    test('official MCP documentation hosts are allowed and lookalike hosts are not', () => {
      expect(checkNumbersOf('const u = "https://kiro.dev/docs/mcp/";')).toEqual([]);
      expect(checkNumbersOf('const u = "https://kiro.dev.evil.io/";')).toContain(5);
      expect(checkNumbersOf('const u = "https://code.claude.com/docs/en/mcp";')).toEqual([]);
      expect(checkNumbersOf('const u = "https://code.visualstudio.com/docs/agent-customization/mcp-servers";')).toEqual(
        [],
      );
    });
  });
});

describe('Kiro guide images and build budget (task 17.1)', () => {
  const script = require(path.join(ROOT, 'scripts', 'generate-kiro-guide-images.js'));
  const { KIRO_GUIDE_STEPS } = require('../lib/kiroGuide');
  const { evaluateBuild } = require('../lib/buildBudget');
  const expectedFiles = KIRO_GUIDE_STEPS.map((step) => step.image.file);

  test('the expected file names equal the script GUIDE_FILES', () => {
    expect(expectedFiles).toEqual(script.GUIDE_FILES);
    expect(expectedFiles).toHaveLength(7);
  });

  test('committed images are current: the seven files equal the script output byte for byte (R-10.24)', () => {
    const uuid = script.parseAppId(fs.readFileSync(MANIFEST_FILE, 'utf8'));
    const mcpUrl = script.buildMcpUrl(uuid);
    const rendered = script.renderAll({ mcpUrl, configText: script.buildConfigSnippet(mcpUrl) });
    expect(rendered).toHaveLength(7);
    const stale = rendered
      .filter(({ file, content }) => {
        const target = path.join(GUIDE_PUBLIC_DIR, file);
        return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content, 'utf8'));
      })
      .map(({ file }) => file);
    // On failure the list names the files to regenerate with "npm run guide:images".
    expect(stale).toEqual([]);
  });

  test('public/kiro-guide holds exactly the seven expected files (R-10.26)', () => {
    expect(fs.readdirSync(GUIDE_PUBLIC_DIR).sort()).toEqual([...expectedFiles].sort());
  });

  /** Counts every file under a folder and adds up their sizes. */
  function measureFolder(dir) {
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const inner = measureFolder(full);
        fileCount += inner.fileCount;
        totalBytes += inner.totalBytes;
      } else {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
    return { fileCount, totalBytes };
  }

  const buildExists = fs.existsSync(BUILD_DIR);
  if (!buildExists) {
    // Skipped, not failed, so a plain jest run on a fresh checkout passes. Run "npm run build:ui" first to enable it.
    console.warn(
      'build budget test skipped: static/symmetry-app/build does not exist. Run "npm run build:ui" and run jest again.'
    );
  }
  (buildExists ? test : test.skip)(
    'the build folder stays within the file and size budget and holds every guide image (R-10.26, R-10.27)',
    () => {
      const { fileCount, totalBytes } = measureFolder(BUILD_DIR);
      const guideDir = path.join(BUILD_DIR, 'kiro-guide');
      const present = fs.existsSync(guideDir) ? fs.readdirSync(guideDir) : [];
      const missingImages = expectedFiles.filter((file) => !present.includes(file));
      const result = evaluateBuild({ fileCount, totalBytes, missingImages });
      expect(result.problems).toEqual([]);
      expect(result.ok).toBe(true);
    }
  );
});
