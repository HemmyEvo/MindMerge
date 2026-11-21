/**
 * Judge Mode resolution (R-JM-4.1, 4.2, 4.3, 3.5): a JUDGE round gets template
 * drafts instantly (no queue), and approval never touches Jira.
 * In-memory fakes only, same style as saveDecisions.test.js.
 */
import { createResolutionService } from './resolutionService';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';

function setup(mode) {
  let round = { id: 'r1', issueKey: 'JUDGE-1', mode, status: 'RESOLVING', pmAccountId: 'pm-1' };
  let examples = [];
  const questions = [
    { id: 'q1', text: 'Q one?', position: 1 },
    { id: 'q2', text: 'Q two?', position: 2 },
  ];
  const repo = {
    getRound: jest.fn(async () => ({ ...round })),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    getQuestions: jest.fn(async () => questions),
    getPlayers: jest.fn(async () => []),
    getAnswers: jest.fn(async () => []),
    saveDecision: jest.fn(async (d) => d),
    saveExamples: jest.fn(async (_id, list) => { examples = list; return list; }),
    listExamples: jest.fn(async () => examples),
  };
  const enqueue = jest.fn(async () => {});
  const writer = { writeAgreedExamples: jest.fn(async () => ({ created: true })), readAgreedExamples: jest.fn(async () => null) };
  const audit = jest.fn(async () => {});
  const service = createResolutionService({ repo, audit, now: () => NOW, enqueue, writer });
  return { service, repo, enqueue, writer, getRound: () => round };
}

const DECISIONS = [
  { questionId: 'q1', customText: 'Show an error banner.' },
  { questionId: 'q2', customText: 'Retry once.' },
];

describe('Judge Mode resolution', () => {
  test('JUDGE round: examples are READY immediately and nothing is enqueued', async () => {
    const { service, repo, enqueue, getRound } = setup('JUDGE');
    const res = await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: DECISIONS });

    expect(res).toMatchObject({ drafting: 'READY', generation: 1, saved: 2 });
    expect(enqueue).not.toHaveBeenCalled();
    expect(repo.saveExamples).toHaveBeenCalledTimes(1);
    const saved = repo.saveExamples.mock.calls[0][1];
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((e) => e.origin === 'TEMPLATE' && e.given && e.when && e.then && e.position >= 1)).toBe(true);
    expect(getRound().drafting).toEqual({ state: 'READY', origin: 'TEMPLATE', generation: 1 });
  });

  test('LIVE round still enqueues the drafting job', async () => {
    const { service, repo, enqueue } = setup('LIVE');
    const res = await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: DECISIONS });
    expect(res.drafting).toBe('QUEUED');
    expect(enqueue).toHaveBeenCalledWith('example-drafting', { roundId: 'r1', generation: 1 });
    expect(repo.saveExamples).not.toHaveBeenCalled();
  });

  test('approving a JUDGE round is sandboxed: DONE and the Jira writer is never called', async () => {
    const { service, writer, getRound } = setup('JUDGE');
    await service.saveDecisions({ roundId: 'r1', accountId: 'pm-1', decisions: DECISIONS });
    const res = await service.approveExamples({ roundId: 'r1', accountId: 'pm-1' });

    expect(res).toMatchObject({ status: 'DONE', sandbox: true });
    expect(getRound().status).toBe('DONE');
    expect(writer.readAgreedExamples).not.toHaveBeenCalled();
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
  });
});
