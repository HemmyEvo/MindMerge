/**
 * Tests for updateExample / addExample / removeExample (R-CE-4.6, R-CE-4.7),
 * their resolvers, and the examples/drafting part of getRoundState.
 * In-memory fakes only: no Forge runtime, no network, no AI.
 */
import { createResolutionService } from './resolutionService';
import { createRoundService } from './roundService';
import { setRepository } from '../storage/repository';
import {
  updateExample as updateResolver,
  addExample as addResolver,
  removeExample as removeResolver,
} from '../resolvers/index';
import { MAX_GIVEN_LENGTH, MAX_WHEN_LENGTH, MAX_THEN_LENGTH, MAX_EXAMPLES } from '../ai/tasks/exampleDrafter';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';
const ex = (questionId, position, extra = {}) => ({
  questionId,
  position,
  given: `given ${questionId}-${position}`,
  when: `when ${questionId}-${position}`,
  then: `then ${questionId}-${position}`,
  origin: 'AI',
  ...extra,
});

function makeRepo({ status = 'RESOLVING', drafting = { state: 'READY', origin: 'AI', generation: 1 }, examples } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status, pmAccountId: 'pm-1', drafting };
  const audits = [];
  const questions = [
    { id: 'q1', text: 'First?', position: 1 },
    { id: 'q2', text: 'Second?', position: 2 },
  ];
  // Stored like the real repo: ids derived from the position.
  let stored = (examples || [ex('q1', 1), ex('q1', 2), ex('q1', 3), ex('q2', 1)]).map((e) => ({
    ...e,
    id: `r1:${e.questionId}:${e.position}`,
    roundId: 'r1',
  }));
  const repo = {
    getRound: jest.fn(async (id) => (id === 'r1' ? { ...round } : null)),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    getQuestions: jest.fn(async () => questions),
    getPlayers: jest.fn(async () => [
      { id: 'p-pm', accountId: 'pm-1', role: 'PM' },
      { id: 'p-dev', accountId: 'dev-1', role: 'DEV' },
    ]),
    getAnswers: jest.fn(async () => []),
    listComparisons: jest.fn(async () => []),
    listExamples: jest.fn(async () => stored),
    // Stored decision records carry extra server fields (id, roundId, sandbox).
    listDecisions: jest.fn(async () => [
      { id: 'r1:q1', roundId: 'r1', questionId: 'q1', chosenAnswerId: 'a1', customText: 'copied answer', sandbox: false },
      { id: 'r1:q2', roundId: 'r1', questionId: 'q2', chosenAnswerId: null, customText: 'my own words', sandbox: false },
    ]),
    saveExamples: jest.fn(async (roundId, list) => {
      stored = list.map((e) => ({ ...e, id: `${roundId}:${e.questionId}:${e.position}`, roundId }));
      return stored;
    }),
    appendAudit: jest.fn(async (e) => { audits.push(e); return e; }),
  };
  return { repo, audits, getRound: () => round, getStored: () => stored };
}

function setup(opts = {}) {
  const fake = makeRepo(opts);
  const audit = jest.fn(async (entry) => { fake.audits.push(entry); });
  const service = createResolutionService({ repo: fake.repo, audit, now: () => NOW, enqueue: jest.fn() });
  return { service, ...fake };
}

const NEW = { given: '  a new given ', when: ' a new when', then: 'a new then  ' };

describe('updateExample', () => {
  test('edits by current id, trims, marks origin PM, and audits the original', async () => {
    const { service, getStored, audits } = setup();
    const res = await service.updateExample({ roundId: 'r1', exampleId: 'r1:q1:2', ...NEW, accountId: 'pm-1' });

    expect(res.changed).toBe(true);
    expect(res.example).toEqual({
      id: 'r1:q1:2', questionId: 'q1', position: 2, given: 'a new given', when: 'a new when', then: 'a new then', origin: 'PM',
    });
    expect(getStored().find((e) => e.id === 'r1:q1:2')).toMatchObject({ given: 'a new given', origin: 'PM' });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'EXAMPLE_EDITED',
      actorType: 'HUMAN',
      actorAccountId: 'pm-1',
      detail: {
        exampleId: 'r1:q1:2',
        originalOrigin: 'AI',
        originalGiven: 'given q1-2',
        originalWhen: 'when q1-2',
        originalThen: 'then q1-2',
        newGiven: 'a new given',
      },
    });
  });

  test('unchanged text (after trimming) is a no-op: no save, no audit', async () => {
    const { service, repo, audits } = setup();
    const res = await service.updateExample({
      roundId: 'r1', exampleId: 'r1:q1:1', given: ' given q1-1 ', when: 'when q1-1', then: 'then q1-1', accountId: 'pm-1',
    });
    expect(res.changed).toBe(false);
    expect(repo.saveExamples).not.toHaveBeenCalled();
    expect(audits).toHaveLength(0);
  });

  test('unknown example id is NOT_FOUND', async () => {
    const { service } = setup();
    await expect(
      service.updateExample({ roundId: 'r1', exampleId: 'r1:q1:9', ...NEW, accountId: 'pm-1' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test.each([
    ['given', { given: '   ' }],
    ['when', { when: '' }],
    ['then', { then: undefined }],
    ['given too long', { given: 'x'.repeat(MAX_GIVEN_LENGTH + 1) }],
    ['when too long', { when: 'x'.repeat(MAX_WHEN_LENGTH + 1) }],
    ['then too long', { then: 'x'.repeat(MAX_THEN_LENGTH + 1) }],
  ])('invalid %s is INVALID_INPUT and nothing is saved', async (_name, override) => {
    const { service, repo, audits } = setup();
    await expect(
      service.updateExample({ roundId: 'r1', exampleId: 'r1:q1:1', ...NEW, ...override, accountId: 'pm-1' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveExamples).not.toHaveBeenCalled();
    expect(audits).toHaveLength(0);
  });

  test('fields at exactly the limits are accepted', async () => {
    const { service } = setup();
    await expect(
      service.updateExample({
        roundId: 'r1', exampleId: 'r1:q1:1', accountId: 'pm-1',
        given: 'g'.repeat(MAX_GIVEN_LENGTH), when: 'w'.repeat(MAX_WHEN_LENGTH), then: 't'.repeat(MAX_THEN_LENGTH),
      })
    ).resolves.toMatchObject({ changed: true });
  });
});

describe('addExample', () => {
  test('appends to the end of the question, origin PM, no other id changes', async () => {
    const { service, getStored, audits } = setup();
    const res = await service.addExample({ roundId: 'r1', questionId: 'q2', ...NEW, accountId: 'pm-1' });

    expect(res.example).toMatchObject({ id: 'r1:q2:2', questionId: 'q2', position: 2, origin: 'PM', given: 'a new given' });
    expect(res.examples.map((e) => e.id)).toEqual(['r1:q1:1', 'r1:q1:2', 'r1:q1:3', 'r1:q2:1', 'r1:q2:2']);
    expect(getStored()).toHaveLength(5);
    expect(audits[0]).toMatchObject({ action: 'EXAMPLE_ADDED', actorAccountId: 'pm-1', detail: { exampleId: 'r1:q2:2', questionId: 'q2', count: 5 } });
  });

  test('can add to a question that has no examples yet', async () => {
    const { service } = setup({ examples: [ex('q1', 1)] });
    const res = await service.addExample({ roundId: 'r1', questionId: 'q2', ...NEW, accountId: 'pm-1' });
    expect(res.example.id).toBe('r1:q2:1');
  });

  test('questionId must belong to this round', async () => {
    const { service, repo } = setup();
    await expect(
      service.addExample({ roundId: 'r1', questionId: 'other-round:q1', ...NEW, accountId: 'pm-1' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.addExample({ roundId: 'r1', ...NEW, accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveExamples).not.toHaveBeenCalled();
  });

  test('empty fields are INVALID_INPUT', async () => {
    const { service } = setup();
    await expect(
      service.addExample({ roundId: 'r1', questionId: 'q1', ...NEW, then: '  ', accountId: 'pm-1' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test(`refuses a ${MAX_EXAMPLES + 1}th example`, async () => {
    const full = Array.from({ length: MAX_EXAMPLES }, (_, i) => ex('q1', i + 1));
    const { service, repo } = setup({ examples: full });
    await expect(
      service.addExample({ roundId: 'r1', questionId: 'q2', ...NEW, accountId: 'pm-1' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveExamples).not.toHaveBeenCalled();
  });
});

describe('removeExample', () => {
  test('removes by current id, renumbers the question, and audits the original', async () => {
    const { service, getStored, audits } = setup();
    const res = await service.removeExample({ roundId: 'r1', exampleId: 'r1:q1:1', accountId: 'pm-1' });

    expect(res.removed).toBe('r1:q1:1');
    expect(res.examples.map((e) => e.id)).toEqual(['r1:q1:1', 'r1:q1:2', 'r1:q2:1']);
    // The old position-2 example is now position 1.
    expect(getStored().find((e) => e.id === 'r1:q1:1').given).toBe('given q1-2');
    expect(audits[0]).toMatchObject({
      action: 'EXAMPLE_REMOVED',
      detail: { exampleId: 'r1:q1:1', originalGiven: 'given q1-1', originalThen: 'then q1-1', count: 3 },
    });
  });

  test('a question may end with zero examples', async () => {
    const { service, getStored } = setup();
    await service.removeExample({ roundId: 'r1', exampleId: 'r1:q2:1', accountId: 'pm-1' });
    expect(getStored().some((e) => e.questionId === 'q2')).toBe(false);
  });

  test('after a shift the last old id no longer exists (NOT_FOUND)', async () => {
    const { service } = setup();
    await service.removeExample({ roundId: 'r1', exampleId: 'r1:q1:1', accountId: 'pm-1' });
    await expect(service.removeExample({ roundId: 'r1', exampleId: 'r1:q1:3', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe.each([
  ['updateExample', { exampleId: 'r1:q1:1', ...NEW }],
  ['addExample', { questionId: 'q1', ...NEW }],
  ['removeExample', { exampleId: 'r1:q1:1' }],
])('%s guards', (method, args) => {
  test.each(['dev-1', 'stranger'])('non-PM %s is FORBIDDEN, audited, nothing saved', async (actor) => {
    const { service, repo, audits } = setup();
    await expect(service[method]({ roundId: 'r1', ...args, accountId: actor })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.saveExamples).not.toHaveBeenCalled();
    expect(audits[0]).toMatchObject({ action: 'RESOLUTION_REJECTED', detail: { reason: 'NOT_PM' } });
  });

  test.each(['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'DONE'])('PM on a %s round is INVALID_STATE', async (status) => {
    const { service, repo, audits } = setup({ status });
    await expect(service[method]({ roundId: 'r1', ...args, accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(repo.saveExamples).not.toHaveBeenCalled();
    expect(audits[0].detail.reason).toBe('ROUND_NOT_RESOLVING');
  });

  test('a non-PM on a non-RESOLVING round still gets FORBIDDEN (PM check first)', async () => {
    const { service } = setup({ status: 'OPEN' });
    await expect(service[method]({ roundId: 'r1', ...args, accountId: 'stranger' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('is blocked with INVALID_STATE while drafting is QUEUED', async () => {
    const { service, repo, audits } = setup({ drafting: { state: 'QUEUED' } });
    await expect(service[method]({ roundId: 'r1', ...args, accountId: 'pm-1' })).rejects.toMatchObject({
      code: 'INVALID_STATE',
      message: expect.stringMatching(/still being drafted/),
    });
    expect(repo.saveExamples).not.toHaveBeenCalled();
    expect(audits[0].detail.reason).toBe('DRAFTING_IN_PROGRESS');
  });

  test('is allowed after ENQUEUE_FAILED (no worker pending)', async () => {
    const { service } = setup({ drafting: { state: 'ENQUEUE_FAILED' } });
    await expect(service[method]({ roundId: 'r1', ...args, accountId: 'pm-1' })).resolves.toBeDefined();
  });

  test('JUDGE rounds are allowed and audited as JUDGE', async () => {
    const fake = makeRepo();
    fake.repo.getRound.mockImplementation(async () => ({ ...fake.getRound(), mode: 'JUDGE' }));
    const audit = jest.fn(async (e) => { fake.audits.push(e); });
    const service = createResolutionService({ repo: fake.repo, audit, now: () => NOW, enqueue: jest.fn() });
    await service[method]({ roundId: 'r1', ...args, accountId: 'pm-1' });
    expect(fake.audits[0].mode).toBe('JUDGE');
  });
});

describe('example resolvers use the caller identity from the context', () => {
  const ctx = (accountId) => ({ accountId, cloudId: 'c1', extension: { issue: { key: 'KAN-1' } } });
  afterEach(() => setRepository(null));

  test('a stranger claiming to be the PM in the payload is FORBIDDEN for all three', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const payload = { roundId: 'r1', accountId: 'pm-1', exampleId: 'r1:q1:1', questionId: 'q1', ...NEW };
    for (const resolver of [updateResolver, addResolver, removeResolver]) {
      const res = await resolver({ context: ctx('stranger'), payload });
      expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(fake.repo.saveExamples).not.toHaveBeenCalled();
  });

  test('the real PM succeeds and the audit row carries the context account id', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const res = await updateResolver({ context: ctx('pm-1'), payload: { roundId: 'r1', exampleId: 'r1:q1:1', ...NEW } });
    expect(res.error).toBeUndefined();
    expect(res.example.origin).toBe('PM');
    expect(fake.audits.some((a) => a.action === 'EXAMPLE_EDITED' && a.actorAccountId === 'pm-1')).toBe(true);
  });
});

describe('getRoundState examples and drafting visibility', () => {
  function stateService(status, drafting) {
    const fake = makeRepo({ status, drafting });
    fake.repo.getActiveRoundId = async () => 'r1';
    const service = createRoundService({
      repo: fake.repo,
      enqueue: jest.fn(),
      audit: jest.fn(async () => ({})),
      now: () => NOW,
      newId: () => 'x',
      getContext: jest.fn(),
      computeRisk: jest.fn(),
    });
    return { service, fake };
  }

  test('DONE exposes approvedBy/approvedAt on round; RESOLVING does not (R-CE-6.1)', async () => {
    const done = stateService('DONE', { state: 'READY', origin: 'AI' });
    done.fake.repo.getRound = async () => ({
      id: 'r1', issueKey: 'KAN-1', mode: 'LIVE', status: 'DONE', pmAccountId: 'pm-1',
      approvedBy: 'pm-1', approvedAt: '2024-05-01T10:00:00.000Z', writeBack: { state: 'WRITTEN' },
    });
    const res = await done.service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });
    expect(res.round.approvedBy).toBe('pm-1');
    expect(res.round.approvedAt).toBe('2024-05-01T10:00:00.000Z');

    const resolving = stateService('RESOLVING', { state: 'READY', origin: 'AI' });
    const r2 = await resolving.service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });
    expect(r2.round).not.toHaveProperty('approvedBy');
    expect(r2.round).not.toHaveProperty('approvedAt');
  });

  test.each(['RESOLVING', 'DONE'])('%s: PM and players get examples and a client-safe drafting object', async (status) => {
    const { service, fake } = stateService(status, { state: 'READY', origin: 'AI', generation: 3, secret: 'x' });
    // Stored records carry extra server fields; they must not reach the client.
    const stored = fake.getStored().map((e) => ({ ...e, sandbox: false }));
    fake.repo.listExamples.mockImplementation(async () => stored);

    for (const accountId of ['pm-1', 'dev-1']) {
      const res = await service.getRoundState({ roundId: 'r1', accountId });
      expect(res.examples).toHaveLength(4);
      expect(res.examples[0]).toEqual({
        id: 'r1:q1:1', questionId: 'q1', position: 1, given: 'given q1-1', when: 'when q1-1', then: 'then q1-1', origin: 'AI',
      });
      expect(res.drafting).toEqual({ state: 'READY', origin: 'AI' });
    }
  });

  test.each(['RESOLVING', 'DONE'])('%s: the PM gets client-safe decisions, players do not', async (status) => {
    const { service, fake } = stateService(status, { state: 'READY', origin: 'AI' });

    const pm = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(pm.decisions).toEqual([
      { questionId: 'q1', chosenAnswerId: 'a1', customText: 'copied answer' },
      { questionId: 'q2', chosenAnswerId: null, customText: 'my own words' },
    ]);

    const dev = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });
    expect(dev).not.toHaveProperty('decisions');
    expect(fake.repo.listDecisions).toHaveBeenCalledTimes(1); // only the PM call read them
  });

  test.each(['OPEN', 'CLOSED', 'REVEALED'])('%s: decisions are neither returned nor read', async (status) => {
    const { service, fake } = stateService(status, undefined);
    const res = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(res).not.toHaveProperty('decisions');
    expect(fake.repo.listDecisions).not.toHaveBeenCalled();
  });

  test('RESOLVING with a queued job reports the drafting state', async () => {
    const { service } = stateService('RESOLVING', { state: 'QUEUED' });
    const res = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });
    expect(res.drafting).toEqual({ state: 'QUEUED', origin: null });
  });

  test.each(['OPEN', 'CLOSED', 'REVEALED'])('%s: no examples or drafting keys, and the store is not read', async (status) => {
    const { service, fake } = stateService(status, undefined);
    const res = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(res).not.toHaveProperty('examples');
    expect(res).not.toHaveProperty('drafting');
    expect(fake.repo.listExamples).not.toHaveBeenCalled();
  });

  test('round.writeBack is PM-only, field by field (R-CE-5.5)', async () => {
    const { service, fake } = stateService('RESOLVING', { state: 'READY' });
    const base = await fake.repo.getRound('r1');
    fake.repo.getRound.mockImplementation(async () => ({
      ...base,
      writeBack: { state: 'FAILED', at: NOW, secret: 'x' },
    }));

    const pm = await service.getRoundState({ roundId: 'r1', accountId: 'pm-1' });
    expect(pm.round.writeBack).toEqual({ state: 'FAILED', at: NOW });

    const dev = await service.getRoundState({ roundId: 'r1', accountId: 'dev-1' });
    expect(dev.round).not.toHaveProperty('writeBack');
  });

  test('an outsider still gets FORBIDDEN in RESOLVING', async () => {
    const { service } = stateService('RESOLVING', { state: 'READY' });
    await expect(service.getRoundState({ roundId: 'r1', accountId: 'outsider' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
