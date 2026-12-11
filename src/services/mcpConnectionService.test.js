/**
 * Tests for the MCP connection record (global-page-improvements R8.1-8.3).
 */
import { nextConnectionRecord, createMcpConnectionService } from './mcpConnectionService';

const T1 = '2025-01-01T10:00:00.000Z';
const T2 = '2025-01-02T10:00:00.000Z';

function fakeRepo() {
  const store = new Map();
  return {
    getMcpConnection: async (id) => store.get(id) || null,
    saveMcpConnection: async (r) => {
      store.set(r.accountId, r);
      return r;
    },
  };
}

describe('nextConnectionRecord', () => {
  test('creates a record with only accountId, firstCallAt, lastCallAt', () => {
    expect(nextConnectionRecord(null, 'a1', T1)).toEqual({ accountId: 'a1', firstCallAt: T1, lastCallAt: T1 });
  });

  test('keeps firstCallAt and advances lastCallAt', () => {
    const existing = { accountId: 'a1', firstCallAt: T1, lastCallAt: T1 };
    expect(nextConnectionRecord(existing, 'a1', T2)).toEqual({ accountId: 'a1', firstCallAt: T1, lastCallAt: T2 });
  });

  test('lastCallAt never moves back when the clock is earlier', () => {
    const existing = { accountId: 'a1', firstCallAt: T1, lastCallAt: T2 };
    expect(nextConnectionRecord(existing, 'a1', T1).lastCallAt).toBe(T2);
  });

  test('drops any extra fields from the existing record', () => {
    const existing = { accountId: 'a1', firstCallAt: T1, lastCallAt: T1, tool: 'x' };
    expect(Object.keys(nextConnectionRecord(existing, 'a1', T2)).sort()).toEqual(['accountId', 'firstCallAt', 'lastCallAt']);
  });
});

describe('mcpConnectionService', () => {
  test('getStatus is not connected when no record exists', async () => {
    const svc = createMcpConnectionService({ repo: fakeRepo() });
    expect(await svc.getStatus({ accountId: 'a1' })).toEqual({
      connected: false,
      firstCallAt: null,
      lastCallAt: null,
      connectedAgents: [],
    });
    expect(await svc.isConnected('a1')).toBe(false);
  });

  test('recordCall marks the account connected and tracks first/last call', async () => {
    let t = T1;
    const svc = createMcpConnectionService({ repo: fakeRepo(), now: () => t });
    await svc.recordCall({ accountId: 'a1' });
    t = T2;
    await svc.recordCall({ accountId: 'a1' });
    expect(await svc.getStatus({ accountId: 'a1' })).toEqual({
      connected: true,
      firstCallAt: T1,
      lastCallAt: T2,
      connectedAgents: [],
    });
    expect(await svc.isConnected('a1')).toBe(true);
    expect(await svc.isConnected('a2')).toBe(false);
  });

  test('setConnectedAgents stores allowed agent IDs without marking connected until an MCP call occurs', async () => {
    const svc = createMcpConnectionService({ repo: fakeRepo(), now: () => '2026-12-09T12:00:00Z' });
    const res = await svc.setConnectedAgents({
      accountId: 'a1',
      agents: ['kiro', 'claude-code', 'kiro', 'unknown-agent'],
    });
    expect(res.connected).toBe(false);
    expect(res.connectedAgents).toEqual(['kiro', 'claude-code']);

    const status = await svc.getStatus({ accountId: 'a1' });
    expect(status.connected).toBe(false);
    expect(status.connectedAgents).toEqual(['kiro', 'claude-code']);
  });
});
