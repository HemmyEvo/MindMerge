/**
 * Tests for the onCall hook and withMcpGuard (global-page-improvements, task 6.2,
 * Requirements 8.1 and 14.7).
 */
import fs from 'fs';
import path from 'path';
import { withToolGuard } from './withToolGuard';
import { defineSchema, issueKeyField } from './schemas';

const schema = defineSchema({ issueKey: issueKeyField });

function makeDeps(extra = {}) {
  return {
    jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
    writeAudit: jest.fn().mockResolvedValue({}),
    ...extra,
  };
}

describe('withToolGuard onCall hook', () => {
  let errorSpy;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  test('runs with the context account even when the input is rejected', async () => {
    const onCall = jest.fn().mockResolvedValue(undefined);
    const fn = jest.fn();
    const handler = withToolGuard('t', schema, fn, makeDeps({ onCall }));

    const out = await handler({ issueKey: 'not a key' }, { accountId: 'acc-1' });

    expect(onCall).toHaveBeenCalledTimes(1);
    expect(onCall).toHaveBeenCalledWith({ accountId: 'acc-1' });
    expect(out.error).toBeDefined();
    expect(fn).not.toHaveBeenCalled();
  });

  test('does not run without a signed-in account', async () => {
    const onCall = jest.fn();
    const handler = withToolGuard('t', schema, jest.fn(), makeDeps({ onCall }));
    await handler({ issueKey: 'SHOP-1' }, {});
    expect(onCall).not.toHaveBeenCalled();
  });

  test('a failing onCall does not break the tool', async () => {
    const onCall = jest.fn().mockRejectedValue(new Error('storage down'));
    const fn = jest.fn().mockResolvedValue({ ok: true });
    const handler = withToolGuard('t', schema, fn, makeDeps({ onCall }));

    const out = await handler({ issueKey: 'SHOP-1' }, { accountId: 'acc-1' });

    expect(out).toEqual({ ok: true });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('which files use withMcpGuard', () => {
  const read = (...p) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
  const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  test.each(['getOpenQuestions', 'submitAnswer', 'getAgreedExamples', 'reportTests', 'getTestCheck'])(
    'mcp/%s.js uses withMcpGuard to build its handler',
    (name) => {
      const text = code(read(`${name}.js`));
      expect(text).toMatch(/=\s*withMcpGuard\(/);
      expect(text).not.toMatch(/=\s*withToolGuard\(/);
    },
  );

  test.each(['startRound', 'getRoundResult'])('rovo/%s.js keeps withToolGuard and never uses withMcpGuard', (name) => {
    const text = code(read('..', 'rovo', `${name}.js`));
    expect(text).toMatch(/=\s*withToolGuard\(/);
    expect(text).not.toContain('withMcpGuard');
  });
});
