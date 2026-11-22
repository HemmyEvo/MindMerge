/**
 * MCP connection record (global-page-improvements, D6, Requirements 8.1-8.3).
 *
 * "Connected" means the account has made at least one call to a Symmetry MCP
 * tool. The record stores only { accountId, firstCallAt, lastCallAt }: no
 * tool names, arguments or results, so nothing private can leak through it.
 *
 * The repository is injected so tests can pass a fake. The default resolves
 * the repository on each call, so tests can swap it with setRepository().
 */
import { getRepository } from '../storage/repository';

/** Returns the later of two ISO timestamps (ISO strings sort lexically). */
function laterOf(a, b) {
  return String(a) >= String(b) ? a : b;
}

/**
 * Pure: builds the next record from the existing one (or null).
 * firstCallAt never changes once set; lastCallAt never moves backwards,
 * even if the clock steps back.
 */
export function nextConnectionRecord(existing, accountId, nowIso) {
  const firstCallAt = existing && existing.firstCallAt ? existing.firstCallAt : nowIso;
  const lastCallAt = existing && existing.lastCallAt ? laterOf(existing.lastCallAt, nowIso) : nowIso;
  return { accountId, firstCallAt, lastCallAt };
}

export function createMcpConnectionService({ repo, now = () => new Date().toISOString() }) {
  return {
    /** Records one MCP call for the account (upsert by account id). */
    async recordCall({ accountId }) {
      const existing = await repo.getMcpConnection(accountId);
      const record = nextConnectionRecord(existing, accountId, now());
      await repo.saveMcpConnection(record);
      return record;
    },

    /** Returns { connected, firstCallAt, lastCallAt }. */
    async getStatus({ accountId }) {
      const record = await repo.getMcpConnection(accountId);
      if (!record) return { connected: false, firstCallAt: null, lastCallAt: null };
      return { connected: true, firstCallAt: record.firstCallAt, lastCallAt: record.lastCallAt };
    },

    async isConnected(accountId) {
      return Boolean(await repo.getMcpConnection(accountId));
    },
  };
}

export const mcpConnectionService = createMcpConnectionService({
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
});
