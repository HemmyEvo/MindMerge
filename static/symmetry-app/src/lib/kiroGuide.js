// Data for the "Connect Kiro to Symmetry" walkthrough (seven card steps).
// Data only. The illustration file names match GUIDE_FILES in
// scripts/generate-kiro-guide-images.js, in the same order.

/** Folder of the generated illustrations, relative to the built page. */
export const GUIDE_IMAGE_DIR = './kiro-guide/';

/**
 * True when the value is a local relative path: non-empty, no URL scheme,
 * not starting with "//", and no ".." segment. Used before an image is loaded.
 */
export function isLocalAssetPath(value) {
  if (typeof value !== 'string' || value === '') return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return false;
  if (value.startsWith('//')) return false;
  return !value.split(/[\\/]/).includes('..');
}

export const KIRO_GUIDE_STEPS = Object.freeze([
  Object.freeze({
    id: 'enable-tools',
    kind: 'card',
    title: 'Turn on the Symmetry tools',
    text: 'An admin turns on the five Symmetry tools in Atlassian Administration.',
    instructions: Object.freeze([
      'An admin opens Atlassian Administration, then Apps, Sites, the site, Connected apps, Symmetry and View app details.',
      'Open Tools and turn on the five tools.',
    ]),
    image: Object.freeze({
      file: 'step-1-enable-tools.svg',
      alt: 'Illustration of an admin page that lists the five Symmetry tools, each with its switch turned on.',
    }),
  }),
  Object.freeze({
    id: 'copy-url',
    kind: 'card',
    title: 'Copy the MCP server URL',
    text: 'Copy the server URL of this installation.',
    instructions: Object.freeze([
      'Use the Copy URL button. The URL is https://mcp.atlassian.com/forge/<appId>.',
    ]),
    image: Object.freeze({
      file: 'step-2-copy-url.svg',
      alt: 'Illustration of a card that shows the MCP server URL in a box with a Copy URL button below it.',
    }),
    copy: Object.freeze([Object.freeze({ id: 'url', label: 'Copy URL' })]),
  }),
  Object.freeze({
    id: 'open-mcp-settings',
    kind: 'card',
    title: 'Open the MCP settings in Kiro',
    text: 'Open the Kiro MCP config file from the command palette.',
    instructions: Object.freeze([
      'Open the command palette with Ctrl+Shift+P or Cmd+Shift+P.',
      'Run "Kiro: Open user MCP config (JSON)" for all projects, or "Kiro: Open workspace MCP config (JSON)" for one project.',
    ]),
    image: Object.freeze({
      file: 'step-3-open-mcp-settings.svg',
      alt: 'Illustration of a command palette filtered by Kiro, with the user MCP config command highlighted.',
    }),
  }),
  Object.freeze({
    id: 'add-server',
    kind: 'card',
    title: 'Add the server',
    text: 'Add an entry named symmetry with the server URL, then save.',
    instructions: Object.freeze([
      'Add an entry named "symmetry" with the "url" key. The block below shows the URL of this installation.',
      'Use the Copy config button, paste it into the file and save. Kiro reconnects by itself.',
    ]),
    image: Object.freeze({
      file: 'step-4-add-server.svg',
      alt: 'Illustration of an editor that shows mcp.json with a symmetry entry that has the server URL.',
    }),
    copy: Object.freeze([Object.freeze({ id: 'config', label: 'Copy config' })]),
    code: 'config',
  }),
  Object.freeze({
    id: 'sign-in',
    kind: 'card',
    title: 'Sign in and approve',
    text: 'Kiro opens a browser window. Sign in and approve access.',
    instructions: Object.freeze([
      'Choose the site, sign in with your Atlassian account and approve access.',
      'If Kiro reports a scope error, add "oauthScopes": [] to the entry.',
    ]),
    image: Object.freeze({
      file: 'step-5-sign-in.svg',
      alt: 'Illustration of a browser window that asks to choose a site and shows an Approve button.',
    }),
    doneWhenConnected: true,
  }),
  Object.freeze({
    id: 'check-tools',
    kind: 'card',
    title: 'Check the five tools',
    text: 'The symmetry server should be connected and list five tools.',
    instructions: Object.freeze([
      'In the Kiro panel open the MCP servers tab. The symmetry server should be connected.',
      'It should list get_open_questions, submit_answer, get_agreed_examples, report_tests and get_test_check.',
    ]),
    image: Object.freeze({
      file: 'step-6-check-tools.svg',
      alt: 'Illustration of the MCP servers panel that shows symmetry as connected with its five tool names.',
    }),
    doneWhenConnected: true,
  }),
  Object.freeze({
    id: 'try-tool',
    kind: 'card',
    title: 'Try a tool',
    text: 'Ask Kiro to call a Symmetry tool.',
    instructions: Object.freeze([
      'Ask Kiro: "Call get_open_questions for PROJ-123."',
      'Any reply, even "no round yet", shows the connection works.',
    ]),
    image: Object.freeze({
      file: 'step-7-try-tool.svg',
      alt: 'Illustration of a chat with a request to call get_open_questions and a short reply from Kiro.',
    }),
    doneWhenConnected: true,
  }),
]);
