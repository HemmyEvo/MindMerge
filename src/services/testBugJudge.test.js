/**
 * Judge Mode isolation for Test Check and Bug Check (test-and-bug-check 8.1,
 * R-TB-7.2). Sandbox (JUDGE) rounds are refused by createReport and linkStory,
 * never release waiting test checks, and are invisible to findActiveLiveRound.
 * A LIVE round next to a Judge round is unaffected.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

import { createTestCheckService } from './testCheckService';
import { createBugCheckService } from './bugCheckService';
import { createResolutionService } from './resolutionService';
import { createKvsRepository } from '../storage/kvsRepository';

const ROUNDS = {
  live: { id: 'live-1', mode: 'LIVE' },
  judge: { id: 'judge-1', mode: 'JUDGE' },
};
const okTest = { name: 'Login works', description: 'User logs in' };
const examplesFor = (roundId) => ({
  found: true,
  roundId,
  examples: [{ id: 'e1', questionId: 'q1', given: 'g', when: 'w', then: 't' }],
});

// ---- createReport ---------------------------------------------------------
function testCheckSetup(roundId) {
  const enqueue = jest.fn(async () => {});
  const repo = {
    // Both rounds exist side by side, as they can for one issue key.
    getRound: jest.fn(async (id) => Object.values(ROUNDS).find((r) => r.id === id) || null),
    saveTestCheck: jest.fn(async () => {}),
    saveReportedTests: jest.fn(async () => {}),
    setLatestTestCheckId: jest.fn(async () => {}),
    addTestCheckHistory: jest.fn(async () => {}),
    getWaitingTestChecks: jest.fn(async () => []),
    setWaitingTestChecks: jest.fn(async () => {}),
  };
  const service = createTestCheckService({
    repo,
    readExamples: jest.fn(async () => examplesFor(roundId)),
    enqueue,
    audit: jest.fn(async () => {}),
    now: () => 'T1',
    newId: () => 'c1',
  });
  return { service, repo, enqueue };
}

describe('createReport and Judge rounds', () => {
  test('refuses a property whose roundId points at a JUDGE round, and stores nothing', async () => {
    const { service, repo, enqueue } = testCheckSetup('judge-1');
    await expect(
      service.createReport({ issueKey: 'SYM-1', tests: [okTest], accountId: 'a1', source: 'PANEL' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repo.saveTestCheck).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  test('a LIVE round is unaffected although a Judge round exists', async () => {
    const { service, enqueue } = testCheckSetup('live-1');
    const result = await service.createReport({ issueKey: 'SYM-1', tests: [okTest], accountId: 'a1', source: 'PANEL' });
    expect(result.status).toBe('PENDING');
    expect(enqueue).toHaveBeenCalledTimes(1);
  });
});

// ---- linkStory ------------------------------------------------------------
function bugCheckSetup(roundId) {
  const store = new Map([['100', { status: 'NEW', bugKey: 'BUG-1', bugIssueId: '100', createdAt: 't0' }]]);
  const repo = {
    getBugCheckIdByKey: jest.fn(async () => '100'),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
    saveBugCheck: jest.fn(async (c) => { store.set(c.bugIssueId, c); }),
    getRound: jest.fn(async (id) => Object.values(ROUNDS).find((r) => r.id === id) || null),
  };
  const service = createBugCheckService({
    repo,
    audit: jest.fn(async () => {}),
    now: () => 'T1',
    readExamples: jest.fn(async () => examplesFor(roundId)),
    getJiraClient: () => ({ getIssue: jest.fn(async () => ({ ok: true, status: 200, data: {} })) }),
    suggest: jest.fn(),
  });
  return { service, repo };
}

describe('linkStory and Judge rounds', () => {
  test('refuses examples from a JUDGE round, and saves nothing', async () => {
    const { service, repo } = bugCheckSetup('judge-1');
    await expect(service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'a1' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(repo.saveBugCheck).not.toHaveBeenCalled();
  });

  test('a LIVE round is unaffected although a Judge round exists', async () => {
    const { service } = bugCheckSetup('live-1');
    const result = await service.linkStory({ bugKey: 'BUG-1', storyKey: 'SYM-5', accountId: 'a1' });
    expect(result).toMatchObject({ status: 'LINKED', noExamples: false });
  });
});

// ---- release hook ---------------------------------------------------------
describe('approving a Judge round', () => {
  function approvalSetup(mode) {
    let round = { id: 'r1', issueKey: 'KAN-1', mode, status: 'RESOLVING', pmAccountId: 'pm-1', drafting: { state: 'READY' } };
    const repo = {
      getRound: jest.fn(async () => ({ ...round })),
      saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
      getQuestions: jest.fn(async () => [{ id: 'q1', text: 'First?', position: 1 }]),
      listExamples: jest.fn(async () => [
        { id: 'r1:q1:1', roundId: 'r1', questionId: 'q1', position: 1, given: 'g', when: 'w', then: 't', origin: 'AI' },
      ]),
    };
    const hook = jest.fn(async () => {});
    const writer = {
      readAgreedExamples: jest.fn(async () => null),
      writeAgreedExamples: jest.fn(async () => ({ ok: true, created: true })),
    };
    const service = createResolutionService({
      repo, audit: jest.fn(async () => {}), now: () => 'T1', enqueue: jest.fn(), writer, onExamplesApproved: hook,
    });
    return { service, hook, writer };
  }

  test('does not call releaseWaitingChecks (the hook) or write to Jira', async () => {
    const { service, hook, writer } = approvalSetup('JUDGE');
    await service.approveExamples({ roundId: 'r1', accountId: 'pm-1' });
    expect(hook).not.toHaveBeenCalled();
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
  });

  test('a LIVE approval does call the hook', async () => {
    const { service, hook } = approvalSetup('LIVE');
    await service.approveExamples({ roundId: 'r1', accountId: 'pm-1' });
    expect(hook).toHaveBeenCalledTimes(1);
  });
});

// ---- findActiveLiveRound (used by the MCP tools) --------------------------
describe('findActiveLiveRound and Judge rounds', () => {
  function repoSetup() {
    const store = new Map();
    const kvs = { get: async (k) => store.get(k), set: async (k, v) => void store.set(k, v) };
    return createKvsRepository({ kvs, WhereConditions: {} });
  }

  test('finds no data for a Judge key, even if the Judge round is indexed as LIVE', async () => {
    const repo = repoSetup();
    await repo.saveRound({ id: 'judge-1', issueKey: 'JUDGE-SAMPLE', mode: 'JUDGE', status: 'OPEN' });
    await repo.setActiveRoundId('JUDGE', 'JUDGE-SAMPLE', 'judge-1');
    expect(await repo.findActiveLiveRound('JUDGE-SAMPLE')).toBeNull();
    await repo.setActiveRoundId('LIVE', 'JUDGE-SAMPLE', 'judge-1');
    expect(await repo.findActiveLiveRound('JUDGE-SAMPLE')).toBeNull();
  });

  test('still finds the LIVE round of another key', async () => {
    const repo = repoSetup();
    await repo.saveRound({ id: 'judge-1', issueKey: 'JUDGE-SAMPLE', mode: 'JUDGE', status: 'OPEN' });
    await repo.saveRound({ id: 'live-1', issueKey: 'SYM-1', mode: 'LIVE', status: 'OPEN' });
    await repo.setActiveRoundId('LIVE', 'SYM-1', 'live-1');
    expect((await repo.findActiveLiveRound('SYM-1')).id).toBe('live-1');
  });
});
