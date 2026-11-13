// Forge built-in LLM provider (preferred, R-QW-1.3).
//
// Verified against the Forge docs (Forge LLMs API reference + `llm` manifest
// module):
//  - Package: `@forge/llm`, exporting `chat`, `stream` and `list`.
//  - Requires this module in manifest.yml (added in task 1.9):
//        modules:
//          llm:
//            - key: symmetry-llm
//              model:
//                - claude
//  - chat() request: { model, messages: [{ role, content }], temperature? ... }
//  - chat() response: { choices: [{ message: { content }, finish_reason }] }
//  - `temperature` and `top_p` cannot both be set, and some models (e.g.
//    claude-opus-4-7/4-8/5, claude-sonnet-5) reject them entirely.
//
// Why Forge LLM first: the data stays inside Atlassian (no egress, no API
// keys), which is the safest option for customer Jira content.
//
// R-QW-1.9: we build the request ourselves and never include `tools` or
// `tool_choice`, so the model has nothing it could call.

import { ProviderUnavailableError } from './providerTypes.js';

export const PROVIDER_NAME = 'forge-llm';

// Default model. Overridable with the FORGE_LLM_MODEL variable or the
// `model` option so it can be changed without a code edit if Atlassian
// retires it. Must be a model that accepts `temperature`.
export const DEFAULT_MODEL = 'claude-sonnet-4-6';

// Models documented as rejecting temperature/top_p. For these we omit the
// parameter instead of failing the request.
const NO_TEMPERATURE_MODELS = new Set([
  'claude-opus-4-7',
  'claude-opus-4-8',
  'claude-opus-5',
  'claude-sonnet-5',
]);

/**
 * Load the SDK lazily. If the package is missing, or the app has not been
 * deployed with the `llm` module, the import (or the later call) fails and we
 * report "unavailable" so the gateway can fall back to OpenAI/Gemini.
 */
async function loadSdk() {
  try {
    return await import('@forge/llm');
  } catch (err) {
    throw new ProviderUnavailableError(PROVIDER_NAME, 'sdk-not-loadable', err);
  }
}

/**
 * Pull the text out of a chat() response. Content is either a string or an
 * array of { type: 'text', text } parts.
 */
function extractText(response) {
  const content = response?.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
  }
  return '';
}

/**
 * Create a Forge LLM provider.
 *
 * @param {{ model?: string, sdk?: { chat: Function } }} [options]
 *   `sdk` lets tests inject a fake without mocking modules.
 * @returns {{ name: string, complete: Function }}
 */
export function createForgeLlmProvider(options = {}) {
  const model = options.model || process.env.FORGE_LLM_MODEL || DEFAULT_MODEL;

  return {
    name: PROVIDER_NAME,

    /**
     * @param {{ system: string, user: string, temperature?: number }} args
     * @returns {Promise<string>} raw model text
     * @throws {ProviderUnavailableError} when Forge LLM cannot be used
     */
    async complete({ system, user, temperature = 0 }) {
      const sdk = options.sdk || (await loadSdk());
      if (typeof sdk.chat !== 'function') {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'chat-not-exported');
      }

      const request = {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        // NOTE: deliberately no `tools` / `tool_choice` (R-QW-1.9).
      };
      if (!NO_TEMPERATURE_MODELS.has(model)) {
        request.temperature = temperature;
      }

      let response;
      try {
        response = await sdk.chat(request);
      } catch (err) {
        // Do not include err.message / response text: it may echo customer
        // content (R-QW-1.13). Keep only the HTTP-like status if present.
        const status = err?.context?.status ?? err?.status;
        throw new ProviderUnavailableError(
          PROVIDER_NAME,
          status ? `request-failed-${status}` : 'request-failed',
          err,
        );
      }

      const text = extractText(response);
      if (!text) {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'empty-response');
      }
      return text;
    },
  };
}
