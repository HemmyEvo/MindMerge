/**
 * Example tests for the small guide and tour libraries.
 * Validates: Requirements 8.4, 8.11, 10.4, 10.12, 10.14, 10.15, 10.16, 10.26, 10.27, 11.3
 */
import { KIRO_GUIDE_STEPS, isLocalAssetPath } from './kiroGuide';
import { BEATS } from './walkthroughPhases';
import { validateSteps } from './tourEngine';
import { buildMcpUrl, buildConfigSnippet } from './mcpUrl';
import { evaluateBuild } from './buildBudget';
import { mcpGate } from './mcpGate';
import { copyToClipboard } from './clipboard';

// eslint-disable-next-line import/no-commonjs
const script = require('../../../../scripts/generate-kiro-guide-images.js');

const UUID = '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d';

describe('step lists', () => {
  test('both lists pass validateSteps', () => {
    expect(validateSteps(KIRO_GUIDE_STEPS)).toEqual([]);
    expect(validateSteps(BEATS)).toEqual([]);
  });

  test('seven walkthrough steps in order with text and alt text', () => {
    expect(KIRO_GUIDE_STEPS.map((s) => s.title)).toEqual([
      'Turn on the Symmetry tools',
      'Copy the MCP server URL',
      'Open the MCP settings in Kiro',
      'Add the server',
      'Sign in and approve',
      'Check the five tools',
      'Try a tool',
    ]);
    KIRO_GUIDE_STEPS.forEach((s) => {
      expect(s.instructions.length).toBeGreaterThan(0);
      expect(s.image.alt.length).toBeGreaterThan(0);
    });
    expect(KIRO_GUIDE_STEPS.map((s) => Boolean(s.doneWhenConnected))).toEqual([
      false, false, false, false, true, true, true,
    ]);
  });

  test('image file names equal GUIDE_FILES and are local paths', () => {
    expect(KIRO_GUIDE_STEPS.map((s) => s.image.file)).toEqual(script.GUIDE_FILES);
    KIRO_GUIDE_STEPS.forEach((s) => {
      expect(isLocalAssetPath(`./kiro-guide/${s.image.file}`)).toBe(true);
    });
  });

  test('the walkthrough has 20 beats with unique ids (details in walkthroughPhases.test.js)', () => {
    expect(BEATS).toHaveLength(20);
    expect(new Set(BEATS.map((s) => s.id)).size).toBe(20);
  });
});

describe('isLocalAssetPath', () => {
  test.each([
    ['', false],
    ['https://x.test/a.svg', false],
    ['data:image/svg+xml,abc', false],
    ['//cdn.test/a.svg', false],
    ['./kiro-guide/../a.svg', false],
    ['./kiro-guide/a.svg', true],
  ])('%s -> %s', (value, expected) => {
    expect(isLocalAssetPath(value)).toBe(expected);
  });
  test('non-string is false', () => {
    expect(isLocalAssetPath(null)).toBe(false);
  });
});

describe('mcpUrl', () => {
  test('matches the image script output', () => {
    const url = buildMcpUrl(UUID);
    expect(url).toBe(script.buildMcpUrl(UUID));
    expect(buildConfigSnippet(url)).toBe(script.buildConfigSnippet(url));
  });
  test('invalid id gives null', () => {
    expect(buildMcpUrl('')).toBeNull();
    expect(buildMcpUrl('nope')).toBeNull();
    expect(buildConfigSnippet(null)).toBeNull();
  });
});

describe('evaluateBuild', () => {
  test('accepts the limits and rejects above them', () => {
    expect(evaluateBuild({ fileCount: 250, totalBytes: 78643200, missingImages: [] }).ok).toBe(true);
    expect(evaluateBuild({ fileCount: 251, totalBytes: 1, missingImages: [] }).ok).toBe(false);
    expect(evaluateBuild({ fileCount: 1, totalBytes: 78643201, missingImages: [] }).ok).toBe(false);
    const r = evaluateBuild({ fileCount: 1, totalBytes: 1, missingImages: ['a.svg'] });
    expect(r.ok).toBe(false);
    expect(r.problems).toHaveLength(1);
  });
});

describe('mcpGate', () => {
  test('only connected allows AI', () => {
    expect(mcpGate('connected').aiAllowed).toBe(true);
    ['loading', 'not-connected', 'error', 'x', undefined].forEach((s) => {
      expect(mcpGate(s).aiAllowed).toBe(false);
    });
    expect(mcpGate('not-connected').showConnectionsButton).toBe(true);
  });
});

describe('copyToClipboard', () => {
  afterEach(() => {
    delete global.navigator;
    delete global.document;
  });

  test('uses the async clipboard API', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    global.navigator = { clipboard: { writeText } };
    await expect(copyToClipboard('abc')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('abc');
  });

  test('falls back to execCommand when the API rejects', async () => {
    global.navigator = { clipboard: { writeText: jest.fn().mockRejectedValue(new Error('blocked')) } };
    const area = { setAttribute() {}, select() {}, parentNode: null };
    global.document = {
      createElement: () => area,
      body: { appendChild: jest.fn() },
      execCommand: jest.fn().mockReturnValue(true),
    };
    await expect(copyToClipboard('abc')).resolves.toBe(true);
    expect(global.document.execCommand).toHaveBeenCalledWith('copy');
  });

  test('resolves false when nothing works', async () => {
    global.navigator = {};
    global.document = undefined;
    await expect(copyToClipboard('abc')).resolves.toBe(false);
  });
});
