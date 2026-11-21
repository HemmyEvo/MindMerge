// Task 2.3: starting Judge Mode twice must return the existing sandbox round (R-JM-1.5).
import { createJudgeService } from './judgeService';
import { createKvsRepository } from '../storage/kvsRepository';
import { keys } from '../storage/keys';

function setup() {
  const store = new Map();
  const fake = {
    kvs: {
      get: async (k) => store.get(k),
      set: async (k, v) => void store.set(k, v),
    },
    WhereConditions: {},
  };
  const repo = createKvsRepository(fake);
  const service = createJudgeService({
    repo,
    audit: async () => {},
    now: () => '2025-01-01T00:00:00.000Z',
  });
  return { store, service };
}

test('second start for the same account returns the same round and writes nothing new', async () => {
  const { store, service } = setup();
  const first = await service.startJudgeRound({ accountId: 'u1' });
  const keysBefore = [...store.keys()].sort();

  const second = await service.startJudgeRound({ accountId: 'u1' });

  expect(first.reused).toBe(false);
  expect(second.reused).toBe(true);
  expect(second.roundId).toBe(first.roundId);
  expect([...store.keys()].sort()).toEqual(keysBefore);
});

test('a different account gets a different round', async () => {
  const { service } = setup();
  const a = await service.startJudgeRound({ accountId: 'u1' });
  const b = await service.startJudgeRound({ accountId: 'u2' });
  expect(b.roundId).not.toBe(a.roundId);
  expect(b.reused).toBe(false);
});

test('if the indexed round was deleted, a fresh round is created', async () => {
  const { store, service } = setup();
  const first = await service.startJudgeRound({ accountId: 'u1' });
  store.delete(keys.round(first.roundId));

  const again = await service.startJudgeRound({ accountId: 'u1' });

  expect(again.reused).toBe(false);
  expect(store.has(keys.round(again.roundId))).toBe(true);
});
