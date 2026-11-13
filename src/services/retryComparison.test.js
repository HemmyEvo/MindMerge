/**
 * Tests for roundService.retryComparison (comparison-engine task 8.2).
 * In-memory fakes only: no Forge runtime, queue or network.
 */
import { createRoundService, ANSWER_COMPARISON_QUEUE, COMPARISON_RETRY_COOLDOWN_MS } from './roundService';
import { AuditAction } from './audit';
import { ErrorCodes } from '../lib/errors';

const T0 = '2024-01-01T00:10:00.000Z';

function build({ round, enqueue, nowValue = T0 } = {}) {
  const rounds = new Map();
  if (round) rounds.set(round.id, { ...round });
  const repo = {
    rounds,
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id) } : null),
    saveRound: jest.fn(async (r) => {
      rounds.set(r.id, { ...r });
      return r;
    }),
  };
  const deps = {
    repo,
    getContext: jest.fn(),
    computeRisk: jest.fn(),
    enqueue: enqueue || jest.fn(async () => 'job-1'),
    audit: jest.fn(async () => ({})),
    now: () => nowValue,
    newId: () => 'unused',
  };
  return { service: createRoundService(deps), deps, repo };
}

const closedRound = (extra = {}) => ({
  id: 'r1',
  issueKey: 'KAN-2',
  mode: 'LIVE',
  status: 'CLOSED',
  pmAccountId: 'pm-1',
  closedAt: '2024-01-01T00:00:00.000Z',
  ...extra,
});

describe('retryComparison', () => {
  test('PM re-enqueues answer-comparison with only the round id and audits it', async () => {
    const { service, deps, repo } = build({ round: closedRound() });

    const result = await service.retryComparison({ roundId: 'r1', accountId: 'pm-1' });

    expect(result).toEqual({ status: 'CLOSED', requestedAt: T0 });
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue).toHaveBeenCalledWith(ANSWER_COMPARISON_QUEUE, { roundId: 'r1' });
    // Status unchanged, retry time stored for the rate limit.
    expect(repo.rounds.get('r1')).toMatchObject({ status: 'CLOSED', comparisonRetryAt: T0 });
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.COMPARISON_RETRY_REQUESTED,
        actorType: 'HUMAN',
        actorAccountId: 'pm-1',
        roundId: 'r1',
        detail: { status: 'CLOSED' },
      })
    );
  });

  test('a non-PM caller is rejected, audited, and nothing is queued', async () => {
    const { service, deps, repo } = build({ round: closedRound() });

    await expect(service.retryComparison({ roundId: 'r1', accountId: 'dev-1' })).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
    });
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.COMPARISON_RETRY_REJECTED,
        actorAccountId: 'dev-1',
        detail: { reason: 'NOT_PM' },
      })
    );
  });

  test.each(['DRAFT', 'OPEN', 'REVEALED', 'RESOLVING', 'DONE'])('status %s is INVALID_STATE', async (status) => {
    const { service, deps } = build({ round: closedRound({ status }) });

    await expect(service.retryComparison({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_STATE,
    });
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: { reason: 'ROUND_NOT_CLOSED' } }));
  });

  test('missing identity, missing id and unknown round are rejected', async () => {
    const { service, deps } = build({ round: closedRound() });
    await expect(service.retryComparison({ roundId: 'r1' })).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    await expect(service.retryComparison({ accountId: 'pm-1' })).rejects.toMatchObject({ code: ErrorCodes.INVALID_INPUT });
    await expect(service.retryComparison({ roundId: 'nope', accountId: 'pm-1' })).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  test('enqueue failure returns a safe error, keeps CLOSED and clears the rate-limit stamp', async () => {
    const enqueue = jest.fn(async () => {
      throw new Error('queue down');
    });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { service, deps, repo } = build({ round: closedRound(), enqueue });

    const error = await service.retryComparison({ roundId: 'r1', accountId: 'pm-1' }).catch((e) => e);
    spy.mockRestore();

    expect(error.code).toBe(ErrorCodes.INTERNAL);
    expect(error.message).not.toMatch(/queue down/);
    expect(repo.rounds.get('r1').status).toBe('CLOSED');
    expect(repo.rounds.get('r1').comparisonRetryAt).toBeNull();
    expect(deps.audit).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.COMPARISON_RETRY_REQUESTED })
    );
  });

  test('a second retry inside the cooldown is rejected; after it, allowed', async () => {
    const recent = new Date(new Date(T0).getTime() - (COMPARISON_RETRY_COOLDOWN_MS - 1000)).toISOString();
    const tooSoon = build({ round: closedRound({ comparisonRetryAt: recent }) });
    await expect(tooSoon.service.retryComparison({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({
      code: ErrorCodes.INVALID_STATE,
    });
    expect(tooSoon.deps.enqueue).not.toHaveBeenCalled();
    expect(tooSoon.deps.audit).toHaveBeenCalledWith(expect.objectContaining({ detail: { reason: 'TOO_SOON' } }));

    const old = new Date(new Date(T0).getTime() - (COMPARISON_RETRY_COOLDOWN_MS + 1000)).toISOString();
    const later = build({ round: closedRound({ comparisonRetryAt: old }) });
    await later.service.retryComparison({ roundId: 'r1', accountId: 'pm-1' });
    expect(later.deps.enqueue).toHaveBeenCalledTimes(1);
  });

  test('the retry stamp is saved before the job is queued (worker save is never overwritten)', async () => {
    const order = [];
    const { service, repo, deps } = build({ round: closedRound() });
    repo.saveRound.mockImplementation(async (r) => {
      order.push('save');
      repo.rounds.set(r.id, { ...r });
    });
    deps.enqueue.mockImplementation(async () => order.push('enqueue'));

    await service.retryComparison({ roundId: 'r1', accountId: 'pm-1' });
    expect(order).toEqual(['save', 'enqueue']);
  });
});
