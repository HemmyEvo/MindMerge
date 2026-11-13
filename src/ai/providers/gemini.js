// Google Gemini fallback provider (R-QW-1.4, R-QW-1.5).
//
// Used only when the Forge built-in LLM is unavailable (see forgeLlm.js).
//
// Verified against the Gemini API docs (generateContent + structured output):
//  - Endpoint: POST https://generativelanguage.googleapis.com/v1beta/models/
//              {model}:generateContent
//  - Auth:     `x-goog-api-key: <key>` header (kept out of the URL so it can
//              never leak into logs).
//  - Request:  { systemInstruction: { parts: [{text}] },
//                contents: [{ role: 'user', parts: [{text}] }],
//                generationConfig: { temperature,
//                                    responseMimeType: 'application/json' } }
//  - Response: { candidates: [{ content: { parts: [{ text }] } }] }
//
// Zero Data Retention (R-QW-1.5):
//  - Gemini API usage on a PAID billing tier is not used to train Google
//    models; the free tier IS (so never use a free-tier key for customer
//    data). Google keeps prompts for a limited period for abuse monitoring
//    unless the customer obtains an abuse-monitoring exception / uses a
//    ZDR-configured project (or Vertex AI). That is a project/account setting,
//    not a request flag, so the customer must supply a key from such a project.
//  - We do not use caching, tuning or file APIs, so nothing is stored by us.
//
// Secrets: the key comes from `process.env.GEMINI_API_KEY`, set with
//    forge variables set --encrypt GEMINI_API_KEY <key>
// It is never logged and never placed in an error message.
//
// R-QW-1.9: no `tools` / `toolConfig` are ever sent.

import { ProviderUnavailableError } from './providerTypes.js';

export const PROVIDER_NAME = 'gemini';
export const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_MODEL = 'gemini-2.5-flash';

/**
 * Default fetch: Forge's own `fetch` from @forge/api. The host must be
 * declared under `permissions.external.fetch.backend` in manifest.yml.
 * Loaded lazily so unit tests never need the Forge runtime.
 */
async function forgeFetch(url, init) {
  const mod = await import('@forge/api');
  const api = mod.default || mod;
  return api.fetch(url, init);
}

/** Join all text parts of the first candidate. */
function extractText(body) {
  const parts = body?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return '';
  }
  return parts
    .filter((part) => part && typeof part.text === 'string')
    .map((part) => part.text)
    .join('');
}

/**
 * @param {{ model?: string, fetch?: Function, apiKey?: string }} [options]
 *   `fetch` and `apiKey` let tests run without network or env variables.
 * @returns {{ name: string, complete: Function }}
 */
export function createGeminiProvider(options = {}) {
  const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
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
      const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new ProviderUnavailableError(PROVIDER_NAME, 'api-key-missing');
      }

      const payload = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
        // NOTE: deliberately no `tools` / `toolConfig` (R-QW-1.9).
      };

      let response;
      try {
        response = await doFetch(
          `${BASE_URL}/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
          },
        );
      } catch (err) {
        // Network/egress failure. err.message is not copied (R-QW-1.13).
        throw new ProviderUnavailableError(PROVIDER_NAME, 'network-error', err);
      }

      // 400 (Gemini can report a bad key as 400), 403, 429 and 5xx all mean
      // "use the next provider". The error body is not read: it may echo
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
        // Also covers safety blocks, where Gemini returns no candidate text.
        throw new ProviderUnavailableError(PROVIDER_NAME, 'empty-response');
      }
      return text;
    },
  };
}
