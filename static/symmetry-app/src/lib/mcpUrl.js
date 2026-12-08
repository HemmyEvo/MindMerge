// Builds the MCP server URL and the Kiro config text for the walkthrough.
// Pure functions. The output must match scripts/generate-kiro-guide-images.js,
// because the illustrations show the same URL and JSON that the page copies.
import { isAppId } from './mcpInfo';

const MCP_BASE_URL = 'https://mcp.atlassian.com/forge/';

/**
 * Public MCP endpoint for an app id (a UUID).
 * The id is lower-cased like the script does. Returns null for an invalid or
 * empty id, so the page can hide the copy buttons instead of copying a bad URL.
 */
export function buildMcpUrl(appId) {
  return isAppId(appId) ? `${MCP_BASE_URL}${appId.toLowerCase()}` : null;
}

/**
 * The mcp.json text for Kiro. JSON.stringify escapes the URL correctly.
 * Returns null when there is no URL.
 */
export function buildConfigSnippet(url) {
  if (typeof url !== 'string' || url === '') return null;
  return JSON.stringify({ mcpServers: { mindmerge: { url } } }, null, 2);
}