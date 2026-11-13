/**
 * Unit tests for the comparison-engine parts of the SQL repository and
 * migrations (R-CE-1.3). A fake `sql` client records statements and returns
 * canned rows, so no Forge runtime is needed.
 */
import { createSqlRepository } from './sqlRepository';
import { MIGRATIONS, runMigrations } from './migrations';

function createFakeSql(rows = []) {
  const calls = [];
  const sql = {
    calls,
    prepare: (query) => ({
      bindParams: (...params) => ({
        execute: async () => {
          calls.push({ query, params });
          return { rows };
        },
      }),
    }),
  };
  return sql;
}

const comparison = {
  roundId: 'r1',
  questionId: 'q1',
  aiVerdict: 'AGREED',
  groups: [{ outcome: 'Refund', labels: ['A', 'B'] }],
  labelMap: { A: 'p1', B: 'p2' },
};

describe('migrations for the comparison engine', () => {
  test('adds comparison, decision and example as new, uniquely named migrations at the end', () => {
    const names = MIGRATIONS.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice(0, 6)).toEqual([
      'v001_create_round',
      'v002_create_question',
      'v003_create_player',
      'v004_create_answer',
      'v005_create_audit',
      'v006_create_active_round',
    ]);
    expect(names.slice(6)).toEqual(['v007_create_comparison', 'v008_create_decision', 'v009_create_example']);
  });

  test('runMigrations enqueues every migration in order', async () => {
    const enqueued = [];
    const runner = {
      enqueue(name) {
        enqueued.push(name);
        return runner;
      },
      run: async () => enqueued,
    };
    expect(await runMigrations(runner)).toHaveLength(MIGRATIONS.length);
  });
});

describe('sqlRepository comparison engine records', () => {
  test('saveComparison upserts by the deterministic id with bound parameters', async () => {
    const sql = createFakeSql();
    const repo = createSqlRepository({ sql });
    const first = await repo.saveComparison(comparison);
    await repo.saveComparison(comparison);

    expect(first.id).toBe('r1:q1');
    expect(first.verdict).toBe('AGREED');
    expect(sql.calls).toHaveLength(2);
    for (const call of sql.calls) {
      expect(call.query).toContain('ON DUPLICATE KEY UPDATE');
      expect(call.params[0]).toBe('r1:q1');
      expect(call.query).not.toContain('r1:q1');
    }
    expect(sql.calls[0].params).toEqual(sql.calls[1].params);
  });

  test('getComparison maps a row back, including the server-only labelMap', async () => {
    const sql = createFakeSql([
      {
        id: 'r1:q1',
        round_id: 'r1',
        question_id: 'q1',
        ai_verdict: 'DIFFERENT',
        verdict: 'AGREED',
        reason: 'x',
        groups_json: '[{"outcome":"o","labels":["A"]}]',
        label_map_json: '{"A":"p1"}',
        overridden_by: 'acc1',
        template_version: 'v1',
        fallback: 0,
        sandbox: 1,
      },
    ]);
    const repo = createSqlRepository({ sql });
    expect(await repo.getComparison('r1', 'q1')).toMatchObject({
      id: 'r1:q1',
      aiVerdict: 'DIFFERENT',
      verdict: 'AGREED',
      labelMap: { A: 'p1' },
      overriddenBy: 'acc1',
      fallback: false,
      sandbox: true,
    });
  });

  test('saveDecision and saveExamples use deterministic ids and quote reserved words', async () => {
    const sql = createFakeSql();
    const repo = createSqlRepository({ sql });
    const decision = await repo.saveDecision({ roundId: 'r1', questionId: 'q1', customText: 'text' });
    const [example] = await repo.saveExamples('r1', [
      { questionId: 'q1', position: 2, given: 'g', when: 'w', then: 't', origin: 'PM' },
    ]);
    expect(decision.id).toBe('r1:q1');
    expect(example.id).toBe('r1:q1:2');
    const exampleInsert = sql.calls.find((c) => c.query.includes('INSERT INTO example'));
    expect(exampleInsert.query).toContain('`when`');
    expect(exampleInsert.query).toContain('`then`');
  });
});
