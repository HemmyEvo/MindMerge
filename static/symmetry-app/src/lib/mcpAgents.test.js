import { getAgentInstructions, MCP_AGENTS } from './mcpAgents';

const URL = 'https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451';

describe('MCP agent instructions', () => {
  test('offers the supported clients and a generic MCP option', () => {
    expect(MCP_AGENTS.map(({ id }) => id)).toEqual([
      'kiro',
      'claude-code',
      'claude-desktop',
      'codex',
      'vscode',
      'other',
    ]);
  });

  test.each(['claude-code', 'claude-desktop', 'codex', 'vscode', 'other'])(
    'provides setup and removal instructions for %s',
    (agentId) => {
      const instructions = getAgentInstructions(agentId, URL);
      expect(instructions.connect.length).toBeGreaterThan(0);
      expect(instructions.disconnect.length).toBeGreaterThan(0);
      expect(instructions.connect.map((step) => step.text).join('\n')).toContain(URL);
    },
  );

  test('provides config removal steps for Kiro and rejects a missing URL', () => {
    expect(
      getAgentInstructions('kiro', URL)
        .disconnect.map((step) => step.text)
        .join(' '),
    ).toContain('mcpServers');
    expect(getAgentInstructions('claude-code', null).connect[1].text).toContain('<appId>');
  });
});
