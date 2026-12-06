// Decides whether the AI role may be used in the invite form.
// Only a confirmed MCP connection allows it. Loading and error count as
// "not connected", so the AI role is never offered by mistake.

/**
 * @param {'loading'|'not-connected'|'connected'|'error'} state
 * @returns {{ aiAllowed: boolean, message: string, showConnectionsButton: boolean }}
 */
export function mcpGate(state) {
  if (state === 'connected') {
    return { aiAllowed: true, message: '', showConnectionsButton: false };
  }
  if (state === 'loading') {
    return {
      aiAllowed: false,
      message: 'Checking the MCP connection.',
      showConnectionsButton: false,
    };
  }
  if (state === 'error') {
    return {
      aiAllowed: false,
      message: 'The MCP connection could not be checked. Try again.',
      showConnectionsButton: true,
    };
  }
  return {
    aiAllowed: false,
    message: 'An AI agent needs an MCP connection first. Choose your agent on the Connections page.',
    showConnectionsButton: true,
  };
}
