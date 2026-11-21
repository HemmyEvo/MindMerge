/**
 * Tests for the test check and bug check repository methods, run against an
 * in-memory fake kvs (with cursor paging, like the real client).
 */
import { createKvsRepository } from './kvsRepository';
import { assertNotJudgeRound, MAX_TESTS, MAX_TEXT_FIELD, MAX_TEST_TEXT_TOTAL } from '../services/testBugGuards';
import { AuditAction } from '../services/audit';

function createFakeKvs() {
  const store = new Map();
  return {
    store,
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
    delete: async (key) => {
      store.delete(key);
    },
    query: () => {
      let prefix = '';
      let max = Infinity;
      let start = 0;
      const builder = {
        where: (_f, condition) => {
          prefix = condition.prefix;
          return builder;
        },
        limit: (n) => {
          if (n > 100) throw new Error('limit too large');
          max = n;
          return builder;
        },
        cursor: (c) => {
          start = Number(c);
          return builder;
        },
        getMany: async () => {
          const all = [...store.entries()].filter(([key]) => key.startsWith(prefix));
          const slice = all.slice(start, start + max);
          const next = start + max < all.length ? String(start + max) : undefined;
          return { results: slice.map(([key, value]) => ({ key, value })), nextCursor: next };
        },
      };
      return builder;
    },
  };
}

const WhereConditions = { beginsWith: (prefix) => ({ prefix }) };

function setup() {
  const kvs = createFakeKvs();
  return { kvs, repo: createKvsRepository({ kvs, WhereConditions }) };
}

describe('kvsRepository test check and bug check records', () => {
  test('test check, tests, and result round trip; missing reads give defaults', async () => {
    const { repo } = setup();
    expect(await repo.getTestCheck('c1')).toBeNull();
    expect(await repo.getReportedTests('c1')).toEqual([]);
    expect(await repo.getTestCheckResult('c1')).toBeNull();

    await repo.saveTestCheck({ id: 'c1', issueKey: 'SYM-1', status: 'PENDING' });
    await repo.saveReportedTests('c1', [{ id: 'c1:t1', name: 'a' }]);
    await repo.saveTestCheckResult('c1', { examples: [], unmatched: [] });

    expect(await repo.getTestCheck('c1')).toEqual({ id: 'c1', issueKey: 'SYM-1', status: 'PENDING' });
    expect(await repo.getReportedTests('c1')).toEqual([{ id: 'c1:t1', name: 'a' }]);
    expect(await repo.getTestCheckResult('c1')).toEqual({ examples: [], unmatched: [] });
  });

  test('saving a check twice upserts one key and does not touch other keys', async () => {
    const { repo, kvs } = setup();
    await repo.saveTestCheck({ id: 'c1', status: 'PENDING' });
    await repo.saveReportedTests('c1', [{ id: 'c1:t1' }]);
    const before = kvs.store.size;
    await repo.saveTestCheck({ id: 'c1', status: 'COMPLETE' });
    expect(kvs.store.size).toBe(before);
    expect((await repo.getTestCheck('c1')).status).toBe('COMPLETE');
    expect(await repo.getReportedTests('c1')).toEqual([{ id: 'c1:t1' }]);
  });

  test('latest pointer and waiting list round trip', async () => {
    const { repo } = setup();
    expect(await repo.getLatestTestCheckId('SYM-1')).toBeNull();
    expect(await repo.getWaitingTestChecks('SYM-1')).toEqual([]);
    await repo.setLatestTestCheckId('SYM-1', 'c2');
    await repo.setWaitingTestChecks('SYM-1', ['c1', 'c2']);
    expect(await repo.getLatestTestCheckId('SYM-1')).toBe('c2');
    expect(await repo.getWaitingTestChecks('SYM-1')).toEqual(['c1', 'c2']);
  });

  test('history lists newest first, honours the limit, and ignores SYM-10 when listing SYM-1', async () => {
    const { repo } = setup();
    await repo.addTestCheckHistory('SYM-1', { checkId: 'a', createdAt: '2024-01-01T00:00:00.000Z', status: 'COMPLETE' });
    await repo.addTestCheckHistory('SYM-1', { checkId: 'c', createdAt: '2024-03-01T00:00:00.000Z', status: 'PENDING' });
    await repo.addTestCheckHistory('SYM-1', { checkId: 'b', createdAt: '2024-02-01T00:00:00.000Z', status: 'COMPLETE' });
    await repo.addTestCheckHistory('SYM-10', { checkId: 'x', createdAt: '2024-04-01T00:00:00.000Z', status: 'COMPLETE' });

    const all = await repo.listTestCheckHistory('SYM-1', 20);
    expect(all.map((e) => e.checkId)).toEqual(['c', 'b', 'a']);
    expect((await repo.listTestCheckHistory('SYM-1', 2)).map((e) => e.checkId)).toEqual(['c', 'b']);
  });

  test('history pages past 100 entries and never asks for a limit over 100', async () => {
    const { repo } = setup();
    for (let i = 0; i < 130; i += 1) {
      const createdAt = `2024-01-01T00:00:${String(i).padStart(3, '0')}Z`;
      await repo.addTestCheckHistory('SYM-2', { checkId: `c${i}`, createdAt, status: 'COMPLETE' });
    }
    const list = await repo.listTestCheckHistory('SYM-2', 500);
    expect(list).toHaveLength(100);
    expect(list[0].checkId).toBe('c129');
  });

  test('bug check and key pointer round trip', async () => {
    const { repo } = setup();
    expect(await repo.getBugCheck('10001')).toBeNull();
    expect(await repo.getBugCheckIdByKey('SYM-9')).toBeNull();
    await repo.saveBugCheck({ id: 'b1', bugIssueId: '10001', bugKey: 'SYM-9', status: 'NEW' });
    await repo.setBugCheckIdByKey('SYM-9', '10001');
    expect((await repo.getBugCheck('10001')).bugKey).toBe('SYM-9');
    expect(await repo.getBugCheckIdByKey('SYM-9')).toBe('10001');
  });
});

describe('testBugGuards and audit actions', () => {
  test('assertNotJudgeRound refuses JUDGE rounds only', () => {
    expect(() => assertNotJudgeRound({ mode: 'JUDGE' })).toThrow('Judge Mode rounds are not part of test or bug checks.');
    expect(() => assertNotJudgeRound({ mode: 'LIVE' })).not.toThrow();
    expect(() => assertNotJudgeRound(null)).not.toThrow();
  });

  test('limits match the design', () => {
    expect([MAX_TESTS, MAX_TEXT_FIELD, MAX_TEST_TEXT_TOTAL]).toEqual([50, 4000, 60000]);
  });

  test('new audit actions exist', () => {
    for (const name of [
      'TEST_CHECK_CREATED', 'TEST_CHECK_RELEASED', 'TEST_CHECK_COMPLETED', 'TEST_LABEL_OVERRIDDEN',
      'BUG_CHECK_CREATED', 'BUG_STORY_LINKED', 'BUG_READING_SUBMITTED', 'BUG_CHECK_COMPLETED', 'BUG_VERDICT_OVERRIDDEN',
    ]) {
      expect(AuditAction[name]).toBe(name);
    }
  });
});
