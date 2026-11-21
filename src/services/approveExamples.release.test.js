/**
 * approveExamples calls the optional onExamplesApproved hook: once for LIVE,
 * never for JUDGE, and a failing hook never fails the approval.
 */
import { createResolutionService } from './resolutionService';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';

function setup({ mode = 'LIVE', onExamplesApproved } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode, status: 'RESOLVING', pmAccountId: 'pm-1', drafting: { state: 'READY' } };
  const questions = [{ id: 'q1', text: 'First?', position: 1 }];
  const examples = [{ id: 'r1:q1:1', roundId: 'r1', questionId: 'q1', position: 1, given: 'g', when: 'w', then: 't', origin: 'AI' }];
  const repo = {
    getRound: jest.fn(async () => ({ ...round })),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    getQuestions: jest.fn(async () => questions),
    listExamples: jest.fn(async () => examples),
  };
  const writer = {
    readAgreedExamples: jest.fn(async () => null),
    writeAgreedExamples: jest.fn(async () => ({ ok: true, created: true })),
  };
  const service = createResolutionService({
    repo,
    audit: jest.fn(async () => {}),
    now: () => NOW,
    enqueue: jest.fn(),
    writer,
    onExamplesApproved,
  });
  return { service };
}

const approve = (service) => service.approveExamples({ roundId: 'r1', accountId: 'pm-1' });

describe('onExamplesApproved hook', () => {
  test('runs once for a LIVE round with the issue key and client-safe examples', async () => {
    const hook = jest.fn(async () => {});
    const { service } = setup({ onExamplesApproved: hook });
    await expect(approve(service)).resolves.toMatchObject({ status: 'DONE' });
    expect(hook).toHaveBeenCalledTimes(1);
    const arg = hook.mock.calls[0][0];
    expect(arg.issueKey).toBe('KAN-1');
    expect(arg.round.id).toBe('r1');
    expect(arg.examples).toEqual([{ id: 'r1:q1:1', questionId: 'q1', given: 'g', when: 'w', then: 't' }]);
  });

  test('never runs for a JUDGE round', async () => {
    const hook = jest.fn(async () => {});
    const { service } = setup({ mode: 'JUDGE', onExamplesApproved: hook });
    await expect(approve(service)).resolves.toMatchObject({ status: 'DONE', sandbox: true });
    expect(hook).not.toHaveBeenCalled();
  });

  test('an exception in the hook does not fail the approval', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const hook = jest.fn(async () => { throw new Error('boom'); });
    const { service } = setup({ onExamplesApproved: hook });
    await expect(approve(service)).resolves.toMatchObject({ status: 'DONE' });
    expect(hook).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
