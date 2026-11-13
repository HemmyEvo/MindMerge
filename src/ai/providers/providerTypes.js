// Common provider contract shared by every LLM provider (Forge LLM, OpenAI,
// Gemini) and consumed by the AI gateway (src/ai/gateway.js).
//
// A provider is any object shaped like:
//
//   {
//     name: 'forge-llm',                       // short id recorded in meta.provider
//     async complete({ system, user, temperature }) -> string
//   }
//
// - `system`      : trusted instructions (the prompt template's system text).
// - `user`        : the user message. Untrusted Jira/Confluence/player text
//                   inside it must already be wrapped by wrapUntrusted().
// - `temperature` : defaults to 0 so output is as deterministic as possible.
// - Return value  : the raw model text. The gateway parses and validates JSON;
//                   providers never do.
//
// Providers NEVER accept or forward tools / function-calling definitions
// (R-QW-1.9). The contract has no field for them on purpose.
//
// When a provider cannot be used at all (module missing, API key not set,
// service down, auth/quota refusal) it throws ProviderUnavailableError. The
// gateway catches exactly that class and moves on to the next provider
// (R-QW-1.3, R-QW-1.4). Any other error is a bug and should surface.

export class ProviderUnavailableError extends Error {
  /**
   * @param {string} provider Provider name, e.g. 'forge-llm'.
   * @param {string} reason Short, customer-text-free reason for logs.
   * @param {unknown} [cause] Original error, if any.
   */
  constructor(provider, reason, cause) {
    super(`AI provider "${provider}" unavailable: ${reason}`);
    this.name = 'ProviderUnavailableError';
    this.provider = provider;
    this.reason = reason;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * True when `err` is a ProviderUnavailableError. Uses the name as well as
 * instanceof so it still works if the module is loaded twice (e.g. by Jest).
 *
 * @param {unknown} err
 * @returns {boolean}
 */
export function isProviderUnavailable(err) {
  return (
    err instanceof ProviderUnavailableError ||
    (err !== null && typeof err === 'object' && err.name === 'ProviderUnavailableError')
  );
}
