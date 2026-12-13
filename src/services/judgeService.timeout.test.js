// Tests for the 15 second fallback (task 2.6): settleJudgeRound and getJudgeRoundState.
// Real roundService and worker on an in-memory repo, with a fake clock.
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn(async () => 'job') })) }));

import { createJudgeService, JUDGE_COMPARISON_TIMEOUT_MS } from './judgeService';
import { createRoundService } from './roundService';
import { createKvsRepository } from '../storage/kvsRepository';
import { SCRIPTED_QUESTIONS } from '../judge/scriptedQuestions';
import { createAnswerComparisonWorker } from '../workers/answerComparisonConsumer';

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
  const clock = { ms: Date.parse('2025-01-01T00:00:00.000Z') };
  const now = () => new Date(clock.ms).toISOString();
  // The AI must never be reached: every question has a comparison before the worker runs.
  const runTask = jest.fn(() => {
    throw new Error('AI must not be called by the Judge fallback');
  });
  const worker = createAnswerComparisonWorker({
    getRepo: () => repo,
    runTask,
    audit: jest.fn(async () => ({})),
    now,
    log: () => {},
  });
  const audit = jest.fn(async () => ({}));
  const roundService = createRoundService({
    repo,
    enqueue: jest.fn(async () => 'job'),
    audit,
    now,
    newId: () => 'x',
    getContext: jest.fn(),
    computeRisk: jest.fn(),
  });
  const service = createJudgeService({ repo, audit, now, roundService, processComparison: worker.process });
  return { service, repo, clock, runTask };
}

// q2 is free text; the other three are quick picks.
const mixedAnswers = () =>
  SCRIPTED_QUESTIONS.map((q) =>
    q.id === 'q2' ? { questionId: 'q2', text: 'Keep the first code.' } : { questionId: q.id, pickKey: q.picks[0].pickKey }
  );

describe('judge comparison timeout', () => {
  test('stays CLOSED before 15 s, then reveals with UNCLEAR for the free-text question', async () => {
    const { service, repo, clock, runTask } = await setup();
    await service.startJudgeRound({ accountId: 'u1' });
    await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: mixedAnswers() });

    // Free text has no fixture, so only 3 comparisons exist and the round waits.
    expect((await repo.getRound('judge:u1')).status).toBe('CLOSED');
    expect(await repo.listComparisons('judge:u1')).toHaveLength(4);

    clock.ms += JUDGE_COMPARISON_TIMEOUT_MS;
    await service.getJudgeRoundState({ accountId: 'u1' });
    expect((await repo.getRound('judge:u1')).status).toBe('CLOSED');

    clock.ms += 1;
    const state = await service.getJudgeRoundState({ accountId: 'u1' });
    expect(state.round.status).toBe('REVEALED');
    expect(runTask).not.toHaveBeenCalled();

    const byQuestion = Object.fromEntries((await repo.listComparisons('judge:u1')).map((c) => [c.questionId, c]));
    expect(byQuestion.q2).toMatchObject({ verdict: 'UNCLEAR', fallback: true, reason: 'Automatic comparison timed out' });
    expect(byQuestion.q2.groups).toHaveLength(1);
    expect(byQuestion.q2.groups[0].labels).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(byQuestion.q1.verdict).toBe('DIFFERENT');
    expect(byQuestion.q3.verdict).toBe('DIFFERENT');
    expect(byQuestion.q4.verdict).toBe('AGREED');
    expect(byQuestion.q5.verdict).toBe('DIFFERENT');
    expect(byQuestion.q3.fallback).toBe(false);
  });

  test('repeating the call changes nothing', async () => {
    const { service, repo, clock } = await setup();
    await service.startJudgeRound({ accountId: 'u1' });
    await service.submitJudgeAnswers({ roundId: 'judge:u1', accountId: 'u1', answers: mixedAnswers() });
    clock.ms += JUDGE_COMPARISON_TIMEOUT_MS + 1;

    await service.settleJudgeRound({ roundId: 'judge:u1' });
    const first = JSON.stringify([await repo.getRound('judge:u1'), await repo.listComparisons('judge:u1')]);
    clock.ms += 60000;
    await service.settleJudgeRound({ roundId: 'judge:u1' });
    await service.getJudgeRoundState({ accountId: 'u1' });
    const second = JSON.stringify([await repo.getRound('judge:u1'), await repo.listComparisons('judge:u1')]);
    expect(second).toBe(first);
  });

  test('getJudgeRoundState with no round says the viewer can start one', async () => {
    const { service } = await setup();
    await expect(service.getJudgeRoundState({ accountId: 'nobody' })).resolves.toEqual({
      round: null,
      canStart: true,
      mode: 'JUDGE',
    });
  });
});
