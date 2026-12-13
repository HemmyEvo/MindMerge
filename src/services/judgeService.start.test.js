// Task 2.2: starting a Judge round makes no Jira, Confluence, or AI call and
// writes only sandbox records. (R-JM-1.3, R-JM-1.6)
import fs from 'fs';
import path from 'path';

// Spies stand in for @forge/api. If judgeService (or anything it pulls in) ever
// called Jira/Confluence through it, these would record the call.
const mockAsUser = jest.fn();
const mockAsApp = jest.fn();
const mockFetch = jest.fn();
jest.mock(
  '@forge/api',
  () => ({
    __esModule: true,
    default: { asUser: (...a) => mockAsUser(...a), asApp: (...a) => mockAsApp(...a), fetch: (...a) => mockFetch(...a) },
    asUser: (...a) => mockAsUser(...a),
    asApp: (...a) => mockAsApp(...a),
    fetch: (...a) => mockFetch(...a),
    route: (s, ...v) => s.reduce((acc, part, i) => acc + part + (v[i] ?? ''), ''),
    storage: {},
  }),
  { virtual: true }
);

import { createJudgeService } from './judgeService';
import { writeAudit } from './audit';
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

/** Builds a service whose audit goes through the REAL writeAudit into a recording repo. */
function setup() {
  const repo = createKvsRepository(fakeKvs());
  const auditRows = [];
  const auditRepo = {
    appendAudit: async (entry) => {
      const stored = await repo.appendAudit(entry);
      auditRows.push(stored);
      return stored;
    },
  };
  const service = createJudgeService({
    repo,
    audit: (entry) => writeAudit(entry, { repo: auditRepo }),
    now: () => '2025-01-01T00:00:00.000Z',
  });
  return { repo, service, auditRows };
}

describe('startJudgeRound (no external calls)', () => {
  beforeEach(() => {
    mockAsUser.mockClear();
    mockAsApp.mockClear();
    mockFetch.mockClear();
  });

  test('stores a sandbox JUDGE round with players, questions and simulated answers', async () => {
    const { repo, service, auditRows } = setup();
    const result = await service.startJudgeRound({ accountId: 'u1' });
    const roundId = result.roundId;

    const round = await repo.getRound(roundId);
    expect(round.mode).toBe('JUDGE');
    expect(round.sandbox).toBe(true);

    const players = await repo.getPlayers(roundId);
    expect(players).toHaveLength(5);
    expect(players[0].displayLabel).toBe('You');
    expect(players.slice(1).map((p) => p.displayLabel)).toEqual([
      'Sarah (PM)',
      'James (developer)',
      'Olivia (QA)',
      'AI coding agent',
    ]);

    const questions = await repo.getQuestions(roundId);
    expect(questions).toHaveLength(5);

    // 5 questions x 4 simulated players = 20 stored answers (the viewer has none yet).
    const answers = await repo.getAnswers(roundId, questions, players);
    const list = Array.isArray(answers) ? answers : Object.values(answers).flat();
    expect(list.filter(Boolean)).toHaveLength(20);

    // Audit goes through the real writeAudit, which tags JUDGE rows as sandbox.
    expect(auditRows.length).toBeGreaterThan(0);
    expect(auditRows[0].action).toBe('JUDGE_ROUND_STARTED');
    for (const row of auditRows) expect(row.sandbox).toBe(true);
  });

  test('never calls @forge/api', async () => {
    const { service } = setup();
    await service.startJudgeRound({ accountId: 'u2' });
    expect(mockAsUser).not.toHaveBeenCalled();
    expect(mockAsApp).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('judgeService.js source', () => {
  test('does not import @forge/api, ../ai/ or ../dev/', () => {
    const text = fs.readFileSync(path.join(__dirname, 'judgeService.js'), 'utf8');
    const importLines = text.split('\n').filter((l) => /^\s*(import\b|.*\brequire\()/.test(l));
    expect(importLines.length).toBeGreaterThan(0);
    for (const line of importLines) {
      expect(line).not.toMatch(/@forge\/api/);
      expect(line).not.toMatch(/\.\.\/ai\//);
      expect(line).not.toMatch(/\.\.\/dev\//);
    }
  });
});
