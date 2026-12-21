import { useCallback, useEffect, useRef, useState } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import Field from '../components/Field';
import PageHead from '../components/PageHead';
import Spinner from '../components/Spinner';
import { getAgreedExamples, getTestCheck, listRiskyStories, listTestChecks, overrideTestLabel, reportTests } from '../api/resolvers';
import { buildTestCheckStatusSummary, buildViewModel } from '../shared/helpers';
import {
  CHECK_POLL_MS,
  MAX_TEST_ROWS,
  groupTestResult,
  nextCheckPollDelayMs,
  overrideOptions,
  validateTestRows,
} from '../lib/testCheckModel';
import '../styles/TestCheckView.css';

// Test Check page (Requirements 1.1 to 1.10, 12.1, 12.3 to 12.6).
// It only talks to the backend through the wrappers in api/resolvers.js. The
// global page has no issue context, so every wrapper sends the story key.

const LABEL_TONE = {
  COVERED: 'success',
  MISSING: 'warning',
  CONTRADICTS: 'danger',
  UNMATCHED: 'neutral',
};

const emptyRow = () => ({ name: '', description: '', steps: '', expected: '' });

/** One chip for a label, plus the "Overridden" marker when a human changed it. */
function LabelChip({ label, overridden }) {
  return (
    <span className="sy-tc__labels">
      <Chip tone={LABEL_TONE[label] || 'neutral'}>{label}</Chip>
      {overridden ? <Chip tone="info">Overridden</Chip> : null}
    </span>
  );
}

/** Select that lets a person pick a different label for one row. */
function OverrideSelect({ targetType, value, busy, onChange }) {
  return (
    <select
      className="sy-tc__select"
      aria-label="Change label"
      value={value}
      disabled={busy}
      onChange={(event) => onChange(event.target.value)}
    >
      {overrideOptions(targetType).map((label) => (
        <option key={label} value={label}>
          {label}
        </option>
      ))}
    </select>
  );
}

/** Test Check route. Props: navigate(name, params), initialKey (from ?issue=). */
export default function TestCheckView({ navigate, initialKey = '' }) {
  const [issueKey, setIssueKey] = useState(typeof initialKey === 'string' ? initialKey.trim().toUpperCase() : '');
  const [load, setLoad] = useState({ status: 'idle', error: null }); // idle | loading | ready | error
  const [check, setCheck] = useState(null); // latest getTestCheck result, or null
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(false);
  const [rows, setRows] = useState([emptyRow()]);
  const [formErrors, setFormErrors] = useState([]);
  const [submit, setSubmit] = useState({ status: 'idle', error: null });
  const [override, setOverride] = useState({ busyId: '', error: null });
  const [pollStopped, setPollStopped] = useState(false);
  const [noExamples, setNoExamples] = useState(false); // story has no saved agreed examples
  const [agreed, setAgreed] = useState(null);
  const [completedRounds, setCompletedRounds] = useState([]);
  const [roundsStatus, setRoundsStatus] = useState('loading'); // loading | ready | error
  const [roundsError, setRoundsError] = useState(null);

  // Only the newest load may write state, and nothing writes after unmount.
  const loadCall = useRef(0);
  const mounted = useRef(true);
  const pollStart = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadCompletedRounds = useCallback(async () => {
    setRoundsStatus('loading');
    setRoundsError(null);
    const res = await listRiskyStories();
    if (!mounted.current) return;
    if (!res.ok) {
      setRoundsStatus('error');
      setRoundsError(res.error);
      return;
    }
    const stories = Array.isArray(res.result && res.result.stories) ? res.result.stories : [];
    const done = stories.filter((s) => {
      if (!s || !s.key) return false;
      const readinessStatus = s.readiness && s.readiness.status;
      return s.roundStatus === 'DONE' || readinessStatus === 'AGREED' || readinessStatus === 'STALE';
    });
    setCompletedRounds(done);
    setRoundsStatus('ready');
  }, []);

  useEffect(() => {
    loadCompletedRounds();
  }, [loadCompletedRounds]);

  /** Loads the latest check and the history. `quiet` skips the loading spinner (used by polling). */
  const loadAll = useCallback(async (key, { quiet = false } = {}) => {
    if (!key) return;
    const callId = loadCall.current + 1;
    loadCall.current = callId;
    if (!quiet) setLoad({ status: 'loading', error: null });

    // The agreed examples read only decides whether to show the "round must
    // reach DONE first" message (Requirement 1.7). Its failure is not fatal.
    const [checkRes, historyRes, examplesRes] = await Promise.all([
      getTestCheck(key),
      listTestChecks(key),
      getAgreedExamples(key),
    ]);
    if (!mounted.current || loadCall.current !== callId) return;
    setAgreed(examplesRes.ok ? examplesRes.result || null : null);
    setNoExamples(examplesRes.ok ? buildViewModel({ agreed: examplesRes.result }).kind === 'EMPTY' : false);

    if (!checkRes.ok) {
      setLoad({ status: 'error', error: checkRes.error });
      return;
    }
    setCheck(checkRes.result || null);
    setLoad({ status: 'ready', error: null });
    const list =
      historyRes.ok && historyRes.result && Array.isArray(historyRes.result.checks) ? historyRes.result.checks : [];
    setHistory(list);
    setHistoryError(!historyRes.ok);
  }, []);

  // Load when a story is selected (Requirement 1.2).
  useEffect(() => {
    setCheck(null);
    setHistory([]);
    setHistoryError(false);
    setOverride({ busyId: '', error: null });
    setSubmit({ status: 'idle', error: null });
    setPollStopped(false);
    setNoExamples(false);
    setAgreed(null);
    pollStart.current = Date.now();
    if (issueKey) loadAll(issueKey);
    else setLoad({ status: 'idle', error: null });
  }, [issueKey, loadAll]);

  // Poll while the check is pending: every 5 s for up to 3 minutes (Requirement 1.4).
  const status = check ? check.status : '';
  useEffect(() => {
    if (!issueKey || load.status !== 'ready') return undefined;
    const delay = nextCheckPollDelayMs({ status, elapsedMs: Date.now() - pollStart.current });
    if (delay === null) {
      // Window over while still pending: stop and offer the Refresh button.
      if (status === 'PENDING') setPollStopped(true);
      return undefined;
    }
    const timer = setTimeout(() => loadAll(issueKey, { quiet: true }), delay);
    return () => clearTimeout(timer);
  }, [issueKey, status, load.status, check, loadAll]);

  function handleRefresh() {
    pollStart.current = Date.now();
    setPollStopped(false);
    loadAll(issueKey);
  }

  function updateRow(index, field, value) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  async function handleSubmit(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (!issueKey || submit.status === 'sending') return;
    const checked = validateTestRows(rows);
    setFormErrors(checked.errors);
    if (!checked.ok) return;

    setSubmit({ status: 'sending', error: null });
    const res = await reportTests(issueKey, checked.tests);
    if (!mounted.current) return;
    if (!res.ok) {
      // Keep the typed tests so the user can retry (Requirement 1.8).
      setSubmit({ status: 'error', error: res.error });
      return;
    }
    setSubmit({ status: 'idle', error: null });
    setRows([emptyRow()]);
    pollStart.current = Date.now();
    setPollStopped(false);
    // The new check is PENDING, so the poll effect takes over after this load.
    loadAll(issueKey);
  }

  async function handleOverride(targetType, targetId, label) {
    if (!check) return;
    setOverride({ busyId: targetId, error: null });
    const res = await overrideTestLabel(issueKey, {
      testCheckId: check.testCheckId,
      targetType,
      targetId,
      label,
    });
    if (!mounted.current) return;
    if (!res.ok) {
      setOverride({ busyId: '', error: res.error });
      return;
    }
    setOverride({ busyId: '', error: null });
    loadAll(issueKey, { quiet: true });
  }

  const grouped = check && check.status === 'COMPLETE' ? groupTestResult(check) : null;
  const testNames = new Map(((check && check.tests) || []).map((t) => [t.testId, t.name]));
  const nameOf = (id) => testNames.get(id) || 'Reported test';
  const sending = submit.status === 'sending';
  const isPending = status === 'PENDING';

  return (
    <section className="sy-tc">
      <PageHead
        eyebrow="Verify · after coding · the right way"
        title="Test Check"
        subtitle={
          agreed && Number.isInteger(agreed.version)
            ? `Checks the AI agent’s reported tests against agreement v${agreed.version}.`
            : 'Match reported tests against the agreed examples of a story.'
        }
      />

      <Card className="sy-tc__card" as="section" aria-labelledby="sy-tc-pick">
        <h2 id="sy-tc-pick" className="sy-tc__h2">
          Pick a completed alignment
        </h2>
        {roundsStatus === 'loading' ? <Spinner label="Loading completed alignments" /> : null}
        {roundsStatus === 'error' ? <ErrorPanel error={roundsError} onRetry={loadCompletedRounds} /> : null}
        {roundsStatus === 'ready' && completedRounds.length === 0 && !issueKey ? (
          <p className="sy-tc__muted">No completed alignments yet. Finish an intent alignment first to run Test Check.</p>
        ) : null}
        {roundsStatus === 'ready' && (completedRounds.length > 0 || issueKey) ? (
          <Field label="Completed alignment">
            <select value={issueKey} onChange={(e) => setIssueKey(e.target.value)}>
              <option value="">Select a completed alignment…</option>
              {issueKey && !completedRounds.some((s) => s.key === issueKey) ? (
                <option value={issueKey}>{issueKey}</option>
              ) : null}
              {completedRounds.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title ? `${s.key} — ${s.title}` : s.key}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </Card>

      {load.status === 'loading' ? <Spinner label={`Loading the test check for ${issueKey}`} /> : null}

      {load.status === 'error' ? <ErrorPanel error={load.error} onRetry={() => loadAll(issueKey)} /> : null}

      {issueKey && load.status !== 'idle' ? (
        <>
          <Card className="sy-tc__card" as="section" aria-labelledby="sy-tc-result">
            <h2 id="sy-tc-result" className="sy-tc__h2">
              Latest result for {issueKey}
              {check && Number.isInteger(check.exampleVersion) ? ` · Examples v${check.exampleVersion}` : ''}
            </h2>

            {(() => {
              const summary = buildTestCheckStatusSummary({ agreed, check });
              return (
                <div className="sy-tc__status-strip" aria-label="Verification status">
                  <Chip tone={summary.agreement.tone}>
                    {`Agreement: ${summary.agreement.label}${summary.agreement.version ? ` v${summary.agreement.version}` : ''}`}
                  </Chip>
                  <Chip tone={summary.reportedTests.tone}>{`Reported tests: ${summary.reportedTests.label}`}</Chip>
                  <Chip tone={summary.code.tone}>{`Code: ${summary.code.label}`}</Chip>
                </div>
              );
            })()}

            {load.status === 'ready' && !check ? (
              <p className="sy-tc__muted">No test check has been run for this story yet. Report tests below.</p>
            ) : null}

            {isPending ? (
              <div className="sy-tc__pending">
                <Spinner label="Matching your tests with the agreed examples" />
                {pollStopped ? (
                  <Button variant="secondary" onClick={handleRefresh}>
                    Refresh
                  </Button>
                ) : (
                  <span className="sy-tc__muted">Checking again every {CHECK_POLL_MS / 1000} seconds.</span>
                )}
              </div>
            ) : null}

            {status === 'WAITING_FOR_EXAMPLES' || (noExamples && status !== 'COMPLETE') ? (
              <Banner
                tone="info"
                title="No agreed examples yet"
                action={
                  navigate ? (
                    <Button size="sm" onClick={() => navigate('round', { issueKey })}>
                      Open the alignment
                    </Button>
                  ) : null
                }
              >
                The alignment of this story must reach DONE first. Your tests are saved and will be checked when the
                examples are approved.
              </Banner>
            ) : null}

            {status === 'STALE_REPORT' ? (
              <Banner tone="error" title="Stale report">
                {(check && check.warning) ||
                  `The agent tested against v${(check && check.reportedExampleVersion) || '?'}, but the current version is v${(agreed && agreed.version) || (check && check.exampleVersion) || '?'}. It must re-read the examples through MCP and report again.`}
              </Banner>
            ) : null}

            {status === 'FAILED' ? (
              <Banner tone="error" title="The check could not finish">
                Report your tests again to retry.
              </Banner>
            ) : null}

            {override.error ? <ErrorPanel error={override.error} /> : null}

            {grouped ? (
              <>
                <p className="sy-tc__counts">
                  {grouped.counts.COVERED} reported match, {grouped.counts.MISSING} missing, {grouped.counts.CONTRADICTS}{' '}
                  contradict, {grouped.counts.unmatched} unmatched. MindMerge checks what each test expects, not the code itself.
                </p>
                <ul className="sy-tc__list">
                  {grouped.examples.map((ex) => (
                    <li key={ex.exampleId} className="sy-tc__item">
                      <div className="sy-tc__item-head">
                        <LabelChip label={ex.label} overridden={ex.overridden} />
                        <OverrideSelect
                          targetType="EXAMPLE"
                          value={ex.label}
                          busy={override.busyId === ex.exampleId}
                          onChange={(label) => handleOverride('EXAMPLE', ex.exampleId, label)}
                        />
                      </div>
                      <p className="sy-tc__gwt">
                        Given {ex.given}, when {ex.when}, then {ex.then}
                      </p>
                      <p className="sy-tc__tests">
                        Tests: {ex.testIds.length > 0 ? ex.testIds.map(nameOf).join(', ') : 'none'}
                      </p>
                      {ex.reason ? <p className="sy-tc__evidence">Evidence: {ex.reason}</p> : null}
                    </li>
                  ))}
                  {grouped.unmatched.map((u) => (
                    <li key={u.testId} className="sy-tc__item">
                      <div className="sy-tc__item-head">
                        <LabelChip label={u.label || 'UNMATCHED'} overridden={u.overridden} />
                        <OverrideSelect
                          targetType="TEST"
                          value={u.label || 'UNMATCHED'}
                          busy={override.busyId === u.testId}
                          onChange={(label) => handleOverride('TEST', u.testId, label)}
                        />
                      </div>
                      <p className="sy-tc__gwt">{nameOf(u.testId)}</p>
                      <p className="sy-tc__evidence">Evidence: no agreed example matches this test.</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>

          <Card className="sy-tc__card" as="section" aria-labelledby="sy-tc-report">
            <h2 id="sy-tc-report" className="sy-tc__h2">
              Report tests
            </h2>
            <form onSubmit={handleSubmit} noValidate>
              {rows.map((row, index) => (
                <fieldset key={index} className="sy-tc__row">
                  <legend className="sy-tc__legend">Test {index + 1}</legend>
                  <Field label="Name" required>
                    <input type="text" value={row.name} onChange={(e) => updateRow(index, 'name', e.target.value)} />
                  </Field>
                  <Field label="Description" required>
                    <textarea
                      rows={2}
                      value={row.description}
                      onChange={(e) => updateRow(index, 'description', e.target.value)}
                    />
                  </Field>
                  <Field label="Steps">
                    <textarea rows={2} value={row.steps} onChange={(e) => updateRow(index, 'steps', e.target.value)} />
                  </Field>
                  <Field label="Expected result">
                    <textarea
                      rows={2}
                      value={row.expected}
                      onChange={(e) => updateRow(index, 'expected', e.target.value)}
                    />
                  </Field>
                  {rows.length > 1 ? (
                    <Button variant="subtle" size="sm" onClick={() => setRows((c) => c.filter((_, i) => i !== index))}>
                      Remove test {index + 1}
                    </Button>
                  ) : null}
                </fieldset>
              ))}

              {formErrors.length > 0 ? (
                <ul className="sy-tc__errors" role="alert">
                  {formErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              ) : null}

              {submit.status === 'error' ? <ErrorPanel error={submit.error} onRetry={handleSubmit} /> : null}

              <div className="sy-tc__actions">
                <Button
                  variant="secondary"
                  disabled={rows.length >= MAX_TEST_ROWS || sending}
                  onClick={() => setRows((c) => [...c, emptyRow()])}
                >
                  Add another test
                </Button>
                <Button type="submit" variant="primary" loading={sending}>
                  Run Test Check
                </Button>
              </div>
            </form>
          </Card>

          <Card className="sy-tc__card" as="section" aria-labelledby="sy-tc-history">
            <h2 id="sy-tc-history" className="sy-tc__h2">
              Earlier checks
            </h2>
            {historyError ? <p className="sy-tc__muted">The history could not be loaded.</p> : null}
            {!historyError && history.length === 0 ? <p className="sy-tc__muted">No earlier checks.</p> : null}
            {history.length > 0 ? (
              <ul className="sy-tc__history">
                {history.map((h) => (
                  <li key={h.testCheckId}>
                    <span>{h.createdAt ? new Date(h.createdAt).toLocaleString() : 'Unknown time'}</span>{' '}
                    <Chip tone={h.status === 'COMPLETE' ? 'success' : h.status === 'FAILED' ? 'danger' : 'neutral'}>
                      {h.status}
                    </Chip>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </>
      ) : null}
    </section>
  );
}
