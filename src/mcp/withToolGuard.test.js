/**
 * Unit tests for withToolGuard (mcp-tools spec, task 3.3).
 * Covers R-MCP-2.1 (identity), R-MCP-2.2 (validation), R-MCP-2.3 (view check),
 * R-MCP-2.5 (audit) and R-MCP-2.8 (safe errors).
 *
 * The Jira client and audit writer are injected through `deps`, so no network
 * or storage is touched.
 */
import { withToolGuard, assertCanViewIssue, callerCloudId } from './withToolGuard';
import { defineSchema, issueKeyField, MAX_INPUT_LENGTH } from './schemas';
import { AppError, ErrorCodes } from '../lib/errors';
import { ActorType, AuditAction } from '../services/audit';

const schema = defineSchema({
  issueKey: issueKeyField,
  text: { type: 'string', required: false },
  count: { type: 'integer', required: false },
});

const CONTEXT = { accountId: 'real-account' };

function makeDeps({ issueResult = { ok: true, status: 200 }, auditImpl } = {}) {
  return {
    jiraClient: { getIssue: jest.fn().mockResolvedValue(issueResult) },
    writeAudit: jest.fn(auditImpl || (async () => ({}))),
  };
}

describe('withToolGuard', () => {
  let errorSpy;

  beforeEach(() => {
    // The guard logs a generic line for unexpected errors; keep test output clean.
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe('identity (R-MCP-2.1)', () => {
    test('uses context.accountId and ignores any account id in the payload', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue({ ok: true });
      const handler = withToolGuard('get_thing', schema, fn, deps);

      await handler(
        { issueKey: 'SHOP-1', accountId: 'attacker', account_id: 'attacker', context: { accountId: 'attacker' } },
        CONTEXT,
      );

      expect(fn).toHaveBeenCalledTimes(1);
      const arg = fn.mock.calls[0][0];
      expect(arg.accountId).toBe('real-account');
      // Undeclared payload fields are dropped before the tool sees them.
      expect(arg.input).toEqual({ issueKey: 'SHOP-1' });
      expect(deps.writeAudit.mock.calls[0][0].actorAccountId).toBe('real-account');
    });

    test('accepts the external MCP shape context.principal.accountId', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue({ ok: true });
      const handler = withToolGuard('get_thing', schema, fn, deps);

      await handler({ issueKey: 'SHOP-1', accountId: 'attacker' }, { principal: { accountId: 'mcp-account' } });

      expect(fn.mock.calls[0][0].accountId).toBe('mcp-account');
    });

    test('prefers context.accountId over principal, and ignores payload accountId when neither exists', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue({ ok: true });
      const handler = withToolGuard('get_thing', schema, fn, deps);

      await handler({ issueKey: 'SHOP-1' }, { accountId: 'a', principal: { accountId: 'b' } });
      expect(fn.mock.calls[0][0].accountId).toBe('a');

      const result = await handler({ issueKey: 'SHOP-1', accountId: 'attacker', context: { accountId: 'attacker' } }, { principal: {} });
      expect(result.error.code).toBe(ErrorCodes.FORBIDDEN);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    test('cloudId falls back to payload.context then installation contexts', () => {
      expect(callerCloudId({ cloudId: 'c1' }, { context: { cloudId: 'c2' } })).toBe('c1');
      expect(callerCloudId({}, { context: { cloudId: 'c2' } })).toBe('c2');
      expect(callerCloudId({ installation: { contexts: [{ cloudId: 'c3' }] } }, {})).toBe('c3');
      expect(callerCloudId({}, {})).toBeUndefined();
    });

    test('logs only key names when no caller is found', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const handler = withToolGuard('get_thing', schema, jest.fn(), makeDeps());
      await handler({ issueKey: 'SHOP-1' }, { principal: { secretValue: 'x' }, other: 'sensitive' });
      const line = warnSpy.mock.calls[0][0];
      expect(line).toContain('principal');
      expect(line).toContain('secretValue');
      expect(line).not.toContain('sensitive');
      warnSpy.mockRestore();
    });

    test.each([
      ['undefined context', undefined],
      ['empty context', {}],
      ['empty accountId', { accountId: '' }],
      ['non-string accountId', { accountId: 42 }],
    ])('returns FORBIDDEN and runs nothing for %s', async (_label, context) => {
      const deps = makeDeps();
      const fn = jest.fn();
      const handler = withToolGuard('get_thing', schema, fn, deps);

      const result = await handler({ issueKey: 'SHOP-1', accountId: 'attacker' }, context);

      expect(result.error.code).toBe(ErrorCodes.FORBIDDEN);
      expect(fn).not.toHaveBeenCalled();
      expect(deps.jiraClient.getIssue).not.toHaveBeenCalled();
      // No account to attribute an AI audit entry to, so nothing is written.
      expect(deps.writeAudit).not.toHaveBeenCalled();
    });
  });

  describe('input validation (R-MCP-2.2)', () => {
    test('accepts text of exactly the maximum length and normalizes the issue key', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue('done');
      const handler = withToolGuard('get_thing', schema, fn, deps);
      const text = 'a'.repeat(MAX_INPUT_LENGTH);

      const result = await handler({ issueKey: ' shop-12 ', text }, CONTEXT);

      expect(result).toBe('done');
      expect(fn.mock.calls[0][0].input).toEqual({ issueKey: 'SHOP-12', text });
      expect(deps.jiraClient.getIssue).toHaveBeenCalledWith('SHOP-12', ['summary']);
    });

    test('rejects text longer than 4,000 characters with INVALID_INPUT', async () => {
      const deps = makeDeps();
      const fn = jest.fn();
      const handler = withToolGuard('get_thing', schema, fn, deps);

      const result = await handler({ issueKey: 'SHOP-1', text: 'a'.repeat(MAX_INPUT_LENGTH + 1) }, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.INVALID_INPUT);
      expect(fn).not.toHaveBeenCalled();
      expect(deps.jiraClient.getIssue).not.toHaveBeenCalled();
    });

    test.each([
      ['issueKey missing', {}],
      ['issueKey wrong type', { issueKey: 123 }],
      ['issueKey bad format', { issueKey: 'not a key' }],
      ['text wrong type', { issueKey: 'SHOP-1', text: { nested: true } }],
      ['integer given a string', { issueKey: 'SHOP-1', count: '3' }],
      ['integer given a fraction', { issueKey: 'SHOP-1', count: 1.5 }],
      ['payload is an array', ['SHOP-1']],
      ['payload is a string', 'SHOP-1'],
    ])('rejects %s with INVALID_INPUT', async (_label, payload) => {
      const deps = makeDeps();
      const fn = jest.fn();
      const handler = withToolGuard('get_thing', schema, fn, deps);

      const result = await handler(payload, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.INVALID_INPUT);
      expect(fn).not.toHaveBeenCalled();
    });

    test('a missing payload is treated as empty and fails on the required issueKey', async () => {
      const handler = withToolGuard('get_thing', schema, jest.fn(), makeDeps());
      const result = await handler(undefined, CONTEXT);
      expect(result.error.code).toBe(ErrorCodes.INVALID_INPUT);
    });

    test('accepts a plain field map as the schema', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue('ok');
      const handler = withToolGuard('get_thing', { issueKey: issueKeyField }, fn, deps);
      expect(await handler({ issueKey: 'SHOP-1' }, CONTEXT)).toBe('ok');
    });

    test('a schema without issueKey skips the Jira view check', async () => {
      const deps = makeDeps();
      const fn = jest.fn().mockResolvedValue('ok');
      const handler = withToolGuard('ping', defineSchema({ n: { type: 'integer', required: false } }), fn, deps);

      expect(await handler({ n: 2 }, CONTEXT)).toBe('ok');
      expect(deps.jiraClient.getIssue).not.toHaveBeenCalled();
    });
  });

  describe('view permission (R-MCP-2.3)', () => {
    test.each([401, 403, 404])('status %i returns NOT_FOUND and does not run the tool', async (status) => {
      const deps = makeDeps({ issueResult: { ok: false, status } });
      const fn = jest.fn();
      const handler = withToolGuard('get_thing', schema, fn, deps);

      const result = await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.NOT_FOUND);
      expect(fn).not.toHaveBeenCalled();
    });

    test('other upstream failures return INTERNAL, not NOT_FOUND', async () => {
      const deps = makeDeps({ issueResult: { ok: false, status: 500 } });
      const handler = withToolGuard('get_thing', schema, jest.fn(), deps);

      const result = await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.INTERNAL);
    });

    test('assertCanViewIssue resolves when the issue is readable', async () => {
      const jiraClient = { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) };
      await expect(assertCanViewIssue('SHOP-1', jiraClient)).resolves.toBeUndefined();
    });
  });

  describe('audit (R-MCP-2.5)', () => {
    test('writes one OK entry on success, with tool name, no input text', async () => {
      const deps = makeDeps();
      const handler = withToolGuard('get_thing', schema, jest.fn().mockResolvedValue('x'), deps);

      await handler({ issueKey: 'SHOP-1', text: 'secret customer text' }, CONTEXT);

      expect(deps.writeAudit).toHaveBeenCalledTimes(1);
      const entry = deps.writeAudit.mock.calls[0][0];
      expect(entry.action).toBe(AuditAction.MCP_TOOL_CALLED);
      expect(entry.actorType).toBe(ActorType.AI);
      expect(entry.actorAccountId).toBe('real-account');
      expect(entry.roundId).toBeNull();
      expect(entry.mode).toBe('LIVE');
      expect(entry.detail).toMatchObject({ tool: 'get_thing', outcome: 'OK', issueKey: 'SHOP-1' });
      expect(typeof entry.detail.ms).toBe('number');
      expect(entry.detail.code).toBeUndefined();
      expect(JSON.stringify(entry)).not.toContain('secret customer text');
    });

    test('links the entry to the round and mode the tool reports through auditInfo', async () => {
      const deps = makeDeps();
      const fn = async ({ auditInfo }) => {
        auditInfo.roundId = 'round-1';
        auditInfo.mode = 'JUDGE';
        return 'x';
      };
      const handler = withToolGuard('get_thing', schema, fn, deps);

      await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      const entry = deps.writeAudit.mock.calls[0][0];
      expect(entry.roundId).toBe('round-1');
      expect(entry.mode).toBe('JUDGE');
    });

    test('writes an ERROR entry with the code when the tool throws an AppError', async () => {
      const deps = makeDeps();
      const fn = async () => {
        throw new AppError(ErrorCodes.INVALID_STATE, 'Round is closed.');
      };
      const handler = withToolGuard('submit_answer', schema, fn, deps);

      const result = await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.INVALID_STATE);
      expect(deps.writeAudit).toHaveBeenCalledTimes(1);
      expect(deps.writeAudit.mock.calls[0][0].detail).toMatchObject({
        tool: 'submit_answer',
        outcome: 'ERROR',
        code: ErrorCodes.INVALID_STATE,
      });
    });

    test('audits validation and permission failures too', async () => {
      const bad = makeDeps();
      await withToolGuard('t', schema, jest.fn(), bad)({ issueKey: 'nope' }, CONTEXT);
      expect(bad.writeAudit.mock.calls[0][0].detail).toMatchObject({ outcome: 'ERROR', code: ErrorCodes.INVALID_INPUT });

      const denied = makeDeps({ issueResult: { ok: false, status: 403 } });
      await withToolGuard('t', schema, jest.fn(), denied)({ issueKey: 'SHOP-1' }, CONTEXT);
      expect(denied.writeAudit.mock.calls[0][0].detail).toMatchObject({
        outcome: 'ERROR',
        code: ErrorCodes.NOT_FOUND,
        issueKey: 'SHOP-1',
      });
    });

    test('an audit write failure does not change a successful result', async () => {
      const deps = makeDeps({
        auditImpl: async () => {
          throw Object.assign(new Error('db down'), { code: 'DB_DOWN' });
        },
      });
      const handler = withToolGuard('get_thing', schema, jest.fn().mockResolvedValue('fine'), deps);

      await expect(handler({ issueKey: 'SHOP-1' }, CONTEXT)).resolves.toBe('fine');
      expect(errorSpy).toHaveBeenCalled();
    });

    test('an audit write failure does not mask the original error result', async () => {
      const deps = makeDeps({
        auditImpl: async () => {
          throw new Error('db down');
        },
      });
      const fn = async () => {
        throw new AppError(ErrorCodes.NOT_FOUND, 'Missing.');
      };
      const result = await withToolGuard('t', schema, fn, deps)({ issueKey: 'SHOP-1' }, CONTEXT);
      expect(result.error.code).toBe(ErrorCodes.NOT_FOUND);
    });
  });

  describe('safe errors (R-MCP-2.8)', () => {
    test('an unexpected error becomes a generic INTERNAL error with no stack or message leak', async () => {
      const deps = makeDeps();
      const fn = async () => {
        throw new Error('SELECT * FROM secrets failed at C:\\app\\db.js:10');
      };
      const handler = withToolGuard('get_thing', schema, fn, deps);

      const result = await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      expect(result).toEqual({
        error: { code: ErrorCodes.INTERNAL, message: 'Something went wrong. Please try again.' },
      });
      const text = JSON.stringify(result);
      expect(text).not.toContain('SELECT');
      expect(text).not.toContain('db.js');
      expect(text).not.toContain('stack');
      // The audit entry records the code only.
      expect(deps.writeAudit.mock.calls[0][0].detail.code).toBe(ErrorCodes.INTERNAL);
      expect(JSON.stringify(deps.writeAudit.mock.calls[0][0])).not.toContain('SELECT');
      // The console line is generic and does not include the error text.
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('SELECT');
    });

    test('error results contain only code and message', async () => {
      const handler = withToolGuard('t', schema, jest.fn(), makeDeps());
      const result = await handler({ issueKey: 'bad' }, CONTEXT);

      expect(Object.keys(result)).toEqual(['error']);
      expect(Object.keys(result.error).sort()).toEqual(['code', 'message']);
    });

    test('the guard never throws, even when the tool throws a non-Error value', async () => {
      const fn = async () => {
        throw 'plain string'; // eslint-disable-line no-throw-literal
      };
      const handler = withToolGuard('t', schema, fn, makeDeps());

      const result = await handler({ issueKey: 'SHOP-1' }, CONTEXT);

      expect(result.error.code).toBe(ErrorCodes.INTERNAL);
    });
  });
});
