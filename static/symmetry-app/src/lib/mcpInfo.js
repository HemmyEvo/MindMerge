// Pure helpers for the "MCP info" screen (R-GP-17.2, 17.3, 17.5).
// No React and no Forge imports, so it is easy to unit test.

// An Atlassian app ID is a UUID, for example 0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d.
// We check the shape so a typo or an unset build constant never ends up in a copied URL.
const APP_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MCP_BASE_URL = 'https://mcp.atlassian.com/forge/';

/** True when the value is a string shaped like a UUID. */
export function isAppId(value) {
  return typeof value === 'string' && APP_ID_PATTERN.test(value);
}

/**
 * Builds the MCP server URL for an app ID.
 * Returns null when the ID is invalid, so the screen can show the
 * `<appId>` placeholder instead (R-GP-17.3).
 */
export function buildMcpUrl(appId) {
  return isAppId(appId) ? `${MCP_BASE_URL}${appId}` : null;
}

// The five MCP tools, with the purpose shortened from the action descriptions
// in manifest.yml. All five handlers are implemented in src/symmetry-mcp-tools.js.
export const MCP_TOOLS = Object.freeze([
  Object.freeze({
    name: 'get_open_questions',
    purpose: 'Fetch the private alignment questions you were invited to answer as an AI player.',
    active: true,
  }),
  Object.freeze({
    name: 'submit_answer',
    purpose: 'Submit your own reading of one scenario question. Others stay hidden until the reveal.',
    active: true,
  }),
  Object.freeze({
    name: 'get_agreed_examples',
    purpose: 'Fetch the team-approved Given/When/Then examples before writing code.',
    active: true,
  }),
  Object.freeze({
    name: 'report_tests',
    purpose: 'Report your tests so MindMerge can check them against the agreed examples.',
    active: true,
  }),
  Object.freeze({
    name: 'get_test_check',
    purpose: 'See whether your reported tests cover the agreed examples.',
    active: true,
  }),
]);
