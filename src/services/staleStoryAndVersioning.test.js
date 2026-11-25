/**
 * Comprehensive unit tests for Tasks 3.3, 3.4, 4.1, 4.2, and 4.4:
 *   - 3.3 Story-change hash detection (STALE), PM Continue / Restart, approval blocking
 *   - 3.4 Answer comparison impact level & deterministic downgrade without citation
 *   - 4.1 Agreed examples version incrementing (v1 -> v2) and history tracking
 *   - 4.2 report_tests `example_version` stale check & warning
 *   - 4.4 Test Check 3-part verification summary (never all-green with contradictions)
 */
import { createRoundService } from './roundService';
import { createResolutionService } from './resolutionService';
import { toClientShape } from './agreedExamplesReader';
import { createTestCheckService, TEST_MATCH_QUEUE } from './testCheckService';
import { computeStoryHash, hasStoryChanged } from '../lib/storyHash';
import {
  COMPARISON_SCHEMA,
  enforceImpactEvidence,
  validateComparison,
} from '../ai/tasks/answerComparison';
import { validateAgainstSchema } from '../ai/schemaValidator';
import { buildRevealView } from './comparisonService';
import { impactAppearance, impactLabel } from '../frontend/revealHelpers';
import { buildViewModel } from '../frontend/agreedExamplesHelpers';
import { buildTestCheckStatusSummary } from '../frontend/testCheckHelpers';
import { createReportTestsTool, reportTestsSchema } from '../mcp/reportTests';
import { withToolGuard } from '../mcp/withToolGuard';
import { createGetAgreedExamplesTool } from '../mcp/getAgreedExamples';

jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

describe('Task 3.3 — Story-change detection (STALE), confirm & restart', () => {
  const INITIAL_STORY = {
    source_ref: 'PAY-318',
    summary: 'Pay by card at checkout',
    text: 'As a customer, I can pay by card.',
    acceptanceCriteria: 'Valid card accepted; Failure shows Try again',
  };
  const UPDATED_STORY = {
    ...INITIAL_STORY,
    acceptanceCriteria: 'Valid card accepted; Timeout keeps status UNRESOLVED',
  };

  function setupRoundHarness({ storyRef = { current: INITIAL_STORY } } = {}) {
    const store = {
      rounds: new Map(),
      active: new Map(),
      players: new Map(),
      questions: new Map(),
      answers: new Map(),
      comparisons: new Map(),
      examples: new Map(),
      decisions: new Map(),
      audits: [],
    };
    let seq = 1;
    const repo = {
      getActiveRoundId: async (mode, key) => store.active.get(`${mode}:${key}`) || null,
      setActiveRoundId: async (mode, key, id) => store.active.set(`${mode}:${key}`, id),
      getRound: async (id) => (store.rounds.has(id) ? { ...store.rounds.get(id) } : null),
      saveRound: async (r) => {
        store.rounds.set(r.id, { ...r });
        return r;
      },
      getPlayers: async (id) => store.players.get(id) || [],
      savePlayers: async (id, list) => store.players.set(id, list),
      getQuestions: async (id) => store.questions.get(id) || [],
      getAnswers: async (id) => store.answers.get(id) || [],
      listComparisons: async () => [],
      listExamples: async (id) => store.examples.get(id) || [],
      listDecisions: async (id) => store.decisions.get(id) || [],
    };
    const audit = jest.fn(async (entry) => {
      store.audits.push(entry);
    });
    const roundSvc = createRoundService({
      repo,
      getContext: async () => ({ story: storyRef.current, pages: [], pastBugs: [], warnings: [] }),
      getStory: async () => storyRef.current,
      computeRisk: () => ({ level: 'MEDIUM', flags: [] }),
      enqueue: async () => 'job-1',
      audit,
      now: () => '2026-11-24T12:00:00.000Z',
      newId: () => `r-${seq++}`,
    });
    return { store, repo, roundSvc, audit };
  }

  test('unchanged story stays clean; changed story marks round STALE and audits', async () => {
    const storyRef = { current: { summary: 'Pay by card', text: 'Body', acceptanceCriteria: 'AC 1' } };
    const { store, roundSvc } = setupRoundHarness({ storyRef });
    const started = await roundSvc.startRound({ issueKey: 'PAY-318', mode: 'LIVE', accountId: 'pm-1' });

    const s1 = await roundSvc.getRoundState({ roundId: started.roundId, accountId: 'pm-1' });
    expect(s1.round.stale).toBe(false);

    // Edit story AC in Jira
    storyRef.current = { ...storyRef.current, acceptanceCriteria: 'AC 1 edited' };
    const s2 = await roundSvc.getRoundState({ roundId: started.roundId, accountId: 'pm-1' });
    expect(s2.round.stale).toBe(true);
    expect(s2.round.staleStatus).toBe('STALE');
    expect(store.audits.some((a) => a.action === 'ROUND_STALE_DETECTED')).toBe(true);
  });

  test('only PM may confirm or restart stale round; Continue clears STALE until another edit', async () => {
    const storyRef = { current: { summary: 'Pay', text: 'Body', acceptanceCriteria: 'AC 1' } };
    const { store, repo, roundSvc } = setupRoundHarness({ storyRef });
    const started = await roundSvc.startRound({ issueKey: 'PAY-318', mode: 'LIVE', accountId: 'pm-1' });
    storyRef.current = { ...storyRef.current, summary: 'Pay v2' };
    await roundSvc.getRoundState({ roundId: started.roundId, accountId: 'pm-1' });

    await expect(
      roundSvc.confirmStaleRound({ roundId: started.roundId, decision: 'CONTINUE', accountId: 'dev-1' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const confirmed = await roundSvc.confirmStaleRound({
      roundId: started.roundId,
      decision: 'CONTINUE',
      accountId: 'pm-1',
    });
    expect(confirmed).toMatchObject({ decision: 'CONTINUE', stale: false, staleStatus: 'CONFIRMED' });
    expect(store.audits.some((a) => a.action === 'ROUND_STALE_CONFIRMED' && a.detail.decision === 'CONTINUE')).toBe(true);

    const afterConfirm = await roundSvc.getRoundState({ roundId: started.roundId, accountId: 'pm-1' });
    expect(afterConfirm.round.stale).toBe(false);

    // Another edit triggers STALE again
    storyRef.current = { ...storyRef.current, summary: 'Pay v3' };
    const staleAgain = await roundSvc.getRoundState({ roundId: started.roundId, accountId: 'pm-1' });
    expect(staleAgain.round.stale).toBe(true);

    // PM Restart archives the old round and starts a fresh DRAFT round with the v3 hash
    const restarted = await roundSvc.confirmStaleRound({
      roundId: started.roundId,
      decision: 'RESTART',
      accountId: 'pm-1',
    });
    expect(restarted.decision).toBe('RESTART');
    expect(restarted.roundId).not.toBe(started.roundId);
    const oldRound = await repo.getRound(started.roundId);
    expect(oldRound.status).toBe('DONE');
    const newRound = await repo.getRound(restarted.roundId);
    expect(newRound.status).toBe('DRAFT');
    expect(newRound.storyHash).toBe(computeStoryHash(storyRef.current));
  });

  test('approveExamples blocks when story changed or round is STALE, succeeds after PM confirm', async () => {
    const storyRef = { current: { summary: 'Pay', text: 'Body', acceptanceCriteria: 'AC 1' } };
    let round = {
      id: 'r1',
      issueKey: 'PAY-318',
      mode: 'LIVE',
      status: 'RESOLVING',
      pmAccountId: 'pm-1',
      storyHash: computeStoryHash(storyRef.current),
      stale: null,
    };
    const audits = [];
    const repo = {
      getRound: async () => ({ ...round }),
      saveRound: async (r) => {
        round = { ...r };
        return round;
      },
      getQuestions: async () => [{ id: 'q1', position: 1, text: 'Timeout?' }],
      listExamples: async () => [{ id: 'r1:q1:1', roundId: 'r1', questionId: 'q1', position: 1, given: 'g', when: 'w', then: 't' }],
    };
    const writer = {
      readAgreedExamples: jest.fn(async () => null),
      writeAgreedExamples: jest.fn(async () => ({ ok: true, created: true })),
    };
    const resSvc = createResolutionService({
      repo,
      audit: async (e) => audits.push(e),
      now: () => '2026-11-24T12:00:00.000Z',
      enqueue: async () => {},
      writer,
      onExamplesApproved: async () => {},
      getStory: async () => storyRef.current,
    });

    storyRef.current = { ...storyRef.current, text: 'Changed body' };
    await expect(resSvc.approveExamples({ roundId: 'r1', accountId: 'pm-1' })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(writer.writeAgreedExamples).not.toHaveBeenCalled();
    expect(round.stale.state).toBe('STALE');

    // Simulate PM confirming Continue anyway
    round = {
      ...round,
      stale: { ...round.stale, state: 'CONFIRMED', confirmedHash: computeStoryHash(storyRef.current) },
    };
    const approved = await resSvc.approveExamples({ roundId: 'r1', accountId: 'pm-1' });
    expect(approved).toMatchObject({ status: 'DONE', version: 1 });
    expect(writer.writeAgreedExamples).toHaveBeenCalledTimes(1);
    expect(hasStoryChanged(null, storyRef.current)).toBe(false);
  });
});

describe('Task 3.4 — Answer comparison impact & evidence-backed downgrade rule', () => {
  const ctx = {
    story: { source_ref: 'PAY-318', summary: 'Pay by card' },
    pastBugs: [{ key: 'BUG-512', summary: 'Double charge' }],
    pages: [{ id: '9911', title: 'Checkout retry spec' }],
  };

  test('schema accepts impact, impactReason and impactCitations', () => {
    const sample = {
      verdict: 'DIFFERENT',
      groups: [
        { outcome: 'Keep pending', labels: ['A'] },
        { outcome: 'Retry immediately', labels: ['B'] },
      ],
      reason: 'Timeout retry handling differs.',
      impact: 'HIGH',
      impactReason: 'Duplicate payment occurred in BUG-512.',
      impactCitations: ['BUG-512'],
    };
    expect(validateAgainstSchema(COMPARISON_SCHEMA, sample).valid).toBe(true);
    expect(validateComparison(sample, ['A', 'B']).valid).toBe(true);
  });

  test('HIGH/CRITICAL backed by context source keeps level; unbacked gets downgraded to NEEDS_REVIEW', () => {
    const backed = enforceImpactEvidence(
      {
        verdict: 'DIFFERENT',
        impact: 'HIGH',
        impactReason: 'Matches past double-charge incident',
        impactCitations: ['bug-512'],
      },
      ctx,
    );
    expect(backed).toEqual({
      impact: 'HIGH',
      impactReason: 'Matches past double-charge incident',
      impactCitations: ['BUG-512'],
      downgradedFrom: null,
    });

    const unbacked = enforceImpactEvidence(
      {
        verdict: 'DIFFERENT',
        impact: 'CRITICAL',
        impactReason: 'Might be bad',
        impactCitations: ['INVENTED-999'],
      },
      ctx,
    );
    expect(unbacked.impact).toBe('NEEDS_REVIEW');
    expect(unbacked.impactCitations).toEqual([]);
    expect(unbacked.downgradedFrom).toBe('CRITICAL');
  });

  test('buildRevealView and revealHelpers format "High impact · backed by BUG-512"', () => {
    const reveal = buildRevealView({
      revealed: true,
      questions: [{ id: 'q1', position: 1, text: 'Timeout?' }],
      comparisons: [
        {
          questionId: 'q1',
          verdict: 'DIFFERENT',
          aiVerdict: 'DIFFERENT',
          reason: 'Split on timeout',
          impact: 'HIGH',
          impactReason: 'Seen in BUG-512',
          impactCitations: ['BUG-512'],
          groups: [{ outcome: 'Wait', labels: ['A'] }],
          labelMap: { A: 'p1' },
        },
      ],
      answers: [{ questionId: 'q1', playerId: 'p1', text: 'Pending' }],
      players: [{ id: 'p1', accountId: 'u1', role: 'DEV' }],
      viewerAccountId: 'u1',
    });
    const q = reveal.questions[0];
    expect(impactAppearance(q.impact)).toBe('removed');
    expect(impactLabel(q)).toBe('High impact · backed by BUG-512');
    expect(impactLabel({ impact: 'NEEDS_REVIEW' })).toBe('Needs review');
  });
});

describe('Tasks 4.1 & 4.2 — Versioned agreed examples & report_tests stale check', () => {
  test('first approval writes version 1; re-approval increments to version 2 with history', async () => {
    let round = { id: 'r1', issueKey: 'PAY-318', mode: 'LIVE', status: 'RESOLVING', pmAccountId: 'pm-1' };
    let storedProperty = null;
    const repo = {
      getRound: async () => ({ ...round }),
      saveRound: async (r) => {
        round = { ...r };
        return r;
      },
      getQuestions: async () => [{ id: 'q1', position: 1, text: 'Card timeout?' }],
      listExamples: async () => [{ id: 'ex1', roundId: 'r1', questionId: 'q1', position: 1, given: 'g', when: 'w', then: 't' }],
    };
    const writer = {
      readAgreedExamples: async () => storedProperty,
      writeAgreedExamples: async ({ property }) => {
        storedProperty = property;
        return { ok: true, created: property.version === 1 };
      },
    };
    const svc = createResolutionService({
      repo,
      audit: async () => {},
      now: () => '2026-11-24T12:00:00.000Z',
      enqueue: async () => {},
      writer,
      onExamplesApproved: async () => {},
    });

    const first = await svc.approveExamples({ roundId: 'r1', accountId: 'pm-1' });
    expect(first.version).toBe(1);
    expect(storedProperty.version).toBe(1);
    expect(storedProperty.history).toBeUndefined();
    expect(toClientShape(storedProperty).version).toBe(1);
    expect(buildViewModel({ agreed: toClientShape(storedProperty) }).version).toBe(1);

    // Second round supersedes r1 -> version 2 + history preserves r1
    round = { id: 'r2', issueKey: 'PAY-318', mode: 'LIVE', status: 'RESOLVING', pmAccountId: 'pm-1' };
    const second = await svc.approveExamples({ roundId: 'r2', accountId: 'pm-1' });
    expect(second.version).toBe(2);
    expect(second.supersedes).toBe('r1');
    expect(storedProperty.version).toBe(2);
    expect(storedProperty.history).toHaveLength(1);
    expect(storedProperty.history[0]).toMatchObject({ version: 1, roundId: 'r1', exampleCount: 1 });

    // get_agreed_examples returns current version number and only current examples
    const mcpTool = createGetAgreedExamplesTool({
      getRepo: () => ({ getActiveRoundId: async () => 'r2', getRound: async () => round }),
      readExamples: async () => toClientShape(storedProperty),
    });
    const mcpResult = await mcpTool({ accountId: 'agent-1', input: { issueKey: 'PAY-318' }, auditInfo: {} });
    expect(mcpResult.version).toBe(2);
    expect(mcpResult.history).toBeUndefined();
  });

  test('report_tests stores STALE_REPORT and warns when example_version < current version', async () => {
    const store = { checks: {}, tests: {}, latest: {}, history: [], audits: [] };
    const repo = {
      getRound: async () => ({ id: 'r2', mode: 'LIVE' }),
      saveTestCheck: async (c) => {
        store.checks[c.id] = { ...c };
      },
      saveReportedTests: async (id, ts) => {
        store.tests[id] = ts;
      },
      setLatestTestCheckId: async (k, id) => {
        store.latest[k] = id;
      },
      addTestCheckHistory: async (k, e) => store.history.push(e),
      getTestCheck: async (id) => store.checks[id] || null,
      getLatestTestCheckId: async (k) => store.latest[k] || null,
      getReportedTests: async (id) => store.tests[id] || [],
    };
    const enq = jest.fn(async () => {});
    const svc = createTestCheckService({
      repo,
      readExamples: async () => ({
        found: true,
        roundId: 'r2',
        version: 2,
        examples: [{ id: 'e1', given: 'g', when: 'w', then: 't' }],
      }),
      enqueue: enq,
      audit: async (entry) => store.audits.push(entry),
      now: () => '2026-11-24T12:00:00.000Z',
      newId: () => 'tc-stale-1',
    });

    const guarded = withToolGuard('report_tests', reportTestsSchema, createReportTestsTool({ service: svc }), {
      jiraClient: { getIssue: async () => ({ ok: true, status: 200 }) },
      writeAudit: async () => {},
    });

    const staleRes = await guarded(
      {
        issueKey: 'PAY-318',
        tests: JSON.stringify([{ name: 'Timeout test', description: 'Checks v1 rules' }]),
        example_version: 1,
      },
      { accountId: 'agent-1' },
    );
    expect(staleRes.status).toBe('STALE_REPORT');
    expect(staleRes.exampleVersion).toBe(2);
    expect(staleRes.reportedExampleVersion).toBe(1);
    expect(staleRes.warning).toMatch(/get_agreed_examples/);
    expect(enq).not.toHaveBeenCalled();
    expect(store.audits.some((a) => a.action === 'TEST_CHECK_STALE_REPORTED')).toBe(true);

    const loaded = await svc.getResult({ issueKey: 'PAY-318' });
    expect(loaded.status).toBe('STALE_REPORT');
    expect(loaded.exampleVersion).toBe(2);

    // Non-integer example_version is rejected by schema
    const badInput = await guarded(
      {
        issueKey: 'PAY-318',
        tests: JSON.stringify([{ name: 't', description: 'd' }]),
        example_version: 'v1',
      },
      { accountId: 'agent-1' },
    );
    expect(badInput.error.code).toBe('INVALID_INPUT');

    // Matching example_version == 2 proceeds to PENDING & enqueues
    const okRes = await guarded(
      {
        issueKey: 'PAY-318',
        tests: JSON.stringify([{ name: 'Timeout v2', description: 'Checks v2 rules' }]),
        example_version: 2,
      },
      { accountId: 'agent-1' },
    );
    expect(okRes.status).toBe('PENDING');
    expect(enq).toHaveBeenCalledWith(TEST_MATCH_QUEUE, { testCheckId: 'tc-stale-1' });
  });
});

describe('Task 4.4 — Three-part Test Check status bar (never all-green on contradiction)', () => {
  test('renders Agreement, Reported tests, Code: Not inspected across states', () => {
    const empty = buildTestCheckStatusSummary({ agreed: { found: false }, check: null });
    expect(empty.agreement.label).toBe('Open');
    expect(empty.reportedTests.label).toBe('Not reported');
    expect(empty.code.label).toBe('Not inspected');
    expect(empty.allGreenVerified).toBe(false);

    const consistent = buildTestCheckStatusSummary({
      agreed: { found: true, version: 2 },
      check: {
        status: 'COMPLETE',
        exampleVersion: 2,
        examples: [{ exampleId: 'e1', label: 'COVERED' }],
        unmatched: [],
      },
    });
    expect(consistent.agreement.label).toBe('Approved');
    expect(consistent.agreement.version).toBe(2);
    expect(consistent.reportedTests.label).toBe('Consistent');
    expect(consistent.code.label).toBe('Not inspected');
    expect(consistent.allGreenVerified).toBe(true);

    // Contradiction on example NEVER reports allGreenVerified
    const contradictionExample = buildTestCheckStatusSummary({
      agreed: { found: true, version: 2 },
      check: {
        status: 'COMPLETE',
        examples: [
          { exampleId: 'e1', label: 'COVERED' },
          { exampleId: 'e2', label: 'CONTRADICTS' },
        ],
        unmatched: [],
      },
    });
    expect(contradictionExample.reportedTests.label).toBe('Contradictions');
    expect(contradictionExample.hasContradictions).toBe(true);
    expect(contradictionExample.allGreenVerified).toBe(false);

    // Contradiction on unmatched test ALSO blocks allGreenVerified
    const contradictionUnmatched = buildTestCheckStatusSummary({
      agreed: { found: true, version: 1 },
      check: {
        status: 'COMPLETE',
        examples: [{ exampleId: 'e1', label: 'COVERED' }],
        unmatched: [{ testId: 't2', label: 'CONTRADICTS' }],
      },
    });
    expect(contradictionUnmatched.reportedTests.label).toBe('Contradictions');
    expect(contradictionUnmatched.allGreenVerified).toBe(false);

    // Stale report & Stale agreement
    const staleReport = buildTestCheckStatusSummary({
      agreed: { found: true, version: 2 },
      check: { status: 'STALE_REPORT', exampleVersion: 2 },
    });
    expect(staleReport.reportedTests.label).toBe('Stale report');
    expect(staleReport.allGreenVerified).toBe(false);

    const staleAgreement = buildTestCheckStatusSummary({
      agreed: { found: true, version: 1 },
      round: { stale: true },
      check: { status: 'COMPLETE', examples: [{ exampleId: 'e1', label: 'COVERED' }], unmatched: [] },
    });
    expect(staleAgreement.agreement.label).toBe('Stale');
    expect(staleAgreement.allGreenVerified).toBe(false);
  });
});
