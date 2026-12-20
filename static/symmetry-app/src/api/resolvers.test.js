import fs from 'fs';
import path from 'path';

// invoke is mocked. `virtual: true` because @forge/bridge may not resolve from the repo root.
const mockInvoke = jest.fn();
jest.mock('@forge/bridge', () => ({ invoke: (...args) => mockInvoke(...args) }), { virtual: true });

import * as api from './resolvers';

const FORBIDDEN_TOP_LEVEL_KEYS = ['pmAccountId', 'actorAccountId', 'userId', 'accountId'];

// [function name, arguments, expected resolver name, expected payload]
const CASES = [
  ['listAllMyRounds', [], 'listAllMyRounds', {}],
  ['getRoundState', ['SYM-1'], 'getRoundState', { issueKey: 'SYM-1' }],
  ['getRiskPreview', ['SYM-1'], 'getRiskPreview', { issueKey: 'SYM-1' }],
  ['getAgreedExamples', ['SYM-1'], 'getAgreedExamples', { issueKey: 'SYM-1' }],
  ['startRound', ['SYM-1'], 'startRound', { issueKey: 'SYM-1' }],
  [
    'invitePlayers',
    ['r1', [{ accountId: 'a1', role: 'DEV' }]],
    'invitePlayers',
    { roundId: 'r1', invitees: [{ accountId: 'a1', role: 'DEV' }] },
  ],
  ['respondToInvite', ['r1', 'ACCEPT'], 'respondToInvite', { roundId: 'r1', decision: 'ACCEPT' }],
  ['updateQuestion', ['r1', 'q1', 'New text'], 'updateQuestion', { roundId: 'r1', questionId: 'q1', text: 'New text' }],
  ['addQuestion', ['r1', 'What if?', 'Because'], 'addQuestion', { roundId: 'r1', text: 'What if?', why_asked: 'Because' }],
  ['removeQuestion', ['r1', 'q1'], 'removeQuestion', { roundId: 'r1', questionId: 'q1' }],
  ['regenerateQuestions', ['r1'], 'regenerateQuestions', { roundId: 'r1' }],
  ['approveQuestions', ['r1', 5], 'approveQuestions', { roundId: 'r1', timeLimitMinutes: 5 }],
  [
    'submitAnswer',
    [{ roundId: 'r1', questionId: 'q1', text: '  hi  ', playerRole: 'QA', needsRole: true }],
    'submitAnswer',
    { roundId: 'r1', questionId: 'q1', text: 'hi', playerRole: 'QA' },
  ],
  ['closeRound', ['r1'], 'closeRound', { roundId: 'r1' }],
  ['retryComparison', ['r1'], 'retryComparison', { roundId: 'r1' }],
  ['confirmStaleRound', ['r1', 'CONTINUE'], 'confirmStaleRound', { roundId: 'r1', decision: 'CONTINUE' }],
  [
    'overrideVerdict',
    ['r1', 'q1', 'AGREED'],
    'overrideVerdict',
    { roundId: 'r1', questionId: 'q1', verdict: 'AGREED' },
  ],
  ['startResolution', ['r1'], 'startResolution', { roundId: 'r1' }],
  [
    'saveDecisions',
    ['r1', [{ questionId: 'q1', chosenAnswerId: 'a:1' }, { questionId: 'q2', customText: 'mine' }]],
    'saveDecisions',
    { roundId: 'r1', decisions: [{ questionId: 'q1', chosenAnswerId: 'a:1' }, { questionId: 'q2', customText: 'mine' }] },
  ],
  [
    'updateExample',
    ['r1', 'e1', { given: 'g', when: 'w', then: 't' }],
    'updateExample',
    { roundId: 'r1', exampleId: 'e1', given: 'g', when: 'w', then: 't' },
  ],
  [
    'addExample',
    ['r1', 'q1', { given: 'g', when: 'w', then: 't' }],
    'addExample',
    { roundId: 'r1', questionId: 'q1', given: 'g', when: 'w', then: 't' },
  ],
  ['removeExample', ['r1', 'e1'], 'removeExample', { roundId: 'r1', exampleId: 'e1' }],
  ['approveExamples', ['r1'], 'approveExamples', { roundId: 'r1' }],
  [
    'searchStories',
    [{ text: 'login', projectKey: 'SYM', cursor: 'tok' }],
    'searchStories',
    { text: 'login', projectKey: 'SYM', cursor: 'tok' },
  ],
  [
    'searchStories',
    [{ text: 'crash', issueType: 'BUG' }],
    'searchStories',
    { text: 'crash', issueType: 'BUG' },
  ],
  ['getStoryRoundSummary', ['SYM-1'], 'getStoryRoundSummary', { issueKey: 'SYM-1' }],
  ['getMcpStatus', [], 'getMcpStatus', {}],
  ['setConnectedAgents', [['kiro', 'claude-code']], 'setConnectedAgents', { agents: ['kiro', 'claude-code'] }],
  [
    'getAgentConnections',
    ['r1', ['a1', 'a2']],
    'getAgentConnections',
    { roundId: 'r1', accountIds: ['a1', 'a2'] },
  ],
  ['reportTests', ['SYM-1', [{ name: 't' }]], 'reportTests', { issueKey: 'SYM-1', tests: [{ name: 't' }] }],
  ['getTestCheck', ['SYM-1'], 'getTestCheck', { issueKey: 'SYM-1' }],
  ['getTestCheck', ['SYM-1', 'tc1'], 'getTestCheck', { issueKey: 'SYM-1', testCheckId: 'tc1' }],
  ['listTestChecks', ['SYM-1'], 'listTestChecks', { issueKey: 'SYM-1' }],
  [
    'overrideTestLabel',
    ['SYM-1', { testCheckId: 'tc1', targetType: 'EXAMPLE', targetId: 'e1', label: 'COVERED' }],
    'overrideTestLabel',
    { issueKey: 'SYM-1', testCheckId: 'tc1', targetType: 'EXAMPLE', targetId: 'e1', label: 'COVERED' },
  ],
  ['startBugCheck', ['SYM-9'], 'startBugCheck', { issueKey: 'SYM-9' }],
  ['suggestStories', ['SYM-9'], 'suggestStories', { issueKey: 'SYM-9' }],
  ['linkStory', ['SYM-9', 'SYM-1'], 'linkStory', { issueKey: 'SYM-9', storyKey: 'SYM-1' }],
  ['getBugCheck', ['SYM-9'], 'getBugCheck', { issueKey: 'SYM-9' }],
  ['submitReading', ['SYM-9', 'my view'], 'submitReading', { issueKey: 'SYM-9', reading: 'my view' }],
  ['overrideBugVerdict', ['SYM-9', 'SAME'], 'overrideBugVerdict', { issueKey: 'SYM-9', verdict: 'SAME' }],
  ['getJudgeRoundState', [], 'getJudgeRoundState', {}],
  ['startJudgeRound', [], 'startJudgeRound', {}],
  [
    'submitJudgeAnswers',
    ['j1', [{ pickKey: 'a' }]],
    'submitJudgeAnswers',
    { roundId: 'j1', answers: [{ pickKey: 'a' }] },
  ],
  ['resetJudgeRound', [], 'resetJudgeRound', {}],
  ['resetAllLiveRounds', ['RESET PRODUCTION ROUNDS'], 'resetAllLiveRounds', { confirmation: 'RESET PRODUCTION ROUNDS' }],
  ['searchUsers', ['ann'], 'searchUsers', { query: 'ann' }],
  ['getUsers', [['a1', 'a2']], 'getUsers', { accountIds: ['a1', 'a2'] }],
  ['listRiskyStories', ['PROJ'], 'listRiskyStories', { projectKey: 'PROJ' }],
  ['skipRound', ['SYM-1', 'Low risk'], 'skipRound', { issueKey: 'SYM-1', reason: 'Low risk' }],
  ['unskipRound', ['SYM-1'], 'unskipRound', { issueKey: 'SYM-1' }],
  ['dismissAiSuggestion', ['SYM-1', 0], 'dismissAiSuggestion', { issueKey: 'SYM-1', index: 0 }],
  ['getSettings', [], 'getSettings', {}],
  ['updateSettings', [{ questionsPerRound: 4 }], 'updateSettings', { questionsPerRound: 4 }],
];

describe('api/resolvers.js', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue({ done: true });
  });

  test('the file exists, so check 7 of customUiCompliance.test.js cannot be skipped', () => {
    expect(fs.existsSync(path.join(__dirname, 'resolvers.js'))).toBe(true);
  });

  test.each(CASES)('%s sends the documented resolver name and payload', async (fn, args, name, payload) => {
    const outcome = await api[fn](...args);
    expect(outcome).toEqual({ ok: true, result: { done: true } });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith(name, payload);
  });

  test('every exported function is covered by a case', () => {
    const covered = new Set(CASES.map((c) => c[0]));
    expect(Object.keys(api).sort()).toEqual([...covered].sort());
  });

  test('addQuestion leaves why_asked out when it is empty', async () => {
    await api.addQuestion('r1', 'What if?');
    expect(mockInvoke).toHaveBeenCalledWith('addQuestion', { roundId: 'r1', text: 'What if?' });
  });

  test('searchStories sends an empty payload when nothing is given', async () => {
    await api.searchStories();
    expect(mockInvoke).toHaveBeenLastCalledWith('searchStories', {});
    await api.searchStories({ text: '', projectKey: '', cursor: '' });
    expect(mockInvoke).toHaveBeenLastCalledWith('searchStories', {});
  });

  test('searchStories drops non-string values and extra keys', async () => {
    await api.searchStories({ text: 'a', projectKey: 5, cursor: null, accountId: 'x', extra: 1 });
    expect(mockInvoke).toHaveBeenLastCalledWith('searchStories', { text: 'a' });
  });

  test('no payload carries the caller identity as a top-level key', async () => {
    for (const [fn, args] of CASES) {
      mockInvoke.mockClear();
      await api[fn](...args);
      const payload = mockInvoke.mock.calls[0][1];
      for (const key of FORBIDDEN_TOP_LEVEL_KEYS) expect(payload).not.toHaveProperty(key);
    }
  });

  // getAgentConnections sends the people being invited (never the caller);
  // the server only answers the PM of that round, with true/false per person.
  test('only invitePlayers, getUsers and getAgentConnections carry account IDs', async () => {
    const carrying = [];
    for (const [fn, args] of CASES) {
      mockInvoke.mockClear();
      await api[fn](...args);
      if (/accountId/i.test(JSON.stringify(mockInvoke.mock.calls[0][1]))) carrying.push(fn);
    }
    expect([...new Set(carrying)].sort()).toEqual(['getAgentConnections', 'getUsers', 'invitePlayers']);
  });

  test('getAgentConnections sends at most 26 account IDs', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `a${i}`);
    await api.getAgentConnections('r1', many);
    expect(mockInvoke.mock.calls[0][1].accountIds).toHaveLength(26);
  });

  test('invitePlayers forwards only accountId and role per invitee', async () => {
    await api.invitePlayers('r1', [{ accountId: 'a1', role: 'QA', displayName: 'Ann' }]);
    expect(mockInvoke).toHaveBeenCalledWith('invitePlayers', {
      roundId: 'r1',
      invitees: [{ accountId: 'a1', role: 'QA' }],
    });
  });

  test('a resolver error comes back as { ok: false, error }', async () => {
    mockInvoke.mockResolvedValue({ error: { code: 'FORBIDDEN' } });
    const outcome = await api.closeRound('r1');
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toEqual({ error: { code: 'FORBIDDEN' } });
  });
});
