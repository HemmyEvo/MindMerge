/**
 * Tests for the shared helpers barrel (R-GP-19.1, R-GP-3.11).
 *
 * The barrel may only re-export pure files from src/frontend/. These tests
 * read the source text so a later edit cannot quietly pull in @forge/bridge,
 * React, or server code (which would break the Vite bundle).
 */
import fs from 'fs';
import path from 'path';
import * as barrel from './helpers';

const BARREL_PATH = path.join(__dirname, 'helpers.js');
const FRONTEND_DIR = path.resolve(__dirname, '../../../../src/frontend');

// Must match design.md, "Shared helpers (barrel)".
const ALLOW_LIST = [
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

/** Remove block and line comments so words in comments are not scanned. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** Every module specifier a file imports or re-exports (static and dynamic). */
function moduleSpecifiers(source) {
  const code = stripComments(source);
  const found = [];
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g, // import ... from 'x' / export ... from 'x'
    /\bimport\s*['"]([^'"]+)['"]/g, // import 'x'
    /\bimport\s*\(\s*['"]([^'"]+)['"]/g, // import('x')
    /\brequire\s*\(\s*['"]([^'"]+)['"]/g, // require('x')
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(code)) !== null) found.push(m[1]);
  }
  return found;
}

const barrelSource = fs.readFileSync(BARREL_PATH, 'utf8');

describe('shared/helpers barrel', () => {
  test('re-exports names and every exported value is defined', () => {
    const names = Object.keys(barrel);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(barrel[name]).toBeDefined();
    }
  });

  test('exports the names the screens rely on', () => {
    const expected = [
      'pickView',
      'isValidIssueKey',
      'statusLabel',
      'formatRemaining',
      'toDisplayError',
      'roundStateReducer',
      'shouldShowReview',
      'pickRevealPageView',
      'isViewerDone',
      'answerAuthor',
      'roleLabel',
      'buildRows',
      'canRetryComparison',
    ];
    for (const name of expected) {
      expect(typeof barrel[name]).toBe('function');
    }
  });

  test('clashing names are aliased, not silently overwritten', () => {
    // Plain names come from answerFormHelpers and questionEditHelpers.
    expect(typeof barrel.sortQuestions).toBe('function');
    expect(typeof barrel.sortQuestionsForResolution).toBe('function');
    expect(typeof barrel.questionCount).toBe('function');
    expect(typeof barrel.exampleQuestionCount).toBe('function');

    // questionCount counts state.questions; exampleQuestionCount counts distinct question ids in examples.
    expect(barrel.questionCount({ questions: [{}, {}] })).toBe(2);
    expect(barrel.exampleQuestionCount([{ questionId: 'a' }, { questionId: 'a' }, { questionId: 'b' }])).toBe(2);
  });

  test('does not use export * (it would hide name clashes)', () => {
    expect(stripComments(barrelSource)).not.toMatch(/export\s*\*/);
  });

  test('the barrel imports only allow-listed files from src/frontend', () => {
    const specifiers = moduleSpecifiers(barrelSource);
    expect(specifiers.length).toBeGreaterThan(0);

    const reexported = new Set();
    for (const spec of specifiers) {
      const resolved = path.resolve(__dirname, spec);
      expect(path.dirname(resolved)).toBe(FRONTEND_DIR);
      const base = path.basename(resolved);
      expect(ALLOW_LIST).toContain(base);
      reexported.add(base);
    }
    // Every allow-listed file is actually used.
    expect([...reexported].sort()).toEqual([...ALLOW_LIST].sort());
  });

  describe.each(ALLOW_LIST)('allow-listed file %s', (name) => {
    const file = path.join(FRONTEND_DIR, `${name}.js`);

    test('exists', () => {
      expect(fs.existsSync(file)).toBe(true);
    });

    test('imports no @forge/*, react, or path outside src/frontend', () => {
      const specifiers = moduleSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specifiers) {
        expect(spec).not.toMatch(/^@forge\//);
        expect(spec).not.toMatch(/^react(\/|$)/);
        expect(spec).not.toMatch(/^react-dom(\/|$)/);
        // Only same-folder relative imports are allowed.
        expect(spec.startsWith('./')).toBe(true);
        expect(path.dirname(path.resolve(FRONTEND_DIR, spec))).toBe(FRONTEND_DIR);
      }
    });
  });

  test('self-check: the scanner flags forbidden imports', () => {
    const bad = "import { invoke } from '@forge/bridge';\nimport React from 'react';\nconst x = require('../server');";
    expect(moduleSpecifiers(bad)).toEqual(['@forge/bridge', 'react', '../server']);
    // Words in comments are ignored.
    expect(moduleSpecifiers("// import x from '@forge/api'\n/* from 'react' */")).toEqual([]);
  });
});
