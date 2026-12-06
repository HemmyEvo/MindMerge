export const MCP_AGENTS = Object.freeze([
  Object.freeze({ id: 'kiro', name: 'Kiro', docsUrl: 'https://kiro.dev/docs/mcp/configuration/' }),
  Object.freeze({ id: 'claude-code', name: 'Claude Code', docsUrl: 'https://code.claude.com/docs/en/mcp' }),
  Object.freeze({
    id: 'claude-desktop',
    name: 'Claude Desktop',
    docsUrl: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
  }),
  Object.freeze({
    id: 'codex',
    name: 'Codex (CLI / desktop / IDE)',
    docsUrl: 'https://developers.openai.com/codex/mcp/',
  }),
  Object.freeze({
    id: 'vscode',
    name: 'VS Code Copilot',
    docsUrl: 'https://code.visualstudio.com/docs/agent-customization/mcp-servers',
  }),
  Object.freeze({ id: 'other', name: 'Other MCP client', docsUrl: 'https://modelcontextprotocol.io/' }),
]);

const config = (text) => Object.freeze({ text, code: true });

export function getAgentInstructions(agentId, url) {
  const endpoint =
    typeof url === 'string' && url ? url : 'https://mcp.atlassian.com/forge/<appId>';

  switch (agentId) {
    case 'kiro':
      return {
        connect: [],
        disconnect: [
          { text: 'Open Kiro’s user or workspace MCP configuration.' },
          { text: 'Remove the "symmetry" entry from the "mcpServers" object, then save.' },
        ],
      };
    case 'claude-code':
      return {
        connect: [
          { text: 'Run this command in a terminal:' },
          config(`claude mcp add --transport http symmetry "${endpoint}"`),
          { text: 'Complete Atlassian sign-in if prompted. Check the server with claude mcp list.' },
        ],
        disconnect: [
          { text: 'Optional: run this first to revoke OAuth credentials where supported:' },
          config('claude mcp logout symmetry'),
          { text: 'Remove the server configuration:' },
          config('claude mcp remove symmetry'),
        ],
      };
    case 'claude-desktop':
      return {
        connect: [
          { text: 'Open Customize → Connectors, choose Add, then Add custom connector.' },
          { text: 'Enter the Symmetry MCP URL below and continue.' },
          config(endpoint),
          { text: 'Choose OAuth if prompted, add the connector, then connect and sign in.' },
        ],
        disconnect: [
          { text: 'Open Customize → Connectors and find Symmetry.' },
          { text: 'Open its three-dot menu, choose Remove, and confirm.' },
        ],
      };
    case 'codex':
      return {
        connect: [
          { text: 'Add Symmetry as a remote MCP server from a terminal:' },
          config(`codex mcp add symmetry --url "${endpoint}"`),
          { text: 'Complete sign-in if prompted, then restart Codex and check its MCP server list.' },
        ],
        disconnect: [
          { text: 'Remove the server from Codex:' },
          config('codex mcp remove symmetry'),
          {
            text: 'Removing the local entry may not revoke Atlassian authorization. Revoke that separately from your Atlassian account security settings if needed.',
          },
        ],
      };
    case 'vscode':
      return {
        connect: [
          { text: 'In VS Code, run “MCP: Add Server” from the Command Palette.' },
          { text: 'Choose HTTP, paste the Symmetry URL below, and name the server "symmetry".' },
          config(endpoint),
          { text: 'Choose a configuration scope, approve the server, and sign in if prompted.' },
        ],
        disconnect: [
          { text: 'Run “MCP: List Servers” from the Command Palette.' },
          { text: 'Select "symmetry", then choose Stop and Remove Server. If it is configured in mcp.json, remove its entry there.' },
        ],
      };
    default:
      return {
        connect: [
          { text: 'In your MCP client, add a remote Streamable HTTP server named "symmetry".' },
          { text: 'Use this server URL and complete the OAuth sign-in when your client prompts you.' },
          config(endpoint),
        ],
        disconnect: [
          { text: 'In your MCP client’s server settings, remove the "symmetry" server.' },
          {
            text: 'To revoke saved credentials too, use your client’s sign-out option and review your Atlassian account security settings.',
          },
        ],
      };
  }
}
