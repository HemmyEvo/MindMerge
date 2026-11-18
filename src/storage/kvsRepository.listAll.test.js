/**
 * Tests for kvsRepository.listAllActiveRounds (global page, R-GP-18.1, R-GP-18.3):
 * prefix, 200-entry cap, truncation flag, mode separation, and KVS paging
 * (R-GP-21.1 to R-GP-21.3, R-GP-21.7).
 *
 * The fake mimics the real Forge KVS query limits: `limit(n)` throws above
 * 100, a missing limit means 10, `cursor(after)` resumes after a key, and
 * `getMany()` returns `{ results, nextCursor }` where `nextCursor` is set only
 * when more matching keys remain. Every query's limit is recorded in
 * `queryLimits` so tests can assert on paging behavior.
 */
import { createKvsRepository } from './kvsRepository';
import { keys } from './keys';

/** Forge's maximum for `kvs.query().limit()`. */
const FAKE_MAX_LIMIT = 100;
/** Forge's default page size when no limit is given. */
const FAKE_DEFAULT_LIMIT = 10;

/** In-memory stand-in for the @forge/kvs client with cursor paging. */
function createFakeKvs() {
  const store = new Map();
  /** One entry per query started: the limit it was given (undefined if none). */
  const queryLimits = [];
  return {
    store,
    queryLimits,
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
    query: () => {
      let prefix = '';
      let max = FAKE_DEFAULT_LIMIT;
      let after;
      const record = { limit: undefined };
      queryLimits.push(record);
      const builder = {
        where: (_field, condition) => {
          prefix = condition.prefix;
          return builder;
        },
        limit: (n) => {
          if (n > FAKE_MAX_LIMIT) throw new Error('limit exceeds 100');
          record.limit = n;
          max = n;
          return builder;
        },
        cursor: (cursorValue) => {
          after = cursorValue;
          return builder;
        },
        getMany: async () => {
          let matching = [...store.entries()].filter(([key]) => key.startsWith(prefix));
          // Resume after the key the previous page ended on.
          if (after !== undefined) {
            const index = matching.findIndex(([key]) => key === after);
            matching = matching.slice(index + 1);
          }
          const page = matching.slice(0, max);
          const result = { results: page.map(([key, value]) => ({ key, value })) };
          // Only present when more matching keys remain after this page.
          if (matching.length > max) result.nextCursor = page[page.length - 1][0];
          return result;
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

describe('kvsRepository.listAllActiveRounds', () => {
  test('keys.activeRoundModePrefix builds the mode-wide prefix', () => {
    expect(keys.activeRoundModePrefix('LIVE')).toBe('active-round#LIVE#');
  });

  test('returns entries from every project for the mode', async () => {
    const { repo } = setup();
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');
    await repo.setActiveRoundId('LIVE', 'ABC-7', 'r2');

    const result = await repo.listAllActiveRounds('LIVE');

    expect(result.truncated).toBe(false);
    expect(result.entries).toEqual(
      expect.arrayContaining([
        { issueKey: 'SYM-1', roundId: 'r1' },
        { issueKey: 'ABC-7', roundId: 'r2' },
      ])
    );
    expect(result.entries).toHaveLength(2);
  });

  test('does not return JUDGE entries when the mode is LIVE', async () => {
    const { repo } = setup();
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');
    await repo.setActiveRoundId('JUDGE', 'SYM-2', 'j1');

    const result = await repo.listAllActiveRounds('LIVE');

    expect(result.entries).toEqual([{ issueKey: 'SYM-1', roundId: 'r1' }]);
  });

  test('ignores malformed index values', async () => {
    const { kvs, repo } = setup();
    await kvs.set('active-round#LIVE#SYM-9', {}); // no roundId
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'r1');

    const result = await repo.listAllActiveRounds('LIVE');

    expect(result.entries).toEqual([{ issueKey: 'SYM-1', roundId: 'r1' }]);
  });

  test('exactly 200 entries is not truncated', async () => {
    const { repo } = setup();
    for (let i = 1; i <= 200; i += 1) await repo.setActiveRoundId('LIVE', `SYM-${i}`, `r${i}`);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(result.entries).toHaveLength(200);
    expect(result.truncated).toBe(false);
  });

  test('more than 200 entries returns 200 and truncated: true', async () => {
    const { repo } = setup();
    for (let i = 1; i <= 205; i += 1) await repo.setActiveRoundId('LIVE', `SYM-${i}`, `r${i}`);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(result.entries).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  async function seed(repo, count) {
    for (let i = 1; i <= count; i += 1) await repo.setActiveRoundId('LIVE', `SYM-${i}`, `r${i}`);
  }

  test('no query ever uses a limit above 100', async () => {
    const { kvs, repo } = setup();
    await seed(repo, 205);

    await repo.listAllActiveRounds('LIVE');

    expect(kvs.queryLimits.length).toBeGreaterThan(0);
    for (const { limit } of kvs.queryLimits) {
      expect(limit).toBeDefined();
      expect(limit).toBeLessThanOrEqual(100);
    }
  });

  test('under 100 entries makes exactly one query call', async () => {
    const { kvs, repo } = setup();
    await seed(repo, 40);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(kvs.queryLimits).toHaveLength(1);
    expect(result.entries).toHaveLength(40);
    expect(result.truncated).toBe(false);
  });

  test('150 entries uses two pages and is not truncated', async () => {
    const { kvs, repo } = setup();
    await seed(repo, 150);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(kvs.queryLimits).toHaveLength(2);
    expect(result.entries).toHaveLength(150);
    expect(result.truncated).toBe(false);
  });

  test('exactly 200 entries gives 200 entries over two pages, not truncated', async () => {
    const { kvs, repo } = setup();
    await seed(repo, 200);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(kvs.queryLimits).toHaveLength(2);
    expect(result.entries).toHaveLength(200);
    expect(result.truncated).toBe(false);
  });

  test('201 entries gives 200 entries and truncated: true, with no third page', async () => {
    const { kvs, repo } = setup();
    await seed(repo, 201);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(kvs.queryLimits).toHaveLength(2);
    expect(result.entries).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  test('the returned object never contains a cursor', async () => {
    const { repo } = setup();
    await seed(repo, 201);

    const result = await repo.listAllActiveRounds('LIVE');

    expect(Object.keys(result).sort()).toEqual(['entries', 'truncated']);
    expect(JSON.stringify(result).toLowerCase()).not.toContain('cursor');
    for (const entry of result.entries) {
      expect(Object.keys(entry).sort()).toEqual(['issueKey', 'roundId']);
    }
  });
});
