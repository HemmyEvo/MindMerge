/**
 * Tests for the dev-tools gate (R-RE-7.1, R-RE-7.2).
 */
import { isDevToolsEnabled, assertDevToolsEnabled } from './devGate';
import { AppError, ErrorCodes } from '../lib/errors';

const VARIABLES = [undefined, 'false', 'true', 'TRUE', ' true', ''];
const ENV_TYPES = [undefined, null, '', 'DEVELOPMENT', 'STAGING', 'PRODUCTION', 'production', ' Production '];

// Only an exact 'true' plus a DEVELOPMENT/STAGING type may enable the tools.
function expected(variable, envType) {
  return variable === 'true' && (envType === 'DEVELOPMENT' || envType === 'STAGING');
}

describe('isDevToolsEnabled / assertDevToolsEnabled: full matrix', () => {
  for (const variable of VARIABLES) {
    for (const envType of ENV_TYPES) {
      const label = `variable=${JSON.stringify(variable)} environmentType=${JSON.stringify(envType)}`;
      test(label, () => {
        const env = variable === undefined ? {} : { SYMMETRY_DEV_TOOLS: variable };
        const context = { environmentType: envType };
        const want = expected(variable, envType);

        expect(isDevToolsEnabled(context, env)).toBe(want);
        if (want) {
          expect(() => assertDevToolsEnabled(context, env)).not.toThrow();
        } else {
          expect(() => assertDevToolsEnabled(context, env)).toThrow(AppError);
        }
      });
    }
  }
});

describe('edge cases', () => {
  const on = { SYMMETRY_DEV_TOOLS: 'true' };

  test.each([undefined, null, 'DEVELOPMENT', 42, true, []])('non-object context %p is disabled', (ctx) => {
    expect(isDevToolsEnabled(ctx, on)).toBe(false);
    expect(() => assertDevToolsEnabled(ctx, on)).toThrow(AppError);
  });

  test('context without environmentType is disabled (fails closed)', () => {
    expect(isDevToolsEnabled({}, on)).toBe(false);
  });

  test('non-string environmentType is disabled', () => {
    expect(isDevToolsEnabled({ environmentType: 1 }, on)).toBe(false);
  });

  test('case and whitespace are tolerated for environmentType only', () => {
    expect(isDevToolsEnabled({ environmentType: ' development ' }, on)).toBe(true);
  });

  test('defaults to process.env', () => {
    const saved = process.env.SYMMETRY_DEV_TOOLS;
    try {
      process.env.SYMMETRY_DEV_TOOLS = 'true';
      expect(isDevToolsEnabled({ environmentType: 'DEVELOPMENT' })).toBe(true);
      delete process.env.SYMMETRY_DEV_TOOLS;
      expect(isDevToolsEnabled({ environmentType: 'DEVELOPMENT' })).toBe(false);
    } finally {
      if (saved === undefined) delete process.env.SYMMETRY_DEV_TOOLS;
      else process.env.SYMMETRY_DEV_TOOLS = saved;
    }
  });

  test('FORBIDDEN error is generic and does not mention the variable', () => {
    let error;
    try {
      assertDevToolsEnabled({ environmentType: 'PRODUCTION' }, {});
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(error.message).not.toMatch(/SYMMETRY|DEV_TOOLS|variable|environment/i);
  });
});
