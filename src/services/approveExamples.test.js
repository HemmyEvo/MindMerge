/**
 * Tests for approveExamples (R-CE-5.2 to R-CE-5.7, R-CE-4.7) and its resolver.
 * In-memory fakes only: no Forge runtime, no network, no AI. The Jira writer
 * is injected, so these tests never touch @forge/api.
 */
import { createResolutionService, AGREED_EXAMPLES_SCHEMA_VERSION } from './resolutionService';
import { AppError } from '../lib/errors';
import { MAX_PROPERTY_CHARS } from './jiraWriter';
import { setRepository } from '../storage/repository';
import { approveExamples as approveResolver } from '../resolvers/index';
import { MAX_GIVEN_LENGTH, MAX_WHEN_LENGTH, MAX_THEN_LENGTH } from '../ai/tasks/exampleDrafter';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';
const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
const ex = (questionId, position, extra = {}) => ({
  questionId,
  position,
  given: `given ${questionId}-${position}`,
  when: `when ${questionId}-${position}`,
  then: `then ${questionId}-${position}`,
  origin: 'AI',
  ...extra,
});

function makeRepo({ status = 'RESOLVING', mode = 'LIVE', drafting = { state: 'READY' }, examples } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1', drafting };
  const audits = [];
  const questions = [
    { id: 'q1', text: 'First?', position: 1 },
    { id: 'q2', text: 'Second?', position: 2 },
  ];
  const stored = (examples || [ex('q1', 1), ex('q1', 2), ex('q2', 1)]).map((e) => ({
    ...e,
    id: `r1:${e.questionId}:${e.position}`,
    roundId: 'r1',
  }));
  const repo = {
    getRound: jest.fn(async (id) => (id === 'r1' ? { ...round } : null)),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    getQuestions: jest.fn(async () => questions),
    listExamples: jest.fn(async () => stored),
    appendAudit: jest.fn(async (e) => { audits.push(e); return e; }),
  };
  return { repo, audits, getRound: () => round };
}

function setup({ writer, ...opts } = {}) {
  const fake = makeRepo(opts);
  const audit = jest.fn(async (entry) => { fake.audits.push(entry); });
  const w = {
    readAgreedExamples: jest.fn(async () => null),
    writeAgreedExamples: jest.fn(async () => ({ ok: true, created: true })),
    ...writer,
  };
  const service = createResolutionService({ repo: fake.repo, audit, now: () => NOW, enqueue: jest.fn(), writer: w });
  return { service, writer: w, audit, ...fake };
}

const approve = (service, accountId = 'pm-1') => service.approveExamples({ roundId: 'r1', accountId });

describe('approveExamples: access and state', () => {
  test.each(['dev-1', 'stranger'])('non-PM %s gets FORBIDDEN, audited, no Jira call', async (actor) => {
    const { service, writer, audits, getRound } = setup();
    await expect(approve(service, actor)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(audits[0]).toMatchObject({ action: 'RESOLUTION_REJECTED', detail: { reason: 'NOT_PM' } });
    expect(writer.readAgreedExamples).not.toHaveBeenCalled();
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(getRound().status).toBe('RESOLVING');
  });

  test.each(STATUSES.filter((s) => s !== 'RESOLVING'))('PM on a %s round gets INVALID_STATE and nothing is written', async (status) => {
    const { service, writer, repo, audits } = setup({ status });
    await expect(approve(service)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(audits[0].detail).toMatchObject({ reason: 'ROUND_NOT_RESOLVING', status });
  });

  test('non-PM learns nothing about status: FORBIDDEN even on a DONE round', async () => {
    const { service } = setup({ status: 'DONE' });
    await expect(approve(service, 'stranger')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('drafting QUEUED blocks approval', async () => {
    const { service, writer, audits } = setup({ drafting: { state: 'QUEUED' } });
    await expect(approve(service)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(audits[0].detail.reason).toBe('DRAFTING_IN_PROGRESS');
  });

  test('ENQUEUE_FAILED drafting does not block approval', async () => {
    const { service } = setup({ drafting: { state: 'ENQUEUE_FAILED' } });
    await expect(approve(service)).resolves.toMatchObject({ status: 'DONE' });
  });
});

describe('approveExamples: validation', () => {
  test('zero examples -> INVALID_INPUT with details, no write', async () => {
    const { service, writer } = setup({ examples: [] });
    const err = await approve(service).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('INVALID_INPUT');
    expect(err.details).toHaveLength(1);
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
  });

  test.each([
    ['empty given', { given: '   ' }],
    ['given too long', { given: 'g'.repeat(MAX_GIVEN_LENGTH + 1) }],
    ['when too long', { when: 'w'.repeat(MAX_WHEN_LENGTH + 1) }],
    ['then too long', { then: 't'.repeat(MAX_THEN_LENGTH + 1) }],
  ])('invalid example (%s) -> INVALID_INPUT naming the example', async (_label, override) => {
    const { service, writer, repo } = setup({ examples: [ex('q1', 1), ex('q2', 1, override)] });
    const err = await approve(service).catch((e) => e);
    expect(err.code).toBe('INVALID_INPUT');
    expect(err.details).toEqual([expect.objectContaining({ exampleId: 'r1:q2:1', questionId: 'q2' })]);
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(repo.saveRound).not.toHaveBeenCalled();
  });

  test('too large for the Jira property -> INVALID_INPUT before any write', async () => {
    // Every example is within the field limits, but control characters grow
    // to 6 characters each when JSON-encoded, so 12 of them exceed 32768.
    const ctrl = (n) => '\u0001'.repeat(n);
    const many = Array.from({ length: 12 }, (_, i) =>
      ex(i % 2 ? 'q1' : 'q2', Math.floor(i / 2) + 1, {
        given: ctrl(MAX_GIVEN_LENGTH),
        when: ctrl(MAX_WHEN_LENGTH),
        then: ctrl(MAX_THEN_LENGTH),
      })
    );
    const { service, writer, repo } = setup({ examples: many });
    const err = await approve(service).catch((e) => e);
    expect(err.code).toBe('INVALID_INPUT');
    expect(err.message).toMatch(/too large/i);
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(MAX_PROPERTY_CHARS).toBe(32768);
  });
});

describe('approveExamples: property shape and success', () => {
  test('writes the exact design shape, then RESOLVING -> DONE with approver audited', async () => {
    const { service, writer, getRound, audits } = setup();
    const res = await approve(service);

    expect(writer.writeAgreedExamples).toHaveBeenCalledTimes(1);
    const arg = writer.writeAgreedExamples.mock.calls[0][0];
    expect(arg.issueKey).toBe('KAN-1');
    expect(arg.round).toMatchObject({ id: 'r1', mode: 'LIVE' });
    expect(arg.property).toEqual({
      schemaVersion: AGREED_EXAMPLES_SCHEMA_VERSION,
      version: 1,
      roundId: 'r1',
      status: 'DONE',
      approvedBy: 'pm-1',
      approvedAt: NOW,
      supersedes: null,
      examples: [
        { id: 'r1:q1:1', questionId: 'q1', given: 'given q1-1', when: 'when q1-1', then: 'then q1-1' },
        { id: 'r1:q1:2', questionId: 'q1', given: 'given q1-2', when: 'when q1-2', then: 'then q1-2' },
        { id: 'r1:q2:1', questionId: 'q2', given: 'given q2-1', when: 'when q2-1', then: 'then q2-1' },
      ],
    });

    expect(res).toEqual({ roundId: 'r1', status: 'DONE', approvedBy: 'pm-1', approvedAt: NOW, supersedes: null, version: 1, sandbox: false });
    expect(getRound()).toMatchObject({
      status: 'DONE', approvedBy: 'pm-1', approvedAt: NOW, writeBack: { state: 'WRITTEN', at: NOW },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'EXAMPLES_APPROVED',
      actorType: 'HUMAN',
      actorAccountId: 'pm-1',
      roundId: 'r1',
      idempotencyKey: 'examples-approved',
      detail: { approvedBy: 'pm-1', approvedAt: NOW, examples: 3, questions: 2, supersedes: null, sandbox: false },
    });
  });

  test('trims example text before writing', async () => {
    const { service, writer } = setup({ examples: [ex('q1', 1, { given: '  padded given  ' })] });
    await approve(service);
    expect(writer.writeAgreedExamples.mock.calls[0][0].property.examples[0].given).toBe('padded given');
  });

  test('double click after DONE -> INVALID_STATE and no second write', async () => {
    const { service, writer } = setup();
    await approve(service);
    await expect(approve(service)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(writer.writeAgreedExamples).toHaveBeenCalledTimes(1);
  });
});

describe('approveExamples: supersedes (R-CE-5.6)', () => {
  const supersedesOf = (writer) => writer.writeAgreedExamples.mock.calls[0][0].property.supersedes;

  test('no existing property -> null', async () => {
    const { service, writer } = setup();
    await approve(service);
    expect(writer.readAgreedExamples).toHaveBeenCalledWith('KAN-1');
    expect(supersedesOf(writer)).toBeNull();
  });

  test('existing property from a previous round -> that round id', async () => {
    const { service, writer, audits } = setup({
      writer: { readAgreedExamples: jest.fn(async () => ({ roundId: 'r0', supersedes: 'r-1' })) },
    });
    const res = await approve(service);
    expect(supersedesOf(writer)).toBe('r0');
    expect(res.supersedes).toBe('r0');
    expect(audits[0].detail.supersedes).toBe('r0');
  });

  test('existing property from the SAME round (retry) -> keeps its older supersedes, never itself', async () => {
    const same = setup({ writer: { readAgreedExamples: jest.fn(async () => ({ roundId: 'r1', supersedes: 'r0' })) } });
    await approve(same.service);
    expect(supersedesOf(same.writer)).toBe('r0');

    const first = setup({ writer: { readAgreedExamples: jest.fn(async () => ({ roundId: 'r1', supersedes: null })) } });
    await approve(first.service);
    expect(supersedesOf(first.writer)).toBeNull();
  });

  test('malformed existing property is ignored (null)', async () => {
    const { service, writer } = setup({ writer: { readAgreedExamples: jest.fn(async () => 'garbage') } });
    await approve(service);
    expect(supersedesOf(writer)).toBeNull();
  });

  test('read failure is fail-safe: no write, round stays RESOLVING, FAILED recorded and audited', async () => {
    const { service, writer, getRound, audits } = setup({
      writer: { readAgreedExamples: jest.fn(async () => { throw new AppError('INTERNAL', 'Could not read the agreed examples. Please try again.'); }) },
    });
    await expect(approve(service)).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(getRound()).toMatchObject({ status: 'RESOLVING', writeBack: { state: 'FAILED', at: NOW } });
    expect(audits[0]).toMatchObject({ action: 'EXAMPLES_APPROVAL_FAILED', detail: { stage: 'READ_PREVIOUS', code: 'INTERNAL' } });
  });
});

describe('approveExamples: write failure and retry (R-CE-5.5)', () => {
  test('failure keeps RESOLVING, records FAILED, audits code only, rethrows safe error; retry succeeds', async () => {
    const writeAgreedExamples = jest
      .fn()
      .mockRejectedValueOnce(new AppError('INTERNAL', 'Could not save the agreed examples to Jira. Please try again.'))
      .mockResolvedValueOnce({ ok: true, created: false });
    const { service, getRound, audits, writer } = setup({ writer: { writeAgreedExamples } });

    const err = await approve(service).catch((e) => e);
    expect(err).toMatchObject({ code: 'INTERNAL', message: expect.stringMatching(/try again/i) });
    expect(getRound()).toMatchObject({ status: 'RESOLVING', writeBack: { state: 'FAILED', at: NOW } });
    expect(getRound().approvedBy).toBeUndefined();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'EXAMPLES_APPROVAL_FAILED', actorAccountId: 'pm-1', detail: { stage: 'WRITE', code: 'INTERNAL' },
    });
    expect(Object.keys(audits[0].detail).sort()).toEqual(['code', 'stage']);

    // Retry from the same state.
    await expect(approve(service)).resolves.toMatchObject({ status: 'DONE' });
    expect(writer.writeAgreedExamples).toHaveBeenCalledTimes(2);
    expect(getRound()).toMatchObject({ status: 'DONE', writeBack: { state: 'WRITTEN' } });
    expect(audits.map((a) => a.action)).toEqual(['EXAMPLES_APPROVAL_FAILED', 'EXAMPLES_APPROVED']);
  });

  test('FORBIDDEN from the permission check is surfaced and keeps RESOLVING', async () => {
    const { service, getRound } = setup({
      writer: { writeAgreedExamples: jest.fn(async () => { throw new AppError('FORBIDDEN', 'You need permission to edit this issue to approve examples.'); }) },
    });
    await expect(approve(service)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(getRound().status).toBe('RESOLVING');
  });

  test('an unexpected raw error becomes a generic INTERNAL and its text is never exposed', async () => {
    const { service, audits } = setup({
      writer: { writeAgreedExamples: jest.fn(async () => { throw new Error('secret body from Jira'); }) },
    });
    const err = await approve(service).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('INTERNAL');
    expect(err.message).not.toMatch(/secret/);
    expect(JSON.stringify(audits)).not.toMatch(/secret/);
  });
});

describe('approveExamples: JUDGE rounds (R-CE-5.7)', () => {
  test('never calls the writer, still reaches DONE in the sandbox, audit is sandbox-flagged', async () => {
    const { service, writer, getRound, audits } = setup({ mode: 'JUDGE' });
    const res = await approve(service);

    expect(writer.readAgreedExamples).not.toHaveBeenCalled();
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(res).toMatchObject({ status: 'DONE', sandbox: true, supersedes: null });
    expect(getRound()).toMatchObject({ status: 'DONE', approvedBy: 'pm-1', writeBack: { state: 'SKIPPED_SANDBOX' } });
    expect(audits[0]).toMatchObject({
      action: 'EXAMPLES_APPROVED', mode: 'JUDGE', detail: { sandbox: true, approvedBy: 'pm-1', examples: 3 },
    });
  });

  test('JUDGE still enforces PM-only, status and at-least-one-example', async () => {
    await expect(approve(setup({ mode: 'JUDGE' }).service, 'stranger')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(approve(setup({ mode: 'JUDGE', status: 'REVEALED' }).service)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(approve(setup({ mode: 'JUDGE', examples: [] }).service)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('approveExamples resolver identity', () => {
  const ctx = (accountId) => ({ accountId, cloudId: 'c1', extension: { issue: { key: 'KAN-1' } } });

  test('a stranger cannot approve by claiming to be the PM in the payload', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const res = await approveResolver({ context: ctx('stranger'), payload: { roundId: 'r1', accountId: 'pm-1' } });
    expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(fake.getRound().status).toBe('RESOLVING');
  });

  test('missing round id -> INVALID_INPUT; no caller id -> error', async () => {
    setRepository(makeRepo().repo);
    expect((await approveResolver({ context: ctx('pm-1'), payload: {} })).error).toMatchObject({ code: 'INVALID_INPUT' });
    expect((await approveResolver({ context: {}, payload: { roundId: 'r1' } })).error).toBeDefined();
  });
});
