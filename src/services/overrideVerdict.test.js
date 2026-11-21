/**
 * Tests for overrideVerdict (R-CE-3.1 to R-CE-3.5) and its resolver.
 * In-memory fakes only: no Forge runtime or network.
 */
import { createComparisonService } from './comparisonService';
import { setRepository } from '../storage/repository';
import { overrideVerdict as overrideResolver } from '../resolvers/index';

jest.mock('@forge/events', () => ({ Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })) }));

const NOW = '2024-01-01T12:00:00.000Z';

function setup({ status = 'REVEALED', mode = 'LIVE', aiVerdict = 'DIFFERENT', verdict = aiVerdict } = {}) {
  const round = { id: 'r1', issueKey: 'KAN-1', mode, status, pmAccountId: 'pm-1' };
  const players = [
    { id: 'p-pm', accountId: 'pm-1', role: 'PM', simulated: false },
    { id: 'p-dev', accountId: 'dev-1', role: 'DEV', simulated: false },
    // Simulated player whose accountId a spoofer might try to use.
    { id: 'p-sim', accountId: 'sim-acc', role: 'QA', simulated: true },
  ];
  const questions = [{ id: 'q1', position: 1, text: 'Q1' }];
  const answers = [
    { questionId: 'q1', playerId: 'p-pm', text: 'pm says' },
    { questionId: 'q1', playerId: 'p-dev', text: 'dev says' },
  ];
  let comparison = {
    id: 'r1:q1', roundId: 'r1', questionId: 'q1', aiVerdict, verdict, reason: 'why',
    groups: [{ outcome: 'x', labels: ['A'] }, { outcome: 'y', labels: ['B'] }],
    labelMap: { A: 'p-pm', B: 'p-dev' }, overriddenBy: null, fallback: false,
  };
  const auditRows = [];
  const repo = {
    getRound: jest.fn(async () => ({ ...round })),
    getPlayers: jest.fn(async () => players.map((p) => ({ ...p }))),
    getQuestions: jest.fn(async () => questions),
    getAnswers: jest.fn(async () => answers),
    getComparison: jest.fn(async (_r, q) => (q === 'q1' ? { ...comparison } : null)),
    listComparisons: jest.fn(async () => [{ ...comparison }]),
    saveComparison: jest.fn(async (c) => { comparison = { ...c }; return c; }),
    appendAudit: jest.fn(async (e) => { auditRows.push(e); return e; }),
  };
  const audit = jest.fn(async (entry) => { auditRows.push(entry); });
  const service = createComparisonService({ repo, audit, now: () => NOW });
  return { service, repo, audit, auditRows, getComparison: () => comparison };
}

const call = (service, accountId, verdict, extra = {}) =>
  service.overrideVerdict({ roundId: 'r1', questionId: 'q1', verdict, accountId, ...extra });

describe('overrideVerdict role matrix', () => {
  const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
  const ALLOWED_STATUS = ['REVEALED', 'RESOLVING'];
  const ACTORS = ['pm-1', 'dev-1', 'stranger', 'sim-acc'];
  const TARGETS = ['AGREED', 'DIFFERENT', 'UNCLEAR'];

  const cases = [];
  for (const status of STATUSES) for (const actor of ACTORS) for (const target of TARGETS) cases.push([status, actor, target]);

  test.each(cases)('status %s, actor %s, target %s', async (status, actor, target) => {
    // Current verdict DIFFERENT; target DIFFERENT is therefore a no-op for allowed callers.
    const { service, repo, auditRows } = setup({ status, aiVerdict: 'DIFFERENT' });
    const outcome = await call(service, actor, target).then((r) => ({ ok: r }), (e) => ({ err: e }));

    const isPm = actor === 'pm-1';
    const invited = isPm || actor === 'dev-1';
    let expected; // 'ok' | error code
    if (!invited) expected = 'FORBIDDEN';
    else if (!ALLOWED_STATUS.includes(status)) expected = 'INVALID_STATE';
    else if (!isPm && target !== 'AGREED') expected = 'FORBIDDEN';
    else expected = 'ok';

    if (expected === 'ok') {
      expect(outcome.ok).toBeDefined();
      expect(outcome.ok.verdict).toBe(target);
      expect(outcome.ok.aiVerdict).toBe('DIFFERENT');
      expect(outcome.ok.changed).toBe(target !== 'DIFFERENT');
    } else {
      expect(outcome.err.code).toBe(expected);
      expect(repo.saveComparison).not.toHaveBeenCalled();
      // Rejected attempts are audited, naming the caller.
      expect(auditRows).toHaveLength(1);
      expect(auditRows[0]).toMatchObject({ action: 'VERDICT_OVERRIDE_REJECTED', actorAccountId: actor });
    }
  });
});

describe('overrideVerdict behaviour', () => {
  test('PM override keeps aiVerdict and records verdict + overriddenBy', async () => {
    const { service, getComparison } = setup({ aiVerdict: 'AGREED' });
    const result = await call(service, 'pm-1', 'DIFFERENT');
    expect(getComparison()).toMatchObject({ aiVerdict: 'AGREED', verdict: 'DIFFERENT', overriddenBy: 'pm-1' });
    expect(result).toMatchObject({ changed: true, verdict: 'DIFFERENT', aiVerdict: 'AGREED', overriddenBy: 'pm-1' });
  });

  test('invited DEV may turn UNCLEAR into AGREED', async () => {
    const { service, getComparison } = setup({ aiVerdict: 'UNCLEAR' });
    await call(service, 'dev-1', 'AGREED');
    expect(getComparison()).toMatchObject({ aiVerdict: 'UNCLEAR', verdict: 'AGREED', overriddenBy: 'dev-1' });
  });

  test('RESOLVING status is allowed', async () => {
    const { service } = setup({ status: 'RESOLVING' });
    expect((await call(service, 'dev-1', 'AGREED')).changed).toBe(true);
  });

  test('no-op: same verdict writes nothing and audits nothing', async () => {
    const { service, repo, auditRows } = setup({ aiVerdict: 'DIFFERENT' });
    const result = await call(service, 'pm-1', 'DIFFERENT');
    expect(result.changed).toBe(false);
    expect(repo.saveComparison).not.toHaveBeenCalled();
    expect(auditRows).toHaveLength(0);
  });

  test('audit holds old verdict, new verdict and actor', async () => {
    const { service, auditRows } = setup({ aiVerdict: 'DIFFERENT' });
    await call(service, 'dev-1', 'AGREED');
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      action: 'VERDICT_OVERRIDDEN',
      actorType: 'HUMAN',
      actorAccountId: 'dev-1',
      roundId: 'r1',
      mode: 'LIVE',
      detail: { questionId: 'q1', from: 'DIFFERENT', to: 'AGREED', actorRole: 'PLAYER' },
    });
  });

  test('JUDGE rounds work and the audit carries the JUDGE mode', async () => {
    const { service, auditRows } = setup({ mode: 'JUDGE' });
    await call(service, 'pm-1', 'AGREED');
    expect(auditRows[0].mode).toBe('JUDGE');
  });

  test('JUDGE round: "Actually the same" turns DIFFERENT into AGREED, sandbox-tagged and audited', async () => {
    const { service, getComparison, auditRows } = setup({ mode: 'JUDGE', aiVerdict: 'DIFFERENT' });
    const result = await call(service, 'dev-1', 'AGREED');
    expect(result).toMatchObject({ changed: true, verdict: 'AGREED', aiVerdict: 'DIFFERENT', overriddenBy: 'dev-1' });
    expect(getComparison()).toMatchObject({ verdict: 'AGREED', overriddenBy: 'dev-1' });
    expect(auditRows[0]).toMatchObject({ action: 'VERDICT_OVERRIDDEN', mode: 'JUDGE', roundId: 'r1' });
  });

  test('a second override uses the already-overridden verdict as "from"', async () => {
    const { service, auditRows } = setup({ aiVerdict: 'DIFFERENT' });
    await call(service, 'dev-1', 'AGREED');
    await call(service, 'pm-1', 'UNCLEAR');
    expect(auditRows[1].detail).toMatchObject({ from: 'AGREED', to: 'UNCLEAR', actorRole: 'PM' });
  });

  test('validation: bad verdict, missing question, missing round', async () => {
    const { service, repo } = setup();
    await expect(call(service, 'pm-1', 'MAYBE')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(call(service, 'pm-1', undefined)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(service.overrideVerdict({ roundId: 'r1', questionId: 'nope', verdict: 'AGREED', accountId: 'pm-1' }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
    repo.getRound.mockResolvedValueOnce(null);
    await expect(call(service, 'pm-1', 'AGREED')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(service, '', 'AGREED')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('result is client-safe: no labelMap, no labels, no player ids', async () => {
    const { service } = setup();
    const result = await call(service, 'pm-1', 'AGREED');
    const json = JSON.stringify(result);
    expect(json).not.toContain('labelMap');
    expect(json).not.toContain('p-dev');
    expect(json).not.toContain('"labels"');
    expect(result.reveal.questions[0]).toMatchObject({ verdict: 'AGREED', aiVerdict: 'DIFFERENT', overriddenBy: 'pm-1' });
  });
});

describe('overrideVerdict resolver', () => {
  test('identity comes from req.context; payload identity is ignored', async () => {
    const t = setup({ aiVerdict: 'DIFFERENT' });
    setRepository(t.repo);
    const res = await overrideResolver({
      context: { accountId: 'dev-1' },
      // Forged identity fields must be stripped.
      payload: { roundId: 'r1', questionId: 'q1', verdict: 'AGREED', accountId: 'pm-1', pmAccountId: 'dev-1' },
    });
    expect(res.error).toBeUndefined();
    expect(t.getComparison().overriddenBy).toBe('dev-1');
    expect(JSON.stringify(res)).not.toContain('labelMap');
  });

  test('forged PM identity cannot unlock a PM-only verdict', async () => {
    const t = setup({ aiVerdict: 'AGREED' });
    setRepository(t.repo);
    const res = await overrideResolver({
      context: { accountId: 'dev-1' },
      payload: { roundId: 'r1', questionId: 'q1', verdict: 'DIFFERENT', accountId: 'pm-1' },
    });
    expect(res.error.code).toBe('FORBIDDEN');
    expect(t.repo.saveComparison).not.toHaveBeenCalled();
  });

  test('missing caller identity is FORBIDDEN', async () => {
    const res = await overrideResolver({ context: {}, payload: { roundId: 'r1', questionId: 'q1', verdict: 'AGREED' } });
    expect(res.error.code).toBe('FORBIDDEN');
  });
});
