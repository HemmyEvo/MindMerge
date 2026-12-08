'use strict';

/*
 * Generator for the seven Kiro walkthrough illustrations.
 *
 * What it does:
 *   - Reads the app id from manifest.yml (the only file it reads).
 *   - Builds the public MCP URL and the JSON config text from that id.
 *   - Renders seven standalone SVG files into
 *     static/symmetry-app/public/kiro-guide/ (resolved from this file's location,
 *     so it works from any working directory).
 *
 * Why SVG written by code: a real desktop capture of Kiro cannot be automated.
 * These are simple generic windows, and each one carries an "Illustration" badge.
 *
 * Rules the output follows:
 *   - Deterministic: the output depends only on the two strings passed to
 *     renderAll (URL and config text). No clock, no random values, no host data.
 *   - Safe markup: every interpolated string goes through escapeXml. Only
 *     shapes and text are used (no embedded code, no external references).
 *   - Integer coordinates and a fixed colour palette.
 *
 * Usage:
 *   node scripts/generate-kiro-guide-images.js          write the seven files
 *   node scripts/generate-kiro-guide-images.js --check  compare only, exit 1 if any differs
 */

const fs = require('node:fs');
const path = require('node:path');

// The seven fixed file names, in step order.
const GUIDE_FILES = Object.freeze([
  'step-1-enable-tools.svg',
  'step-2-copy-url.svg',
  'step-3-open-mcp-settings.svg',
  'step-4-add-server.svg',
  'step-5-sign-in.svg',
  'step-6-check-tools.svg',
  'step-7-try-tool.svg',
]);

const MANIFEST_PATH = path.resolve(__dirname, '..', 'manifest.yml');
const OUT_DIR = path.resolve(__dirname, '..', 'static', 'symmetry-app', 'public', 'kiro-guide');

// Own light palette. The files are standalone, so they cannot use the app theme.
const C = Object.freeze({
  bg: '#F4F5F7',
  window: '#FFFFFF',
  titlebar: '#EBECF0',
  border: '#8993A4',
  text: '#172B4D',
  muted: '#44546F',
  accent: '#0C66E4',
  onAccent: '#FFFFFF',
  ok: '#1F845A',
  highlight: '#CFE1FD',
  code: '#F1F2F4',
});

const SANS = 'system-ui, sans-serif';
const MONO = 'ui-monospace, monospace';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The five tools exposed by the Mindmerge MCP server.
const TOOL_NAMES = Object.freeze([
  'get_open_questions',
  'submit_answer',
  'get_agreed_examples',
  'report_tests',
  'get_test_check',
]);

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Reads the app id line of manifest.yml and returns the lower-case UUID.
 * Only a well-formed UUID is accepted, so nothing else from the manifest can
 * ever reach an illustration.
 */
function parseAppId(manifestText) {
  if (typeof manifestText !== 'string') {
    throw new Error('manifest text must be a string');
  }
  const match = /^\s*id:\s*ari:cloud:ecosystem::app\/(\S+?)\s*$/m.exec(manifestText);
  if (!match) {
    throw new Error('manifest.yml has no app id line (ari:cloud:ecosystem::app/<uuid>)');
  }
  const uuid = match[1].toLowerCase();
  if (!UUID_PATTERN.test(uuid)) {
    throw new Error('the app id in manifest.yml is not a 36-character UUID');
  }
  return uuid;
}

/** Public MCP endpoint of a Forge app that has a rovo:mcp module. */
function buildMcpUrl(uuid) {
  return `https://mcp.atlassian.com/forge/${uuid}`;
}

/** The mcp.json text for Kiro. JSON.stringify escapes the URL correctly. */
function buildConfigSnippet(url) {
  return JSON.stringify({ mcpServers: { mindmerge: { url } } }, null, 2);
}

/**
 * Escapes text for XML and removes characters that XML 1.0 forbids
 * (control characters other than tab, line feed and carriage return).
 */
function escapeXml(value) {
  return String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Deterministic word wrap by character count (no font measuring).
 * Words longer than maxChars are cut into chunks. Returns an array of lines.
 */
function wrapText(text, maxChars) {
  const limit = Math.max(1, Math.floor(Number(maxChars)) || 1);
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    let rest = word;
    while (rest.length > limit) {
      if (current) {
        lines.push(current);
        current = '';
      }
      lines.push(rest.slice(0, limit));
      rest = rest.slice(limit);
    }
    if (!rest) continue;
    if (!current) {
      current = rest;
    } else if (current.length + 1 + rest.length <= limit) {
      current += ` ${rest}`;
    } else {
      lines.push(current);
      current = rest;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ---------------------------------------------------------------------------
// Drawing helpers. Each returns a string of SVG shapes.
// ---------------------------------------------------------------------------

/** Text element. Every string is escaped here, so scenes never write raw text. */
function t(x, y, str, opts = {}) {
  const size = opts.size || 18;
  const fill = opts.fill || C.text;
  const family = opts.mono ? MONO : SANS;
  const weight = opts.bold ? ' font-weight="700"' : '';
  const anchor = opts.anchor ? ` text-anchor="${escapeXml(opts.anchor)}"` : '';
  const space = opts.preserve ? ' xml:space="preserve"' : '';
  return (
    `<text x="${x}" y="${y}" font-family="${escapeXml(family)}" font-size="${size}"` +
    `${weight}${anchor}${space} fill="${escapeXml(fill)}">${escapeXml(str)}</text>`
  );
}

function rect(x, y, w, h, fill, opts = {}) {
  const rx = opts.rx ? ` rx="${opts.rx}"` : '';
  const stroke = opts.stroke ? ` stroke="${escapeXml(opts.stroke)}" stroke-width="2"` : '';
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx} fill="${escapeXml(fill)}"${stroke}/>`;
}

/** A generic window: border, title bar with three dots and a caption. */
function windowFrame(x, y, w, h, caption) {
  return [
    rect(x, y, w, h, C.window, { rx: 8, stroke: C.border }),
    rect(x + 1, y + 1, w - 2, 36, C.titlebar, { rx: 7 }),
    `<circle cx="${x + 22}" cy="${y + 19}" r="6" fill="${C.border}"/>`,
    `<circle cx="${x + 42}" cy="${y + 19}" r="6" fill="${C.border}"/>`,
    `<circle cx="${x + 62}" cy="${y + 19}" r="6" fill="${C.border}"/>`,
    t(x + 84, y + 25, caption, { size: 16, fill: C.muted }),
  ].join('\n');
}

/** A filled button with centred text. */
function button(x, y, w, h, label) {
  return [
    rect(x, y, w, h, C.accent, { rx: 6 }),
    t(x + Math.floor(w / 2), y + Math.floor(h / 2) + 6, label, {
      size: 18,
      bold: true,
      fill: C.onAccent,
      anchor: 'middle',
    }),
  ].join('\n');
}

/** An "on" toggle switch. */
function toggleOn(x, y) {
  return [
    rect(x, y, 48, 26, C.ok, { rx: 13 }),
    `<circle cx="${x + 35}" cy="${y + 13}" r="10" fill="${C.window}"/>`,
  ].join('\n');
}

/** Step label shown above every window, so the picture reads on its own. */
function stepLabel(n, title) {
  return t(40, 40, `Step ${n} of 7: ${title}`, { size: 22, bold: true });
}

// ---------------------------------------------------------------------------
// Common frame
// ---------------------------------------------------------------------------

/**
 * Wraps a scene in the shared frame: svg root with namespace and viewBox,
 * accessible title and desc, background and the "Illustration" badge.
 */
function renderSvg({ title, desc, body }) {
  return (
    [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540" ' +
        'role="img" aria-labelledby="svg-title svg-desc">',
      `<title id="svg-title">${escapeXml(title)}</title>`,
      `<desc id="svg-desc">${escapeXml(desc)}</desc>`,
      rect(0, 0, 960, 540, C.bg),
      body,
      rect(820, 12, 124, 30, C.window, { rx: 15, stroke: C.border }),
      t(882, 33, 'Illustration', { size: 16, bold: true, fill: C.muted, anchor: 'middle' }),
      '</svg>',
    ].join('\n') + '\n'
  );
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

function scene1() {
  const rows = TOOL_NAMES.map((name, i) => {
    const y = 210 + i * 52;
    return [
      toggleOn(100, y),
      t(168, y + 20, name, { mono: true, size: 18 }),
      t(840, y + 20, 'On', { size: 16, fill: C.ok, bold: true, anchor: 'end' }),
    ].join('\n');
  });
  return {
    title: 'Turn on the Mindmerge tools',
    desc: 'An admin page lists the five Mindmerge tools, each with its switch turned on.',
    body: [
      stepLabel(1, 'Turn on the Mindmerge tools'),
      windowFrame(60, 70, 840, 440, 'Atlassian Administration'),
      t(100, 135, 'Apps, Sites, Connected apps, Mindmerge, View app details', { size: 18, fill: C.muted }),
      rect(100, 155, 760, 2, C.titlebar),
      t(100, 190, 'Tools', { size: 22, bold: true }),
      ...rows,
    ].join('\n'),
  };
}

function scene2(mcpUrl) {
  return {
    title: 'Copy the MCP server URL',
    desc: 'A card shows the MCP server URL in a box with a Copy URL button below it.',
    body: [
      stepLabel(2, 'Copy the MCP server URL'),
      windowFrame(60, 70, 840, 440, 'Mindmerge, Connections'),
      t(100, 150, 'MCP server URL', { size: 22, bold: true }),
      rect(100, 180, 760, 60, C.code, { rx: 6, stroke: C.border }),
      t(120, 217, mcpUrl, { mono: true, size: 16, preserve: true }),
      button(100, 270, 150, 46, 'Copy URL'),
      t(100, 360, 'Use this URL in Kiro in the next steps.', { size: 18, fill: C.muted }),
    ].join('\n'),
  };
}

function scene3() {
  return {
    title: 'Open the MCP settings in Kiro',
    desc: 'A command palette is filtered by Kiro and the user MCP config command is highlighted.',
    body: [
      stepLabel(3, 'Open the MCP settings in Kiro'),
      windowFrame(60, 70, 840, 440, 'Code editor'),
      rect(160, 130, 640, 56, C.window, { rx: 6, stroke: C.accent }),
      t(180, 165, '> Kiro: Open', { mono: true, size: 18 }),
      rect(160, 200, 640, 44, C.highlight, { rx: 4 }),
      t(180, 229, 'Kiro: Open user MCP config (JSON)', { size: 18, bold: true }),
      rect(160, 250, 640, 44, C.window, { rx: 4 }),
      t(180, 279, 'Kiro: Open workspace MCP config (JSON)', { size: 18 }),
      t(160, 350, 'Open the command palette with Ctrl+Shift+P or Cmd+Shift+P.', {
        size: 18,
        fill: C.muted,
      }),
      t(160, 382, 'User config applies to all projects. Workspace config applies to one project.', {
        size: 18,
        fill: C.muted,
      }),
    ].join('\n'),
  };
}

function scene4(configText) {
  // Show at most 12 lines so a long text can never run out of the window.
  const lines = String(configText).split('\n').slice(0, 12);
  const codeLines = lines.map((line, i) => {
    const y = 170 + i * 24;
    return [
      t(100, y, String(i + 1), { mono: true, size: 14, fill: C.muted, anchor: 'end' }),
      t(116, y, line, { mono: true, size: 14, preserve: true }),
    ].join('\n');
  });
  return {
    title: 'Add the server',
    desc: 'An editor shows mcp.json with a mindmerge entry that has the server URL.',
    body: [
      stepLabel(4, 'Add the server'),
      windowFrame(60, 70, 840, 440, 'Code editor'),
      rect(61, 108, 150, 32, C.code),
      t(76, 130, 'mcp.json', { size: 16 }),
      ...codeLines,
      t(100, 480, 'Save the file. Kiro reconnects by itself.', { size: 18, fill: C.muted }),
    ].join('\n'),
  };
}

function scene5() {
  return {
    title: 'Sign in and approve',
    desc: 'A browser window asks to choose a site and shows an Approve access button.',
    body: [
      stepLabel(5, 'Sign in and approve'),
      windowFrame(60, 70, 840, 440, 'Browser'),
      rect(100, 122, 760, 36, C.code, { rx: 18 }),
      t(124, 146, 'Atlassian sign-in', { size: 16, fill: C.muted }),
      rect(240, 190, 480, 280, C.window, { rx: 8, stroke: C.border }),
      t(480, 232, 'Approve access', { size: 24, bold: true, anchor: 'middle' }),
      t(264, 276, 'Choose a site', { size: 18, fill: C.muted }),
      rect(264, 290, 432, 44, C.highlight, { rx: 6, stroke: C.accent }),
      t(284, 318, 'Your Jira site', { size: 18 }),
      t(264, 372, 'Mindmerge asks to use your Atlassian access.', { size: 16, fill: C.muted }),
      button(264, 400, 160, 46, 'Approve'),
      rect(440, 400, 120, 46, C.window, { rx: 6, stroke: C.border }),
      t(500, 430, 'Cancel', { size: 18, anchor: 'middle' }),
    ].join('\n'),
  };
}

function scene6() {
  const rows = TOOL_NAMES.map((name, i) => t(140, 270 + i * 34, name, { mono: true, size: 18 }));
  return {
    title: 'Check the five tools',
    desc: 'The MCP servers panel shows mindmerge as connected with its five tool names.',
    body: [
      stepLabel(6, 'Check the five tools'),
      windowFrame(60, 70, 840, 440, 'Kiro panel'),
      t(100, 135, 'MCP servers', { size: 22, bold: true }),
      rect(100, 160, 760, 60, C.code, { rx: 6, stroke: C.border }),
      t(124, 197, 'mindmerge', { mono: true, size: 18, bold: true }),
      rect(700, 175, 140, 30, C.ok, { rx: 15 }),
      t(770, 196, 'Connected', { size: 16, bold: true, fill: C.onAccent, anchor: 'middle' }),
      t(100, 252, 'Tools', { size: 18, fill: C.muted }),
      ...rows,
    ].join('\n'),
  };
}

function scene7() {
  const ask = 'Call get_open_questions for PROJ-123.';
  const reply = wrapText('No round has started for PROJ-123 yet, so there are no open questions.', 46);
  const replyLines = reply.map((line, i) => t(130, 300 + i * 26, line, { size: 18 }));
  return {
    title: 'Try a tool',
    desc: 'A chat shows a request to call get_open_questions and a short reply from Kiro.',
    body: [
      stepLabel(7, 'Try a tool'),
      windowFrame(60, 70, 840, 440, 'Kiro chat'),
      rect(420, 130, 440, 56, C.accent, { rx: 10 }),
      t(440, 164, ask, { size: 18, fill: C.onAccent }),
      rect(100, 220, 560, 40 + reply.length * 26 + 20, C.code, { rx: 10, stroke: C.border }),
      t(130, 250, 'Kiro', { size: 16, bold: true, fill: C.muted }),
      ...replyLines,
      t(100, 470, 'Any reply, even "no round yet", shows the connection works.', {
        size: 18,
        fill: C.muted,
      }),
    ].join('\n'),
  };
}

/**
 * Renders all seven illustrations without touching the disk.
 * Takes plain strings so tests can pass any value.
 * Returns [{ file, content }] in the fixed order of GUIDE_FILES.
 */
function renderAll({ mcpUrl, configText }) {
  if (typeof mcpUrl !== 'string' || typeof configText !== 'string') {
    throw new Error('renderAll needs mcpUrl and configText as strings');
  }
  const scenes = [scene1(), scene2(mcpUrl), scene3(), scene4(configText), scene5(), scene6(), scene7()];
  return scenes.map((scene, i) => ({ file: GUIDE_FILES[i], content: renderSvg(scene) }));
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Reads the manifest, renders everything first, then writes (or compares).
 * Returns { mode, files, stale, exitCode } so callers and tests can inspect it.
 */
function main({ manifestPath = MANIFEST_PATH, outDir = OUT_DIR, check = false } = {}) {
  const uuid = parseAppId(fs.readFileSync(manifestPath, 'utf8'));
  const mcpUrl = buildMcpUrl(uuid);
  // Render all seven before touching any file, so a failure leaves nothing half written.
  const rendered = renderAll({ mcpUrl, configText: buildConfigSnippet(mcpUrl) });

  if (check) {
    const stale = rendered
      .filter(({ file, content }) => {
        const target = path.join(outDir, file);
        return !fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content;
      })
      .map(({ file }) => file);
    if (stale.length > 0) {
      console.error(`Stale or missing guide files: ${stale.join(', ')}`);
      console.error('Run "npm run guide:images" and commit the result.');
    } else {
      console.log('Guide files are up to date.');
    }
    return { mode: 'check', files: GUIDE_FILES.slice(), stale, exitCode: stale.length > 0 ? 1 : 0 };
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const { file, content } of rendered) {
    // Explicit utf8 string write: no byte order mark, "\n" line endings as built.
    fs.writeFileSync(path.join(outDir, file), content, 'utf8');
  }
  console.log(`Wrote ${rendered.length} guide files to ${outDir}`);
  return { mode: 'write', files: GUIDE_FILES.slice(), stale: [], exitCode: 0 };
}

if (require.main === module) {
  try {
    const result = main({ check: process.argv.includes('--check') });
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  parseAppId,
  buildMcpUrl,
  buildConfigSnippet,
  escapeXml,
  wrapText,
  renderSvg,
  renderAll,
  GUIDE_FILES,
  main,
};
