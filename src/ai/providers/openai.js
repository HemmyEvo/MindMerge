// OpenAI fallback provider (R-QW-1.4, R-QW-1.5).
//
// Used only when the Forge built-in LLM is unavailable (see forgeLlm.js).
//
// Verified against the OpenAI docs (Chat Completions API + "Data controls"):
//  - Endpoint: POST https://api.openai.com/v1/chat/completions
//  - Auth:     `Authorization: Bearer <key>`
//  - Request:  { model, messages: [{role, content}], temperature,
//                response_format: { type: 'json_object' }, store: false }
//  - Response: { choices: [{ message: { content } }] }
//  - JSON mode (`json_object`) requires the word "JSON" to appear in the
//    messages; our prompt templates already ask for JSON output.
//  - Reasoning models (o-series, gpt-5*) reject `temperature`, so we omit it
//    for them rather than fail.
//
// Zero Data Retention (R-QW-1.5):
//  - OpenAI does not train on API data by default (since 2023-03-01).
//  - True ZDR is an ORGANIZATION-LEVEL control that OpenAI must approve; it
//    cannot be switched on by a request flag. The customer must use an API key
//    from a ZDR-approved organization/project. Under ZDR, `store` is always
//    treated as false by the API.
//  - In code we do what we can: send `store: false` explicitly, and never use
//    stateful endpoints (Responses API state, Assistants, files).
//
// Secrets: the key comes from `process.env.OPENAI_API_KEY`, set with
//    forge variables set --encrypt OPENAI_API_KEY <key>
// It is never logged and never placed in an error message.
//
// R-QW-1.9: no `tools` / `tool_choice` are ever sent.

import { ProviderUnavailableError } from './providerTypes.js';

export const PROVIDER_NAME = 'openai';
export const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
export const DEFAULT_MODEL = 'gpt-4o-mini';

// Models that reject the `temperature` parameter.
const NO_TEMPERATURE_MODEL = /^(o\d|gpt-5)/;

/**
 * Default fetch: Forge's own `fetch` from @forge/api. Outbound calls from a
 * Forge function are only allowed to domains declared under
 * `permissions.external.fetch.backend` in manifest.yml. Loaded lazily so unit
 * tests (which inject a fake) never need the Forge runtime.
 */
async function forgeFetch(url, init) {
  const mod = await import('@forge/api');
  const api = mod.default || mod;
  return api.fetch(url, init);
}

/** Pull the text out of a Chat Completions response. */
function extractText(body) {
  const content = body?.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : '';
}

/**
 * @param {{ model?: string, fetch?: Function, apiKey?: string }} [options]
 *   `fetch` and `apiKey` let tests run without network or env variables.
 * @returns {{ name: string, complete: Function }}
 */
export function createOpenAiProvider(options = {}) {
  const model = options.model || process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const doFetch = options.fetch || forgeFetch;

  return {
    name: PROVIDER_NAME,

    /**
     * @param {{ system: string, user: string, temperature?: number }} args
     * @returns {Promise<string>} raw model text
     * @throws {ProviderUnavailableError} key missing, unreachable, auth/quota
     *   or any non-2xx response
     */
    async complete({ system, user, temperature = 0 }) {
      const apiKey = options.apiKey || process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'api-key-missing');
      }

      const payload = {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        store: false, // ZDR: never ask OpenAI to persist the exchange.
        // NOTE: deliberately no `tools` / `tool_choice` (R-QW-1.9).
      };
      if (!NO_TEMPERATURE_MODEL.test(model)) {
        payload.temperature = temperature;
      }

      let response;
      try {
        response = await doFetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        // Network/egress failure. err.message is not copied (R-QW-1.13).
        throw new ProviderUnavailableError(PROVIDER_NAME, 'network-error', err);
      }

      // 401/403 = bad key, 429 = quota/rate limit, 5xx = outage. All mean
      // "use the next provider". We do not read the error body: it can echo
      // request content.
      if (!response || !response.ok) {
        throw new ProviderUnavailableError(
          PROVIDER_NAME,
          `http-${response ? response.status : 'no-response'}`,
        );
      }

      let body;
      try {
        body = await response.json();
      } catch (err) {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'invalid-response-body', err);
      }

      const text = extractText(body);
      if (!text) {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'empty-response');
      }
      return text;
    },
  };
}
