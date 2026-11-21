/**
 * Tests for saveDecisions (R-CE-4.2, R-CE-4.3, R-CE-4.7) and its resolver.
 * In-memory fakes only: no Forge runtime, no network, no AI.
 */
import { createResolutionService, EXAMPLE_DRAFTING_QUEUE } from './resolutionService';
import { setRepository } from '../storage/repository';
import { saveDecisions as saveDecisionsResolver } from '../resolvers/index';

// The real producer must never run in tests (the queue is declared in task 5.4).
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';
const SECRET_A = 'Dev says: show an error banner';
const SECRET_B = 'QA says: retry silently';

function makeRepo({ status = 'RESOLVING', mode = 'LIVE' } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1' };
  const audits = [];
  const decisions = new Map();
  const questions = [
    { id: 'q1', text: 'What if the card is declined?', position: 1 },
    { id: 'q2', text: 'What if the network drops?', position: 2 },
  ];
  const players = [{ id: 'p1' }, { id: 'p2' }];
  const answers = [
    { id: 'r1:q1:p1', roundId: 'r1', questionId: 'q1', playerId: 'p1', text: SECRET_A },
    { id: 'r1:q2:p2', roundId: 'r1', questionId: 'q2', playerId: 'p2', text: SECRET_B },
  ];
  const repo = {
    getRound: jest.fn(async (id) => (id === 'r1' ? { ...round } : null)),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    getQuestions: jest.fn(async () => questions),
    getPlayers: jest.fn(async () => players),
    getAnswers: jest.fn(async () => answers),
    saveDecision: jest.fn(async (d) => {
      const stored = { ...d, id: `${d.roundId}:${d.questionId}` };
      decisions.set(stored.id, stored);
      return stored;
    }),
    saveExamples: jest.fn(async (_id, list) => list), // used by JUDGE rounds (template drafts)
    appendAudit: jest.fn(async (e) => { audits.push(e); return e; }),
  };
  return { repo, audits, decisions, getRound: () => round };
}

function setup(opts = {}) {
  const fake = makeRepo(opts);
  const audit = jest.fn(async (entry) => { fake.audits.push(entry); });
  const enqueue = opts.enqueue || jest.fn(async () => {});
  const service = createResolutionService({ repo: fake.repo, audit, now: () => NOW, enqueue });
  return { service, enqueue, ...fake };
}

const VALID = [
  { questionId: 'q1', chosenAnswerId: 'r1:q1:p1' },
  { questionId: 'q2', customText: '  Retry once, then show a banner.  ' },
];

describe('saveDecisions', () => {
  test('saves one decision per question with server-resolved text and enqueues drafting', async () => {
    const { service, enqueue, decisions, getRound } = setup();
    const res = await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });

    expect(res).toEqual({ roundId: 'r1', generation: 1, drafting: 'QUEUED', saved: 2 });
    expect(decisions.get('r1:q1')).toMatchObject({ chosenAnswerId: 'r1:q1:p1', customText: SECRET_A });
    expect(decisions.get('r1:q2')).toMatchObject({ chosenAnswerId: null, customText: 'Retry once, then show a banner.' });

    expect(EXAMPLE_DRAFTING_QUEUE).toBe('example-drafting');
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith('example-drafting', { roundId: 'r1', generation: 1 });
    expect(getRound()).toMatchObject({ status: 'RESOLVING', draft_generation: 1, drafting: { state: 'QUEUED' } });
  });

  test('re-saving upserts the same ids and bumps the generation', async () => {
    const { service, enqueue, decisions } = setup();
    await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });
    const res = await service.saveDecisions({
      roundId: 'r1',
      accountId: 'pm-1',
      decisions: [{ questionId: 'q1', customText: 'New text' }, VALID[1]],
    });
    expect(res.generation).toBe(2);
    expect(decisions.size).toBe(2);
    expect(decisions.get('r1:q1')).toMatchObject({ chosenAnswerId: null, customText: 'New text' });
    expect(enqueue).toHaveBeenLastCalledWith('example-drafting', { roundId: 'r1', generation: 2 });
  });

  test.each([
    ['answer of another question', [{ questionId: 'q1', chosenAnswerId: 'r1:q2:p2' }, VALID[1]]],
    ['answer id from another round', [{ questionId: 'q1', chosenAnswerId: 'r9:q1:p1' }, VALID[1]]],
    ['both fields', [{ questionId: 'q1', chosenAnswerId: 'r1:q1:p1', customText: 'x' }, VALID[1]]],
    ['neither field', [{ questionId: 'q1' }, VALID[1]]],
    ['missing question', [VALID[0]]],
    ['unknown question', [...VALID, { questionId: 'q9', customText: 'x' }]],
    ['duplicate question', [VALID[0], VALID[0], VALID[1]]],
    ['empty custom text', [VALID[0], { questionId: 'q2', customText: '   ' }]],
    ['too long custom text', [VALID[0], { questionId: 'q2', customText: 'x'.repeat(2001) }]],
    ['not an array', 'nope'],
    ['empty array', []],
  ])('INVALID_INPUT for %s; nothing saved or queued', async (_name, decisionsInput) => {
    const { service, enqueue, repo } = setup();
    await expect(
      service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: decisionsInput })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(repo.saveDecision).not.toHaveBeenCalled();
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  test('custom text of exactly MAX_ANSWER_LENGTH is accepted', async () => {
    const { service } = setup();
    const res = await service.saveDecisions({
      roundId: 'r1',
      accountId: 'pm-1',
      decisions: [VALID[0], { questionId: 'q2', customText: 'x'.repeat(2000) }],
    });
    expect(res.saved).toBe(2);
  });

  test.each(['dev-1', 'stranger'])('non-PM %s gets FORBIDDEN, audited, nothing saved', async (actor) => {
    const { service, enqueue, repo, audits } = setup();
    await expect(
      service.saveDecisions({ roundId: 'r1', accountId: actor, decisions: VALID })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.saveDecision).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(audits[0]).toMatchObject({ action: 'RESOLUTION_REJECTED', detail: { reason: 'NOT_PM' } });
  });

  test.each(['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'DONE'])('PM on a %s round gets INVALID_STATE', async (status) => {
    const { service, enqueue, repo, audits } = setup({ status });
    await expect(
      service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID })
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(repo.saveDecision).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(audits[0]).toMatchObject({ action: 'RESOLUTION_REJECTED', detail: { reason: 'ROUND_NOT_RESOLVING', status } });
  });

  test('enqueue failure keeps the decisions, records ENQUEUE_FAILED and does not throw; a retry re-enqueues', async () => {
    const enqueue = jest.fn().mockRejectedValueOnce(new Error('queue down')).mockResolvedValue(undefined);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, decisions, getRound } = setup({ enqueue });

    const res = await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });
    expect(res.drafting).toBe('ENQUEUE_FAILED');
    expect(decisions.size).toBe(2);
    expect(getRound().drafting).toEqual({ state: 'ENQUEUE_FAILED' });

    const retry = await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });
    expect(retry.drafting).toBe('QUEUED');
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(getRound().drafting).toEqual({ state: 'QUEUED' });
    errorSpy.mockRestore();
  });

  test('DECISIONS_SAVED audit has counts only, never answer or custom text', async () => {
    const { service, audits } = setup();
    await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });

    const saved = audits.find((a) => a.action === 'DECISIONS_SAVED');
    expect(saved).toMatchObject({
      actorType: 'HUMAN',
      actorAccountId: 'pm-1',
      roundId: 'r1',
      detail: { decisions: 2, chosenAnswers: 1, customTexts: 1, generation: 1, drafting: 'QUEUED' },
    });
    const dump = JSON.stringify(audits);
    expect(dump).not.toContain(SECRET_A);
    expect(dump).not.toContain('Retry once');
  });

  test('JUDGE rounds are allowed and audited with JUDGE mode', async () => {
    const { service, audits } = setup({ mode: 'JUDGE' });
    await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: VALID });
    expect(audits.find((a) => a.action === 'DECISIONS_SAVED').mode).toBe('JUDGE');
  });
});

describe('saveDecisions resolver identity', () => {
  const ctx = (accountId) => ({ accountId, cloudId: 'c1', extension: { issue: { key: 'KAN-1' } } });
  afterEach(() => setRepository(null));

  test('identity comes from context, not the payload', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const res = await saveDecisionsResolver({
      context: ctx('stranger'),
      payload: { roundId: 'r1', accountId: 'pm-1', decisions: VALID },
    });
    expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(fake.repo.saveDecision).not.toHaveBeenCalled();
  });

  test('validation errors are mapped to a resolver error', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const res = await saveDecisionsResolver({
      context: ctx('pm-1'),
      payload: { roundId: 'r1', decisions: [{ questionId: 'q1', chosenAnswerId: 'r1:q2:p2' }, VALID[1]] },
    });
    expect(res.error).toMatchObject({ code: 'INVALID_INPUT' });
  });
});
