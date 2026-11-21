/**
 * Tests for the reveal view model (R-CE-2.2 to 2.5, R-CE-3.3) and for its use
 * by getRoundState. In-memory data only.
 */
import { buildRevealView, NOT_COMPARED_OUTCOME } from './comparisonService';
import { createRoundService } from './roundService';

const NOW = '2024-01-01T12:00:00.000Z';

const players = [
  { id: 'p-pm', accountId: 'acc-pm', role: 'PM', done: true },
  { id: 'p-dev', accountId: 'acc-dev', role: 'DEV', done: true },
  { id: 'p-sim', accountId: null, role: 'QA', done: true, simulated: true },
];
const questions = [
  { id: 'q1', position: 1, text: 'Q1' },
  { id: 'q2', position: 2, text: 'Q2' },
  { id: 'q3', position: 3, text: 'Q3' },
  { id: 'q4', position: 4, text: 'Q4' },
];
const ans = (playerId, questionId, text) => ({ playerId, questionId, text });
const answers = [
  ans('p-pm', 'q1', 'pm1'), ans('p-dev', 'q1', 'dev1'), ans('p-sim', 'q1', 'sim1'),
  ans('p-pm', 'q2', 'pm2'), ans('p-dev', 'q2', 'dev2'),
  ans('p-pm', 'q3', 'pm3'), ans('p-dev', 'q3', 'dev3'),
  ans('p-pm', 'q4', 'only'),
];
const cmp = (questionId, over) => ({
  id: `r1:${questionId}`, roundId: 'r1', questionId, aiVerdict: 'AGREED', verdict: 'AGREED',
  reason: 'why', groups: [], labelMap: {}, overriddenBy: null, templateVersion: 'v1', fallback: false, ...over,
});
const comparisons = [
  cmp('q1', { verdict: 'AGREED', groups: [{ outcome: 'same', labels: ['A', 'B', 'C'] }], labelMap: { A: 'p-dev', B: 'p-sim', C: 'p-pm' } }),
  cmp('q2', { aiVerdict: 'DIFFERENT', verdict: 'AGREED', overriddenBy: 'acc-pm',
    groups: [{ outcome: 'x', labels: ['A'] }, { outcome: 'y', labels: ['B'] }], labelMap: { A: 'p-pm', B: 'p-dev' } }),
  cmp('q3', { aiVerdict: 'UNCLEAR', verdict: 'UNCLEAR', fallback: true, groups: [], labelMap: { A: 'p-pm', B: 'p-dev' } }),
  cmp('q4', { aiVerdict: 'UNCLEAR', verdict: 'DIFFERENT', groups: [], labelMap: {} }),
];

const build = (extra = {}) =>
  buildRevealView({ revealed: true, questions, comparisons, answers, players, viewerAccountId: 'acc-dev', ...extra });

describe('buildRevealView', () => {
  test('returns null before reveal (fail closed)', () => {
    expect(build({ revealed: false })).toBeNull();
    expect(build({ revealed: undefined })).toBeNull();
  });

  test('maps labels to answers with role, accountId, simulated, isYou', () => {
    const q1 = build().questions.find((q) => q.questionId === 'q1');
    expect(q1.groups).toEqual([
      {
        outcome: 'same',
        answers: [
          { text: 'dev1', role: 'DEV', accountId: 'acc-dev', simulated: false, isYou: true },
          { text: 'sim1', role: 'QA', accountId: null, simulated: true, isYou: false },
          { text: 'pm1', role: 'PM', accountId: 'acc-pm', simulated: false, isYou: false },
        ],
      },
    ]);
  });

  test('orders DIFFERENT/UNCLEAR before AGREED, stable by position; counts verdicts', () => {
    const view = build();
    expect(view.questions.map((q) => q.questionId)).toEqual(['q3', 'q4', 'q1', 'q2']);
    expect(view.summary).toEqual({ AGREED: 2, DIFFERENT: 1, UNCLEAR: 1 });
  });

  test('keeps the AI verdict and exposes overriddenBy', () => {
    const q2 = build().questions.find((q) => q.questionId === 'q2');
    expect(q2).toMatchObject({ verdict: 'AGREED', aiVerdict: 'DIFFERENT', overriddenBy: 'acc-pm', fallback: false });
    const q1 = build().questions.find((q) => q.questionId === 'q1');
    expect(q1.overriddenBy).toBeNull();
  });

  test('fallback and single-answer questions show answers in one "Not compared" group', () => {
    const view = build();
    const q3 = view.questions.find((q) => q.questionId === 'q3');
    expect(q3.fallback).toBe(true);
    expect(q3.groups).toHaveLength(1);
    expect(q3.groups[0].outcome).toBe(NOT_COMPARED_OUTCOME);
    expect(q3.groups[0].answers.map((a) => a.text).sort()).toEqual(['dev3', 'pm3']);
    const q4 = view.questions.find((q) => q.questionId === 'q4');
    expect(q4.groups[0].answers.map((a) => a.text)).toEqual(['only']);
  });

  test('unknown labels, unknown players and missing answers are skipped without throwing', () => {
    const bad = [cmp('q1', {
      verdict: 'DIFFERENT',
      groups: [{ outcome: 'o', labels: ['A', 'B', 'Z', 'C'] }],
      labelMap: { A: 'ghost', B: 'p-dev', C: 'p-sim' }, // ghost player; Z unmapped
    })];
    const view = build({ comparisons: bad, answers: answers.filter((a) => a.playerId !== 'p-sim') });
    expect(view.questions[0].groups[0].answers.map((a) => a.text)).toEqual(['dev1']);
    expect(() => build({ comparisons: [{ questionId: 'q1', groups: 'nope', labelMap: null }], players: null, answers: null })).not.toThrow();
  });

  test('output never contains labelMap, labels or player ids', () => {
    const json = JSON.stringify(build());
    expect(json).not.toMatch(/labelMap|"labels"|p-pm|p-dev|p-sim/);
  });

  test('Judge Mode: simulated teammates carry displayLabel, never an account id', () => {
    const judgePlayers = [
      { id: 'p-pm', accountId: 'acc-pm', role: 'PM', displayLabel: 'You', done: true },
      { id: 'p-sim', accountId: 'sim:DEV', role: 'DEV', displayLabel: 'Sim Dev', done: true, simulated: true },
    ];
    const view = buildRevealView({
      revealed: true,
      questions: [questions[0]],
      comparisons: [cmp('q1', { groups: [{ outcome: 'same', labels: ['A', 'B'] }], labelMap: { A: 'p-pm', B: 'p-sim' } })],
      answers: [ans('p-pm', 'q1', 'mine'), ans('p-sim', 'q1', 'theirs')],
      players: judgePlayers,
      viewerAccountId: 'acc-pm',
    });
    const [mine, sim] = view.questions[0].groups[0].answers;
    expect(mine).toMatchObject({ isYou: true, accountId: 'acc-pm' });
    expect(mine.displayLabel).toBeUndefined(); // real users keep using <User accountId>
    expect(sim).toMatchObject({ simulated: true, accountId: null, displayLabel: 'Sim Dev' });
    expect(JSON.stringify(view)).not.toContain('sim:');
  });

  test('a missing viewer never matches isYou', () => {
    const view = build({ viewerAccountId: undefined });
    const all = view.questions.flatMap((q) => q.groups.flatMap((g) => g.answers));
    expect(all.some((a) => a.isYou)).toBe(false);
  });
});

describe('getRoundState reveal', () => {
  function setup(status) {
    const rounds = new Map([['r1', { id: 'r1', issueKey: 'KAN-1', mode: 'JUDGE', status, pmAccountId: 'acc-pm', risk: { level: 'LOW' } }]]);
    const repo = {
      getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
      saveRound: async (r) => r,
      getActiveRoundId: async () => 'r1',
      getPlayers: async () => players,
      getQuestions: async () => questions,
      getAnswers: async () => answers,
      listComparisons: jest.fn(async () => comparisons),
    };
    const service = createRoundService({
      repo, enqueue: jest.fn(), audit: jest.fn(), now: () => NOW, newId: () => 'x', getContext: jest.fn(), computeRisk: jest.fn(),
    });
    return { service, repo };
  }

  test('no reveal key and no comparison read before reveal', async () => {
    const { service, repo } = setup('CLOSED');
    const state = await service.getRoundState({ roundId: 'r1', accountId: 'acc-dev' });
    expect(state).not.toHaveProperty('reveal');
    expect(repo.listComparisons).not.toHaveBeenCalled();
    expect(state.players.every((p) => !('accountId' in p))).toBe(true);
  });

  test('reveal present when REVEALED (JUDGE round with simulated player) and has no labelMap', async () => {
    const { service } = setup('REVEALED');
    const state = await service.getRoundState({ roundId: 'r1', accountId: 'acc-dev' });
    expect(state.reveal.summary).toEqual({ AGREED: 2, DIFFERENT: 1, UNCLEAR: 1 });
    expect(JSON.stringify(state)).not.toMatch(/labelMap/);
    expect(state.players.every((p) => !('accountId' in p))).toBe(true);
  });
});
