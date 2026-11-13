/**
 * Tests for startResolution (R-CE-4.1, R-CE-4.7) and its resolver.
 * In-memory fakes only: no Forge runtime or network.
 */
import { createResolutionService } from './resolutionService';
import { setRepository } from '../storage/repository';
import { startResolution as startResolutionResolver } from '../resolvers/index';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';
const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];

function makeRepo({ status = 'REVEALED', mode = 'LIVE' } = {}) {
  let round = { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1' };
  const audits = [];
  const repo = {
    getRound: jest.fn(async (id) => (id === 'r1' ? { ...round } : null)),
    saveRound: jest.fn(async (r) => { round = { ...r }; return r; }),
    appendAudit: jest.fn(async (e) => { audits.push(e); return e; }),
  };
  return { repo, audits, getRound: () => round };
}

function setup(opts) {
  const fake = makeRepo(opts);
  const audit = jest.fn(async (entry) => { fake.audits.push(entry); });
  const service = createResolutionService({ repo: fake.repo, audit, now: () => NOW, enqueue: jest.fn() });
  return { service, audit, ...fake };
}

describe('startResolution', () => {
  test('PM moves REVEALED -> RESOLVING and the change is audited as HUMAN + PM id', async () => {
    const { service, repo, audits, getRound } = setup();
    const res = await service.startResolution({ roundId: 'r1', accountId: 'pm-1' });

    expect(res).toEqual({ roundId: 'r1', status: 'RESOLVING' });
    expect(getRound().status).toBe('RESOLVING');
    expect(repo.saveRound).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'RESOLUTION_STARTED',
      actorType: 'HUMAN',
      actorAccountId: 'pm-1',
      roundId: 'r1',
      detail: { from: 'REVEALED', to: 'RESOLVING' },
    });
  });

  test.each(['dev-1', 'stranger'])('non-PM %s gets FORBIDDEN, audited, and nothing changes', async (actor) => {
    const { service, repo, audits, getRound } = setup();
    await expect(service.startResolution({ roundId: 'r1', accountId: actor })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(getRound().status).toBe('REVEALED');
    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'RESOLUTION_REJECTED',
      actorType: 'HUMAN',
      actorAccountId: actor,
      detail: { reason: 'NOT_PM' },
    });
  });

  test.each(STATUSES.filter((s) => s !== 'REVEALED'))('PM on a %s round gets INVALID_STATE, audited', async (status) => {
    const { service, repo, audits } = setup({ status });
    await expect(service.startResolution({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });

    expect(repo.saveRound).not.toHaveBeenCalled();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: 'RESOLUTION_REJECTED', detail: { reason: 'ROUND_NOT_REVEALED', status } });
  });

  test('a non-PM learns nothing about the status (FORBIDDEN in every status)', async () => {
    for (const status of STATUSES) {
      const { service } = setup({ status });
      await expect(service.startResolution({ roundId: 'r1', accountId: 'stranger' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  test('double click: second call is INVALID_STATE and adds no second STARTED audit', async () => {
    const { service, audits, repo } = setup();
    await service.startResolution({ roundId: 'r1', accountId: 'pm-1' });
    await expect(service.startResolution({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_STATE' });

    expect(repo.saveRound).toHaveBeenCalledTimes(1);
    expect(audits.filter((a) => a.action === 'RESOLUTION_STARTED')).toHaveLength(1);
  });

  test('JUDGE rounds are allowed and the audit entry carries the JUDGE mode', async () => {
    const { service, audits, getRound } = setup({ mode: 'JUDGE' });
    await service.startResolution({ roundId: 'r1', accountId: 'pm-1' });
    expect(getRound().status).toBe('RESOLVING');
    expect(audits[0].mode).toBe('JUDGE');
  });

  test('input errors: missing account, missing round id, unknown round', async () => {
    const { service } = setup();
    await expect(service.startResolution({ roundId: 'r1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.startResolution({ accountId: 'pm-1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.startResolution({ roundId: 'nope', accountId: 'pm-1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('startResolution resolver identity', () => {
  const ctx = (accountId) => ({ accountId, cloudId: 'c1', extension: { issue: { key: 'KAN-1' } } });

  test('uses req.context.accountId, ignoring an accountId in the payload', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    // Caller is a stranger who claims to be the PM in the payload.
    const res = await startResolutionResolver({ context: ctx('stranger'), payload: { roundId: 'r1', accountId: 'pm-1' } });
    expect(res.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(fake.getRound().status).toBe('REVEALED');
  });

  test('the real PM from the context succeeds', async () => {
    const fake = makeRepo();
    setRepository(fake.repo);
    const res = await startResolutionResolver({ context: ctx('pm-1'), payload: { roundId: 'r1' } });
    expect(res).toEqual({ roundId: 'r1', status: 'RESOLVING' });
    expect(fake.audits.some((a) => a.actorAccountId === 'pm-1' && a.action === 'RESOLUTION_STARTED')).toBe(true);
  });
});
