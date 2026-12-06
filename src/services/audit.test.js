/**
 * Unit tests for writeAudit (R-RE-1.3, R-RE-1.4, R-RE-1.6), using a fake repo.
 */
import { writeAudit, ActorType, AuditAction } from './audit';
import { ErrorCodes } from '../lib/errors';

function fakeRepo() {
  const entries = new Map();
  return {
    entries,
    appendAudit: async (entry) => {
      entries.set(`${entry.roundId}#${entry.createdAt}#${entry.id}`, entry);
      return entry;
    },
  };
}

const base = {
  action: AuditAction.ROUND_STATUS_CHANGED,
  actorType: ActorType.HUMAN,
  actorAccountId: 'acc-1',
  roundId: 'r1',
};

describe('writeAudit', () => {
  test('same idempotencyKey and createdAt gives the same id and one record', async () => {
    const repo = fakeRepo();
    const args = { ...base, idempotencyKey: 'OPEN_TO_CLOSED', createdAt: '2024-01-01T00:00:00.000Z' };
    const a = await writeAudit(args, { repo });
    const b = await writeAudit(args, { repo });
    expect(a.id).toBe('r1:ROUND_STATUS_CHANGED:OPEN_TO_CLOSED');
    expect(b.id).toBe(a.id);
    expect(repo.entries.size).toBe(1);
  });

  test('without idempotencyKey each call gets a distinct id', async () => {
    const repo = fakeRepo();
    const a = await writeAudit(base, { repo });
    const b = await writeAudit(base, { repo });
    expect(a.id).not.toBe(b.id);
  });

  test('JUDGE mode sets sandbox, LIVE does not', async () => {
    const repo = fakeRepo();
    expect((await writeAudit({ ...base, mode: 'JUDGE' }, { repo })).sandbox).toBe(true);
    expect((await writeAudit(base, { repo })).sandbox).toBe(false);
  });

  test('drops detail keys that could hold answer text', async () => {
    const repo = fakeRepo();
    const entry = await writeAudit({ ...base, detail: { from: 'OPEN', text: 'secret', answer: 'x' } }, { repo });
    expect(entry.detail).toEqual({ from: 'OPEN' });
  });

  test('rejects missing action, bad actor type, and missing account for HUMAN/AI', async () => {
    const repo = fakeRepo();
    await expect(writeAudit({ ...base, action: undefined }, { repo })).rejects.toMatchObject({ code: ErrorCodes.INVALID_INPUT });
    await expect(writeAudit({ ...base, actorType: 'BOT' }, { repo })).rejects.toMatchObject({ code: ErrorCodes.INVALID_INPUT });
    await expect(writeAudit({ ...base, actorAccountId: null }, { repo })).rejects.toMatchObject({ code: ErrorCodes.INVALID_INPUT });
    await expect(writeAudit({ ...base, actorType: ActorType.AI, actorAccountId: null }, { repo })).rejects.toMatchObject({ code: ErrorCodes.INVALID_INPUT });
    expect(repo.entries.size).toBe(0);
  });

  test('APP actor needs no account id', async () => {
    const repo = fakeRepo();
    const entry = await writeAudit({ action: 'X', actorType: ActorType.APP }, { repo });
    expect(entry.actorAccountId).toBeNull();
    expect(entry.roundId).toBeNull();
  });
});
