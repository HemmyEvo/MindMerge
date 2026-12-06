// Task 3.5 (R-JM-6.1): a whole Judge flow, run through the REAL services, makes
// no Jira/Confluence request, no asApp/asUser call and no outbound fetch.
jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn(async () => 'job') })) }));

// Every way a Forge function can reach Atlassian or the network is a spy.
// `route` is the tagged template Forge uses to build REST paths.
jest.mock('@forge/api', () => {
  const asApp = jest.fn();
  const asUser = jest.fn();
  const requestJira = jest.fn();
  const requestConfluence = jest.fn();
  const fetch = jest.fn();
  return {
    __esModule: true,
    __spies: { asApp, asUser, requestJira, requestConfluence, fetch },
    default: { asApp, asUser, fetch },
    asApp,
    asUser,
    requestJira,
    requestConfluence,
    fetch,
    route: (strings, ...values) => strings.reduce((out, s, i) => out + s + (i < values.length ? values[i] : ''), ''),
  };
});

import * as forgeApi from '@forge/api';
import { createJudgeService } from '../services/judgeService';
import { createRoundService } from '../services/roundService';
import { createResolutionService } from '../services/resolutionService';
import { createKvsRepository } from '../storage/kvsRepository';
import { createAnswerComparisonWorker } from '../workers/answerComparisonConsumer';
import { writeAudit } from '../services/audit';
import { SCRIPTED_QUESTIONS } from './scriptedQuestions';

/** In-memory kvs with delete and prefix query with cursor paging (copied from judgeService.reset.test.js). */
function createFakeKvs() {
  const store = new Map();
  return {
    store,
    kvs: {
      get: async (key) => store.get(key),
      set: async (key, value) => void store.set(key, value),
      delete: async (key) => void store.delete(key),
      query: () => {
        let prefix = '';
        let max = 10;
        let after;
        const builder = {
          where: (_field, condition) => {
            prefix = condition.prefix;
            return builder;
          },
          limit: (n) => {
            max = n;
            return builder;
          },
          cursor: (c) => {
            after = c;
            return builder;
          },
          getMany: async () => {
            let matching = [...store.entries()].filter(([k]) => k.startsWith(prefix));
            if (after !== undefined) matching = matching.slice(matching.findIndex(([k]) => k === after) + 1);
            const page = matching.slice(0, max);
            const result = { results: page.map(([key, value]) => ({ key, value })) };
            if (matching.length > max) result.nextCursor = page[page.length - 1][0];
            return result;
          },
        };
        return builder;
      },
    },
    WhereConditions: { beginsWith: (prefix) => ({ prefix }) },
  };
}

const ACCOUNT = 'viewer-1';
const ROUND_ID = `judge:${ACCOUNT}`;

describe('Judge flow isolation', () => {
  test('start -> quick picks (reveal) -> resolve -> decisions -> approve makes no Jira or asApp call', async () => {
    const repo = createKvsRepository(createFakeKvs());
    const clock = { ms: Date.parse('2025-01-01T00:00:00.000Z') };
    // Each call moves the clock so audit keys (which include the time) stay distinct.
    const now = () => new Date((clock.ms += 1000)).toISOString();
    const audit = (entry) => writeAudit(entry, { repo });

    // The worker must never need a model: fixtures already hold every comparison.
    const runTask = jest.fn(() => {
      throw new Error('AI must not be called');
    });
    const worker = createAnswerComparisonWorker({ getRepo: () => repo, runTask, audit, now, log: () => {} });
    const roundService = createRoundService({
      repo,
      enqueue: jest.fn(async () => 'job'),
      audit,
      now,
      newId: () => 'x',
      getContext: jest.fn(),
      computeRisk: jest.fn(),
    });
    const judge = createJudgeService({ repo, audit, now, roundService, processComparison: worker.process });

    // A spy writer: the only legal way to Jira. It must stay untouched in Judge Mode.
    const writer = { writeAgreedExamples: jest.fn(), readAgreedExamples: jest.fn() };
    const enqueue = jest.fn(async () => 'job');
    const resolution = createResolutionService({ repo, audit, now, enqueue, writer });

    // 1) Start and 2) answer with quick picks, which reveals the round.
    await judge.startJudgeRound({ accountId: ACCOUNT });
    await judge.submitJudgeAnswers({
      roundId: ROUND_ID,
      accountId: ACCOUNT,
      answers: SCRIPTED_QUESTIONS.map((q) => ({ questionId: q.id, pickKey: q.picks[0].pickKey })),
    });
    expect((await repo.getRound(ROUND_ID)).status).toBe('REVEALED');
    const closeAudit = (await repo.listAudit(ROUND_ID)).find(
      (entry) => entry.action === 'ROUND_STATUS_CHANGED' && entry.detail.to === 'CLOSED'
    );
    expect(closeAudit.id).toBe(`${ROUND_ID}:ROUND_STATUS_CHANGED:OPEN_TO_CLOSED`);

    // 3) Resolve with custom text per question, then 4) approve.
    await resolution.startResolution({ roundId: ROUND_ID, accountId: ACCOUNT });
    await resolution.saveDecisions({
      roundId: ROUND_ID,
      accountId: ACCOUNT,
      decisions: SCRIPTED_QUESTIONS.map((q) => ({ questionId: q.id, customText: `Agreed behaviour for ${q.id}.` })),
    });
    const approved = await resolution.approveExamples({ roundId: ROUND_ID, accountId: ACCOUNT });

    expect(approved).toMatchObject({ status: 'DONE', sandbox: true });
    expect((await repo.getRound(ROUND_ID)).status).toBe('DONE');

    // Nothing reached Jira, Confluence, the network, or the app identity.
    expect(runTask).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(writer.readAgreedExamples).not.toHaveBeenCalled();
    for (const name of ['asApp', 'asUser', 'requestJira', 'requestConfluence', 'fetch']) {
      expect(forgeApi.__spies[name]).not.toHaveBeenCalled();
    }
  });
});
