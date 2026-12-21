/**
 * Unit tests for the get_agreed_examples tool (mcp-tools spec, task 4.4).
 * Covers R-MCP-5.1 to R-MCP-5.4, R-MCP-2.6 and R-MCP-2.7.
 *
 * The repository, property reader and audit writer are fakes (no Forge runtime).
 */
import fs from 'fs';
import path from 'path';
import {
  createGetAgreedExamplesTool,
  NOT_DONE_WARNING,
  NOT_ALIGNED_WARNING,
} from './getAgreedExamples';
import { withToolGuard } from './withToolGuard';
import { issueKeySchema } from './schemas';
import { toClientShape } from '../services/agreedExamplesReader';

// A property as resolutionService stores it.
const PROPERTY = {
  schemaVersion: 1,
  roundId: 'r1',
  approvedBy: 'pm-1',
  approvedAt: '2026-11-12T10:00:00Z',
  supersedes: null,
  examples: [{ id: 'e1', questionId: 'q1', given: 'G', when: 'W', then: 'T' }],
};

function setup({ round = { id: 'r1', mode: 'LIVE', status: 'DONE' }, property = PROPERTY, readError } = {}) {
  const repo = {
    getActiveRoundId: jest.fn().mockResolvedValue(round ? round.id : null),
    getRound: jest.fn().mockResolvedValue(round),
  };
  // Use the real reader mapping so the test sees the real client shape.
  const readExamples = readError
    ? jest.fn().mockRejectedValue(readError)
    : jest.fn().mockImplementation(async () => toClientShape(property));
  const tool = createGetAgreedExamplesTool({ getRepo: () => repo, readExamples });
  const auditInfo = {};
  const run = () => tool({ accountId: 'acct-1', input: { issueKey: 'SHOP-1' }, auditInfo });
  return { repo, readExamples, tool, run, auditInfo };
}

describe('get_agreed_examples', () => {
  test('returns the stored examples with no warning when the round is DONE (R-MCP-5.1, 5.4)', async () => {
    const { run, readExamples, auditInfo } = setup();
    const result = await run();

    expect(readExamples).toHaveBeenCalledWith({ issueKey: 'SHOP-1' });
    expect(result).toEqual({
      issueKey: 'SHOP-1',
      roundId: 'r1',
      roundStatus: 'DONE',
      approvedBy: 'pm-1',
      approvedAt: '2026-11-12T10:00:00Z',
      schemaVersion: 1,
      version: 1,
      examples: [{ id: 'e1', questionId: 'q1', given: 'G', when: 'W', then: 'T' }],
    });
    expect(result).not.toHaveProperty('warning');
    expect(auditInfo).toEqual({ roundId: 'r1', mode: 'LIVE' });
  });

  test.each(['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING'])(
    'adds the warning and the status when the latest round is %s (R-MCP-5.2)',
    async (status) => {
      const result = await setup({ round: { id: 'r2', mode: 'LIVE', status } }).run();
      expect(result.warning).toBe(NOT_DONE_WARNING);
      expect(result.warning).toBe('The alignment is not finished. Examples may be missing or out of date.');
      expect(result.roundStatus).toBe(status);
      // The examples still come from the property; roundId is the approved round.
      expect(result.roundId).toBe('r1');
    },
  );

  test('warns with status NONE when examples exist but no LIVE round is found (R-MCP-5.2)', async () => {
    const result = await setup({ round: null }).run();
    expect(result.roundStatus).toBe('NONE');
    expect(result.warning).toBe(NOT_DONE_WARNING);
  });

  test('returns an empty list and a not-aligned warning when no property exists (R-MCP-5.3)', async () => {
    const result = await setup({ property: null }).run();
    expect(result).toEqual({
      issueKey: 'SHOP-1',
      roundId: 'r1',
      roundStatus: 'DONE',
      warning: NOT_ALIGNED_WARNING,
      examples: [],
    });
    expect(NOT_ALIGNED_WARNING).toMatch(/not been aligned/);
  });

  test('treats a malformed property as not aligned (R-MCP-5.3)', async () => {
    const result = await setup({ property: { nonsense: true }, round: null }).run();
    expect(result.examples).toEqual([]);
    expect(result.warning).toBe(NOT_ALIGNED_WARNING);
    expect(result.roundId).toBeNull();
    expect(result.roundStatus).toBe('NONE');
  });

  test('a Judge round in the index is ignored (R-MCP-2.7)', async () => {
    const { run, auditInfo } = setup({ round: { id: 'j1', mode: 'JUDGE', status: 'DONE' } });
    const result = await run();
    expect(result.roundStatus).toBe('NONE');
    expect(auditInfo).toEqual({});
  });

  test('flags a property with a newer schema version', async () => {
    const result = await setup({ property: { ...PROPERTY, schemaVersion: 99 } }).run();
    expect(result.unsupportedSchemaVersion).toBe(true);
    expect(result.schemaVersion).toBe(99);
  });

  test('never contains answer data, even if the property carries extra keys (R-MCP-2.6)', async () => {
    const property = { ...PROPERTY, answers: [{ text: 'SECRET answer' }], examples: [{ ...PROPERTY.examples[0], answer: 'SECRET' }] };
    expect(JSON.stringify(await setup({ property }).run())).not.toContain('SECRET');
  });

  test('propagates reader errors so the guard can map them', async () => {
    await expect(setup({ readError: new Error('boom') }).run()).rejects.toThrow('boom');
  });
});

describe('get_agreed_examples through withToolGuard', () => {
  test('writes one audit entry linked to the round and ignores a payload accountId', async () => {
    const { tool } = setup();
    const deps = {
      jiraClient: { getIssue: jest.fn().mockResolvedValue({ ok: true, status: 200 }) },
      writeAudit: jest.fn().mockResolvedValue({}),
    };
    const handler = withToolGuard('get_agreed_examples', issueKeySchema, tool, deps);

    const result = await handler({ issueKey: 'shop-1', accountId: 'attacker' }, { accountId: 'acct-1' });

    expect(result.roundStatus).toBe('DONE');
    expect(deps.writeAudit).toHaveBeenCalledTimes(1);
    expect(deps.writeAudit.mock.calls[0][0].roundId).toBe('r1');
  });
});

describe('symmetry-mcp-tools.js wiring', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'symmetry-mcp-tools.js'), 'utf8');

  test('exports getAgreedExamplesHandler from the mcp module, not the stub', () => {
    expect(source).toMatch(/export \{ getAgreedExamplesHandler \} from '\.\/mcp\/getAgreedExamples'/);
    expect(source).not.toMatch(/getAgreedExamplesHandler = createStubHandler/);
  });
});
