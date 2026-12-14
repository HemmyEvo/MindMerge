// invoke is mocked. `virtual: true` because @forge/bridge may not resolve from the repo root.
const mockInvoke = jest.fn();
jest.mock('@forge/bridge', () => ({ invoke: (...args) => mockInvoke(...args) }), { virtual: true });

import { callResolver, CALL_TIMEOUT_MS } from './client';

describe('callResolver', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('success: returns { ok: true, result } and passes name and payload to invoke', async () => {
    mockInvoke.mockResolvedValue({ rounds: [] });
    const outcome = await callResolver('listAllMyRounds', {});
    expect(outcome).toEqual({ ok: true, result: { rounds: [] } });
    expect(mockInvoke).toHaveBeenCalledWith('listAllMyRounds', {});
  });

  test('a resolver { error } response becomes { ok: false, error: <whole response> }', async () => {
    const response = { error: { code: 'FORBIDDEN', message: 'no' } };
    mockInvoke.mockResolvedValue(response);
    expect(await callResolver('getRoundState', { issueKey: 'SYM-1' })).toEqual({ ok: false, error: response });
  });

  test('a rejected invoke becomes { ok: false, error } and never throws', async () => {
    const failure = new Error('network down');
    mockInvoke.mockRejectedValue(failure);
    const outcome = await callResolver('getRoundState', {});
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe(failure);
  });

  test('a falsy result is still a success', async () => {
    mockInvoke.mockResolvedValue(undefined);
    expect(await callResolver('x', {})).toEqual({ ok: true, result: undefined });
  });

  test('timeout: resolves { ok: false, error: { code: "TIMEOUT" } } after 25 seconds', async () => {
    expect(CALL_TIMEOUT_MS).toBe(25000);
    mockInvoke.mockReturnValue(new Promise(() => {})); // never settles
    const pending = callResolver('getRoundState', {});
    jest.advanceTimersByTime(24999);
    let settled = false;
    pending.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await pending).toEqual({ ok: false, error: { code: 'TIMEOUT' } });
  });

  test('the timer is cleared once the call settles', async () => {
    mockInvoke.mockResolvedValue({ ok: 1 });
    await callResolver('x', {});
    expect(jest.getTimerCount()).toBe(0);
    mockInvoke.mockRejectedValue(new Error('boom'));
    await callResolver('x', {});
    expect(jest.getTimerCount()).toBe(0);
  });
});
