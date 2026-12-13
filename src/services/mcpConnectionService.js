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
import { AppError, ErrorCodes } from '../lib/errors';

/** Most people checked in one call: the round's 26-player cap. */
const MAX_CHECKED_ACCOUNTS = 26;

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

const ALLOWED_AGENT_IDS = new Set([
  'kiro',
  'claude-code',
  'claude-desktop',
  'codex',
  'vscode',
  'other',
]);

export function createMcpConnectionService({ repo, now = () => new Date().toISOString() }) {
  return {
    /** Records one MCP call for the account (upsert by account id). */
    async recordCall({ accountId }) {
      const existing = await repo.getMcpConnection(accountId);
      const record = {
        ...nextConnectionRecord(existing, accountId, now()),
        connectedAgents: existing && Array.isArray(existing.connectedAgents) ? existing.connectedAgents : [],
      };
      await repo.saveMcpConnection(record);
      return record;
    },

    /** Saves the list of AI agents marked as connected by this account. */
    async setConnectedAgents({ accountId, agents } = {}) {
      const clean = [...new Set(
        (Array.isArray(agents) ? agents : []).filter((id) => typeof id === 'string' && ALLOWED_AGENT_IDS.has(id)),
      )];
      const existing = await repo.getMcpConnection(accountId);
      const record = {
        accountId,
        firstCallAt: (existing && existing.firstCallAt) || null,
        lastCallAt: (existing && existing.lastCallAt) || null,
        connectedAgents: clean,
        updatedAt: now(),
      };
      await repo.saveMcpConnection(record);
      return {
        connected: Boolean(record.firstCallAt),
        firstCallAt: record.firstCallAt,
        lastCallAt: record.lastCallAt,
        connectedAgents: clean,
      };
    },

    /** Returns { connected, firstCallAt, lastCallAt, connectedAgents }. */
    async getStatus({ accountId }) {
      const record = await repo.getMcpConnection(accountId);
      if (!record) return { connected: false, firstCallAt: null, lastCallAt: null, connectedAgents: [] };
      const connectedAgents = Array.isArray(record.connectedAgents) ? record.connectedAgents : [];
      return {
        connected: Boolean(record.firstCallAt),
        firstCallAt: record.firstCallAt || null,
        lastCallAt: record.lastCallAt || null,
        connectedAgents,
      };
    },

    /**
     * For the invite form: has each of these people connected an AI agent?
     *
     * Privacy: only the PM of the round may ask, and the answer is a plain
     * true/false per account. No timestamps, agent names or tool history are
     * returned, so the PM learns exactly what the server's own invite check
     * (roundService.invitePlayers -> isMcpConnected) would decide, nothing more.
     *
     * @returns {Promise<{ connections: Object<string, boolean> }>}
     */
    async getConnectionsForRound({ accountId, roundId, accountIds } = {}) {
      if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in.');
      if (typeof roundId !== 'string' || !roundId || roundId.length > 200) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');
      }
      if (!Array.isArray(accountIds) || accountIds.length === 0 || accountIds.length > MAX_CHECKED_ACCOUNTS) {
        throw new AppError(ErrorCodes.INVALID_INPUT, `Send between 1 and ${MAX_CHECKED_ACCOUNTS} account ids.`);
      }
      const round = await repo.getRound(roundId);
      // Same message for "no such round" and "not your round", so the check
      // cannot be used to probe which round ids exist.
      if (!round || round.mode !== 'LIVE' || round.pmAccountId !== accountId) {
        throw new AppError(ErrorCodes.FORBIDDEN, 'Only the PM of this round can check agent connections.');
      }
      const ids = [...new Set(accountIds.filter((id) => typeof id === 'string' && id && id.length <= 128))];
      const connections = {};
      for (const id of ids) {
        const record = await repo.getMcpConnection(id);
        connections[id] = Boolean(record && record.firstCallAt);
      }
      return { connections };
    },

    async isConnected(accountId) {
      const record = await repo.getMcpConnection(accountId);
      if (!record) return false;
      return Boolean(record.firstCallAt);
    },
  };
}

export const mcpConnectionService = createMcpConnectionService({
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
});
