// Tests for judgeService.submitJudgeAnswers (task 2.4).
// Uses the real roundService on an in-memory KVS repository, so validation,
// audit and auto-close are the real code. The queue is mocked: auto-close
// enqueues the comparison job and we never want a real queue in a unit test.
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn(async () => 'job') })) }));

import { createJudgeService } from './judgeService';
import { createRoundService, ANSWER_COMPARISON_QUEUE } from './roundService';
import { createKvsRepository } from '../storage/kvsRepository';
import { SCRIPTED_QUESTIONS } from '../judge/scriptedQuestions';
import { createAnswerComparisonWorker } from '../workers/answerComparisonConsumer';
import { comparisonFor } from '../judge/fixtures';

const NOW = '2025-01-01T00:00:00.000Z';

function fakeKvs() {
  const store = new Map();
  return {
    kvs: {
      get: async (k) => store.get(k),
      set: async (k, v) => void store.set(k, v),
    },
    WhereConditions: {},
  };
}

async function setup() {
  const repo = createKvsRepository(fakeKvs());
  // Worker on the same in-memory repo. The spy throws if the AI is ever called.
  const runTask = jest.fn(() => {
    throw new Error('AI must not be called in Judge Mode quick-pick path');
  });
  const worker = createAnswerComparisonWorker({
    getRepo: () => repo,
    runTask,
    audit: jest.fn(async () => ({})),
    now: () => NOW,
    log: () => {},
  });
  const audit = jest.fn(async () => ({}));
  const enqueue = jest.fn(async () => 'job');
  const roundService = createRoundService({
    repo,
    enqueue,
    audit,
    now: () => NOW,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  });
  const service = createJudgeService({
    repo,
    audit,
    now: () => NOW,
    roundService,
    processComparison: worker.process,
  });
  await service.startJudgeRound({ accountId: 'u1' });
  return { service, repo, enqueue, roundService, runTask, worker };
}

const quickPicks = () => SCRIPTED_QUESTIONS.map((q) => ({ questionId: q.id, pickKey: q.picks[0].pickKey }));

describe('submitJudgeAnswers', () => {
  test('quick-picks reveal immediately from fixtures without calling the AI', async () => {
    const { service, repo, roundService, runTask, worker } = await setup();
    const result = await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: quickPicks() });

    expect(result).toEqual({ saved: true, status: 'REVEALED' });
    expect(runTask).not.toHaveBeenCalled();

    const players = await repo.getPlayers('judge:u1');
    const ordered = [...players.filter((p) => !p.simulated), ...players.filter((p) => p.simulated)];
    const comparisons = await repo.listComparisons('judge:u1');
    expect(comparisons).toHaveLength(5);
    for (const q of SCRIPTED_QUESTIONS) {
      const expected = comparisonFor(q.id, q.picks[0].pickKey, ordered, 'judge:u1');
      expect(comparisons.find((c) => c.questionId === q.id).verdict).toBe(expected.verdict);
    }

    const state = await roundService.getRoundState({ roundId: 'judge:u1', mode: 'JUDGE', accountId: 'u1' });
    expect(state.round.status).toBe('REVEALED');
    expect(state.reveal).toBeTruthy();
    const text = JSON.stringify(state.reveal);
    expect(text).toContain(SCRIPTED_QUESTIONS[0].picks[0].answerText);

    // The job queued by roundService now finds a revealed round and exits.
    await expect(worker.process({ roundId: 'judge:u1' })).resolves.toMatchObject({ reason: 'not-closed' });
  });

  test('stores the picks under the viewer and closes the round after 4 answers', async () => {
    const { service, repo, enqueue } = await setup();
    const result = await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: quickPicks() });

    expect(result).toEqual({ saved: true, status: 'REVEALED' });
    const players = await repo.getPlayers('judge:u1');
    const viewer = players.find((p) => p.accountId === 'u1');
    const questions = await repo.getQuestions('judge:u1');
    const stored = (await repo.getAnswers('judge:u1', questions, players)).filter((a) => a.playerId === viewer.id);
    expect(stored.map((a) => a.questionId).sort()).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);
    expect(stored.find((a) => a.questionId === 'q1').text).toBe(SCRIPTED_QUESTIONS[0].picks[0].answerText);
    expect(enqueue).toHaveBeenCalledWith(ANSWER_COMPARISON_QUEUE, { roundId: 'judge:u1' });
  });

  test('accepts a free-text answer in place of a pick', async () => {
    const { service, repo } = await setup();
    const answers = quickPicks();
    answers[1] = { questionId: 'q2', text: 'Show a message and keep the first code.' };
    // Free text has no fixture, so the round stays CLOSED (task 2.6 handles it).
    await expect(service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers })).resolves.toEqual({
      saved: true,
      status: 'CLOSED',
    });
    const players = await repo.getPlayers('judge:u1');
    const all = await repo.getAnswers('judge:u1', await repo.getQuestions('judge:u1'), players);
    expect(all.some((a) => a.text === 'Show a message and keep the first code.')).toBe(true);
  });

  test('a non-owner gets FORBIDDEN and nothing is saved', async () => {
    const { service, repo } = await setup();
    await expect(
      service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u2', answers: quickPicks() })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await repo.getRound('judge:u1')).status).toBe('OPEN');
  });

  test('a LIVE round is FORBIDDEN', async () => {
    const { service, repo } = await setup();
    await repo.saveRound({ id: 'live1', mode: 'LIVE', status: 'OPEN', pmAccountId: 'u1' });
    await expect(
      service.submitJudgeAnswers({ roundId: 'live1', accountId: 'u1', answers: quickPicks() })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test.each([
    ['missing question', (a) => a.slice(1)],
    ['duplicate question', (a) => [...a.slice(1), a[1]]],
    ['neither pick nor text', (a) => [{ questionId: 'q1' }, ...a.slice(1)]],
    ['blank text', (a) => [{ questionId: 'q1', text: '   ' }, ...a.slice(1)]],
    ['both pick and text', (a) => [{ ...a[0], text: 'also text' }, ...a.slice(1)]],
    ['unknown pickKey', (a) => [{ questionId: 'q1', pickKey: 'nope' }, ...a.slice(1)]],
    ['pick from another question', (a) => [{ questionId: 'q1', pickKey: 'stack' }, ...a.slice(1)]],
  ])('%s gives INVALID_INPUT and saves nothing', async (_name, mutate) => {
    const { service, repo } = await setup();
    await expect(
      service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: mutate(quickPicks()) })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect((await repo.getRound('judge:u1')).status).toBe('OPEN');
  });

  test('answers that are not a list give INVALID_INPUT', async () => {
    const { service } = await setup();
    await expect(
      service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: 'x' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
