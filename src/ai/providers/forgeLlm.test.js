// Unit tests for the Forge LLM provider. A fake `sdk` is injected, so no
// network call or Forge runtime is needed.
import { createForgeLlmProvider } from './forgeLlm.js';
import { ProviderUnavailableError, isProviderUnavailable } from './providerTypes.js';

const reply = (content) => ({ choices: [{ message: { role: 'assistant', content } }] });

describe('forgeLlm provider', () => {
  test('sends system+user messages, temperature 0, and NO tools', async () => {
    const chat = jest.fn().mockResolvedValue(reply('{"ok":true}'));
    const provider = createForgeLlmProvider({ sdk: { chat }, model: 'claude-sonnet-4-6' });

    const text = await provider.complete({ system: 'SYS', user: 'USR' });

    expect(text).toBe('{"ok":true}');
    const request = chat.mock.calls[0][0];
    expect(request.temperature).toBe(0);
    expect(request.messages).toEqual([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'USR' },
    ]);
    expect(request).not.toHaveProperty('tools');
    expect(request).not.toHaveProperty('tool_choice');
  });

  test('joins text parts and omits temperature for models that reject it', async () => {
    const chat = jest.fn().mockResolvedValue(
      reply([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }]),
    );
    const provider = createForgeLlmProvider({ sdk: { chat }, model: 'claude-opus-5' });

    expect(await provider.complete({ system: 's', user: 'u' })).toBe('ab');
    expect(chat.mock.calls[0][0]).not.toHaveProperty('temperature');
  });

  test('SDK failure becomes ProviderUnavailableError without leaking the message', async () => {
    const chat = jest.fn().mockRejectedValue(new Error('secret customer text'));
    const provider = createForgeLlmProvider({ sdk: { chat } });

    const err = await provider.complete({ system: 's', user: 'u' }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderUnavailableError);
    expect(isProviderUnavailable(err)).toBe(true);
    expect(err.message).not.toContain('secret customer text');
  });

  test('empty response is treated as unavailable', async () => {
    const chat = jest.fn().mockResolvedValue({ choices: [] });
    const provider = createForgeLlmProvider({ sdk: { chat } });
    await expect(provider.complete({ system: 's', user: 'u' })).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
  });
});
