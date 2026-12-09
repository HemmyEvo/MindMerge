import { isAppId, buildMcpUrl, MCP_TOOLS } from './mcpInfo';

const ID = '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d';

describe('isAppId', () => {
  test('accepts a UUID, any letter case', () => {
    expect(isAppId(ID)).toBe(true);
    expect(isAppId(ID.toUpperCase())).toBe(true);
  });

  test.each([
    ['empty string', ''],
    ['placeholder', '<appId>'],
    ['unset constant', 'undefined'],
    ['too short', '0a1b2c3d-4e5f-6a7b-8c9d'],
    ['non-hex characters', 'zzzzzzzz-4e5f-6a7b-8c9d-0e1f2a3b4c5d'],
    ['extra suffix', `${ID}/x`],
    ['leading space', ` ${ID}`],
    ['undefined', undefined],
    ['null', null],
    ['number', 42],
  ])('rejects %s', (_label, value) => {
    expect(isAppId(value)).toBe(false);
  });
});

describe('buildMcpUrl', () => {
  test('returns the exact MCP URL for a valid ID', () => {
    expect(buildMcpUrl(ID)).toBe(`https://mcp.atlassian.com/forge/${ID}`);
  });

  test('returns null for an invalid ID', () => {
    expect(buildMcpUrl('<appId>')).toBeNull();
    expect(buildMcpUrl(undefined)).toBeNull();
  });
});

describe('MCP_TOOLS', () => {
  test('lists the five tools in order', () => {
    expect(MCP_TOOLS.map((t) => t.name)).toEqual([
      'get_open_questions',
      'submit_answer',
      'get_agreed_examples',
      'report_tests',
      'get_test_check',
    ]);
  });

  test('marks all five implemented tools as active on the server', () => {
    expect(MCP_TOOLS.map((t) => t.active)).toEqual([true, true, true, true, true]);
  });

  test('every tool has a one-line purpose', () => {
    for (const tool of MCP_TOOLS) {
      expect(typeof tool.purpose).toBe('string');
      expect(tool.purpose.length).toBeGreaterThan(0);
      expect(tool.purpose).not.toMatch(/\n/);
    }
  });
});
