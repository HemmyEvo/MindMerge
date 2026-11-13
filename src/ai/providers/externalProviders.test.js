// Unit tests for the OpenAI and Gemini providers. A fake `fetch` is injected,
// so no network call or Forge runtime is needed.
import { createOpenAiProvider, ENDPOINT as OPENAI_URL } from './openai.js';
import { createGeminiProvider, BASE_URL as GEMINI_BASE } from './gemini.js';
import { isProviderUnavailable } from './providerTypes.js';

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });
const failResponse = (status) => ({ ok: false, status, json: async () => ({ error: 'SECRET customer text' }) });

describe('openai provider', () => {
  test('sends JSON mode, temperature 0, store:false, bearer key and NO tools', async () => {
    const fetch = jest.fn().mockResolvedValue(
      okResponse({ choices: [{ message: { content: '{"ok":true}' } }] }),
    );
    const provider = createOpenAiProvider({ fetch, apiKey: 'sk-test', model: 'gpt-4o-mini' });

    expect(await provider.complete({ system: 'SYS', user: 'USR' })).toBe('{"ok":true}');

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(OPENAI_URL);
    expect(init.headers.Authorization).toBe('Bearer sk-test');
    const body = JSON.parse(init.body);
    expect(body.temperature).toBe(0);
    expect(body.store).toBe(false);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages).toEqual([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'USR' },
    ]);
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('tool_choice');
  });

  test('omits temperature for reasoning models', async () => {
    const fetch = jest.fn().mockResolvedValue(okResponse({ choices: [{ message: { content: 'x' } }] }));
    const provider = createOpenAiProvider({ fetch, apiKey: 'k', model: 'gpt-5-mini' });
    await provider.complete({ system: 's', user: 'u' });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty('temperature');
  });

  test('missing key throws ProviderUnavailableError without calling fetch', async () => {
    const saved = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const fetch = jest.fn();
    try {
      const err = await createOpenAiProvider({ fetch }).complete({ system: 's', user: 'u' }).catch((e) => e);
      expect(isProviderUnavailable(err)).toBe(true);
      expect(err.reason).toBe('api-key-missing');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
    }
  });

  test.each([401, 429, 500])('HTTP %i becomes ProviderUnavailableError with no body leak', async (status) => {
    const fetch = jest.fn().mockResolvedValue(failResponse(status));
    const err = await createOpenAiProvider({ fetch, apiKey: 'sk-test' })
      .complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(isProviderUnavailable(err)).toBe(true);
    expect(err.reason).toBe(`http-${status}`);
    expect(err.message).not.toMatch(/SECRET|sk-test/);
  });

  test('network failure and empty content become ProviderUnavailableError', async () => {
    const boom = createOpenAiProvider({ apiKey: 'k', fetch: jest.fn().mockRejectedValue(new Error('SECRET')) });
    const e1 = await boom.complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(isProviderUnavailable(e1)).toBe(true);
    expect(e1.message).not.toMatch(/SECRET/);

    const empty = createOpenAiProvider({ apiKey: 'k', fetch: jest.fn().mockResolvedValue(okResponse({ choices: [] })) });
    const e2 = await empty.complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(e2.reason).toBe('empty-response');
  });
});

describe('gemini provider', () => {
  test('sends JSON mime type, temperature 0, key header (not URL) and NO tools', async () => {
    const fetch = jest.fn().mockResolvedValue(
      okResponse({ candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }] }),
    );
    const provider = createGeminiProvider({ fetch, apiKey: 'g-test', model: 'gemini-2.5-flash' });

    expect(await provider.complete({ system: 'SYS', user: 'USR' })).toBe('{"a":1}');

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${GEMINI_BASE}/gemini-2.5-flash:generateContent`);
    expect(url).not.toMatch(/g-test/);
    expect(init.headers['x-goog-api-key']).toBe('g-test');
    const body = JSON.parse(init.body);
    expect(body.generationConfig).toEqual({ temperature: 0, responseMimeType: 'application/json' });
    expect(body.systemInstruction.parts[0].text).toBe('SYS');
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'USR' }] }]);
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('toolConfig');
  });

  test('missing key throws ProviderUnavailableError without calling fetch', async () => {
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const fetch = jest.fn();
    try {
      const err = await createGeminiProvider({ fetch }).complete({ system: 's', user: 'u' }).catch((e) => e);
      expect(isProviderUnavailable(err)).toBe(true);
      expect(err.reason).toBe('api-key-missing');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });

  test.each([403, 429, 503])('HTTP %i becomes ProviderUnavailableError with no body leak', async (status) => {
    const fetch = jest.fn().mockResolvedValue(failResponse(status));
    const err = await createGeminiProvider({ fetch, apiKey: 'g-test' })
      .complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(isProviderUnavailable(err)).toBe(true);
    expect(err.reason).toBe(`http-${status}`);
    expect(err.message).not.toMatch(/SECRET|g-test/);
  });

  test('network failure and blocked (no candidates) become ProviderUnavailableError', async () => {
    const boom = createGeminiProvider({ apiKey: 'k', fetch: jest.fn().mockRejectedValue(new Error('SECRET')) });
    const e1 = await boom.complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(isProviderUnavailable(e1)).toBe(true);
    expect(e1.message).not.toMatch(/SECRET/);

    const blocked = createGeminiProvider({ apiKey: 'k', fetch: jest.fn().mockResolvedValue(okResponse({ promptFeedback: {} })) });
    const e2 = await blocked.complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(e2.reason).toBe('empty-response');
  });
});
