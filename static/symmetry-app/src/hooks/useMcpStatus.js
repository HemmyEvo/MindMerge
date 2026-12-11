import { useCallback, useEffect, useRef, useState } from 'react';
import { getMcpStatus } from '../api/resolvers';
import { CALL_TIMEOUT_MS } from '../api/client';

/**
 * Reads whether the signed-in user has called the Symmetry MCP tools
 * (R-GP-8.3, 8.9-8.11).
 *
 * The server decides from the Forge context who is asking; nothing about the
 * account is sent. The answer holds only `{ connected, firstCallAt, lastCallAt }`.
 *
 * States:
 *  - 'loading'       first read, or a read after `refresh()`
 *  - 'connected'     the account has called an MCP tool at least once
 *  - 'not-connected' the server answered, and no call is recorded
 *  - 'error'         the read failed or timed out (callers show Retry, which is `refresh`)
 *
 * @returns {{
 *   state: 'loading' | 'connected' | 'not-connected' | 'error',
 *   lastCallAt: string | null,
 *   refresh: () => Promise<void>, // never rejects
 * }}
 */
export function useMcpStatus() {
  const [snapshot, setSnapshot] = useState({ state: 'loading', lastCallAt: null, connectedAgents: [] });
  const mounted = useRef(true);
  const latestCall = useRef(0);

  const refresh = useCallback(async () => {
    const callId = latestCall.current + 1;
    latestCall.current = callId;
    // Ignore answers from older reads and from after unmount.
    const isCurrent = () => mounted.current && latestCall.current === callId;

    // Keep the last known lastCallAt while the new read runs.
    setSnapshot((prev) => ({ state: 'loading', lastCallAt: prev.lastCallAt, connectedAgents: prev.connectedAgents }));

    // Race against a timer so 'loading' cannot last forever.
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ ok: false }), CALL_TIMEOUT_MS);
    });

    let outcome;
    try {
      outcome = await Promise.race([getMcpStatus(), timeout]);
    } catch (e) {
      outcome = { ok: false };
    } finally {
      clearTimeout(timer);
    }

    if (!isCurrent()) return;
    if (outcome && outcome.ok && outcome.result && typeof outcome.result === 'object') {
      const { connected, lastCallAt, connectedAgents } = outcome.result;
      setSnapshot({
        state: connected === true ? 'connected' : 'not-connected',
        lastCallAt: connected === true && lastCallAt ? lastCallAt : null,
        connectedAgents: Array.isArray(connectedAgents) ? connectedAgents : [],
      });
    } else {
      setSnapshot({ state: 'error', lastCallAt: null, connectedAgents: [] });
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  return { state: snapshot.state, lastCallAt: snapshot.lastCallAt, connectedAgents: snapshot.connectedAgents, refresh };
}
