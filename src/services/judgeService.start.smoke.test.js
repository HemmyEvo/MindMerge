// Smoke test for judgeService.startJudgeRound (task 2.1). Task 2.2 adds the full test.
import { createJudgeService } from './judgeService';
import { createKvsRepository } from '../storage/kvsRepository';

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

test('startJudgeRound seeds a sandbox round and reuses it on the second call', async () => {
  const repo = createKvsRepository(fakeKvs());
  const audits = [];
  const service = createJudgeService({ repo, audit: async (e) => audits.push(e), now: () => '2025-01-01T00:00:00.000Z' });

  const first = await service.startJudgeRound({ accountId: 'u1' });
  expect(first).toEqual({ roundId: 'judge:u1', status: 'OPEN', reused: false });
  const players = await repo.getPlayers('judge:u1');
  expect(players.map((p) => p.role)).toEqual(['PM', 'PM', 'DEV', 'QA', 'AI']);
  expect(players[0].displayLabel).toBe('You');
  expect((await repo.getQuestions('judge:u1')).length).toBe(5);
  expect((await repo.getRound('judge:u1')).sandbox).toBe(true);
  expect(audits[0].action).toBe('JUDGE_ROUND_STARTED');

  const second = await service.startJudgeRound({ accountId: 'u1' });
  expect(second.reused).toBe(true);
});
