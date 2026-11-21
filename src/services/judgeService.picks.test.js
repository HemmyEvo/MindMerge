// getJudgeRoundState adds quick-pick labels for the answer form (task 4.4).
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn(async () => 'job') })) }));

import { createJudgeService } from './judgeService';
import { createRoundService } from './roundService';
import { createKvsRepository } from '../storage/kvsRepository';
import { SCRIPTED_QUESTIONS } from '../judge/scriptedQuestions';

function fakeKvs() {
  const store = new Map();
  return {
    kvs: { get: async (k) => store.get(k), set: async (k, v) => void store.set(k, v) },
    WhereConditions: {},
  };
}

test('judgePicks has labels and keys only', async () => {
  const repo = createKvsRepository(fakeKvs());
  const now = () => '2025-01-01T00:00:00.000Z';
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
  const service = createJudgeService({ repo, audit, now, roundService, processComparison: jest.fn() });
  await service.startJudgeRound({ accountId: 'u1' });

  const state = await service.getJudgeRoundState({ accountId: 'u1' });
  expect(Object.keys(state.judgePicks)).toEqual(SCRIPTED_QUESTIONS.map((q) => q.id));
  for (const q of SCRIPTED_QUESTIONS) {
    expect(state.judgePicks[q.id]).toEqual(q.picks.map((p) => ({ pickKey: p.pickKey, label: p.label })));
    for (const pick of state.judgePicks[q.id]) expect(Object.keys(pick).sort()).toEqual(['label', 'pickKey']);
  }
  expect(JSON.stringify(state.judgePicks)).not.toContain('answerText');
});
