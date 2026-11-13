import { logAiEvent, pickSafeFields, sanitizeLogString, startTimer } from './safeLog';
import { runAiTask, registerTask } from './gateway';

describe('pickSafeFields', () => {
  test('keeps allowlisted fields and drops unknown ones', () => {
    const out = pickSafeFields({
      taskName: 'questionWriter',
      templateId: 'qw',
      templateVersion: 1,
      provider: 'forge-llm',
      outcome: 'success',
      attempt: 2,
      latencyMs: 12,
      prompt: 'secret story text',
      answer: 'player answer',
      nested: { a: 1 },
    });
    expect(Object.keys(out).sort()).toEqual(
      ['attempt', 'latencyMs', 'outcome', 'provider', 'taskName', 'templateId', 'templateVersion'].sort(),
    );
  });

  test('sanitizes and truncates reason; drops non-primitive values', () => {
    const out = pickSafeFields({ reason: 'bad news: the user said "hello world"!'.repeat(5), provider: { x: 1 } });
    expect(out.reason).toMatch(/^[A-Za-z0-9._:-]+$/);
    expect(out.reason.length).toBeLessThanOrEqual(64);
    expect(out.provider).toBeUndefined();
  });

  test('handles bad input and non-finite numbers', () => {
    expect(pickSafeFields(null)).toEqual({});
    expect(pickSafeFields({ latencyMs: NaN })).toEqual({});
  });
});

test('sanitizeLogString replaces spaces and unsafe characters', () => {
  expect(sanitizeLogString('a b\nc')).toBe('a_b_c');
});

test('startTimer returns a non-negative elapsed value', () => {
  expect(startTimer()()).toBeGreaterThanOrEqual(0);
});

describe('logAiEvent / gateway default log', () => {
  let spy;
  beforeEach(() => {
    spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => spy.mockRestore());

  test('logAiEvent never prints customer text', () => {
    logAiEvent('success', { taskName: 'x', answer: 'TOP SECRET ANSWER' });
    const printed = spy.mock.calls.flat().join(' ');
    expect(printed).toContain('taskName');
    expect(printed).not.toContain('SECRET');
  });

  test('gateway default logger logs latencyMs and no customer text', async () => {
    const registry = new Map();
    registerTask(
      {
        name: 'demo',
        prompt: { id: 'demo', version: 1, system: 'Be brief.', buildUser: (i) => i.text },
        schema: { type: 'object', required: ['ok'], additionalProperties: false, properties: { ok: { type: 'boolean' } } },
        fallback: () => ({ ok: false }),
      },
      registry,
    );
    const provider = { name: 'p', complete: async () => '{"ok":true}' };
    await runAiTask('demo', { text: 'CUSTOMER SECRET' }, { providers: [provider], registry });
    const printed = spy.mock.calls.flat().join(' ');
    expect(printed).toContain('latencyMs');
    expect(printed).toContain('"templateVersion":1');
    expect(printed).not.toContain('CUSTOMER SECRET');
  });
});
