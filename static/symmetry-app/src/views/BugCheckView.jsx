import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import Field from '../components/Field';
import PageHead from '../components/PageHead';
import Spinner from '../components/Spinner';
import StoryCombobox from '../components/StoryCombobox';
import {
  getBugCheck,
  linkStory,
  overrideBugVerdict,
  startBugCheck,
  submitReading,
  suggestStories,
} from '../api/resolvers';
import { BUG_STEPS, bugCheckStep } from '../lib/bugCheckModel';
import { CHECK_POLL_MS, nextCheckPollDelayMs } from '../lib/testCheckModel';
import '../styles/TestCheckView.css';

// Bug Check page (Requirements 2.1 to 2.9, 12.2 to 12.6).
// It only talks to the backend through the wrappers in api/resolvers.js, and
// it shows only what getBugCheck returns. The page step comes from
// bugCheckStep(view, error), so the server decides what the person sees next.
// The server hides the reading of other people until the check is complete.

const VERDICTS = ['SAME', 'DIFFERENT', 'UNCLEAR'];
const VERDICT_TONE = { SAME: 'success', DIFFERENT: 'danger', UNCLEAR: 'warning' };
const MAX_READING_LENGTH = 4000; // mirrors the server limit; the server stays the gatekeeper

/** Bug Check route. Props: initialKey (from ?issue=). */
export default function BugCheckView({ initialKey = '' }) {
  const [issueKey, setIssueKey] = useState(typeof initialKey === 'string' ? initialKey.trim().toUpperCase() : '');
  const [view, setView] = useState(null); // latest getBugCheck result
  const [readError, setReadError] = useState(null); // error of the last getBugCheck call
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState({ busy: false, error: null, retry: null }); // start, link, submit, override
  const [suggest, setSuggest] = useState({ status: 'idle', items: [], error: null });
  const [reading, setReading] = useState('');
  const [readingError, setReadingError] = useState('');
  const [overridden, setOverridden] = useState(false); // set when a person changed the verdict here
  const [pollStopped, setPollStopped] = useState(false);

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

  /** Loads the bug check. `quiet` skips the spinner (used by polling and after actions). */
  const load = useCallback(async (key, { quiet = false } = {}) => {
    if (!key) return;
    const callId = loadCall.current + 1;
    loadCall.current = callId;
    if (!quiet) setLoading(true);
    const res = await getBugCheck(key);
    if (!mounted.current || loadCall.current !== callId) return;
    setLoading(false);
    if (res.ok) {
      setView(res.result || null);
      setReadError(null);
    } else {
      // The step comes from the error: NOT_FOUND means "not started", the rest shows Retry.
      setView(null);
      setReadError(res.error || { code: 'UNKNOWN' });
    }
  }, []);

  // Load when a bug is selected (Requirement 2.2).
  useEffect(() => {
    setView(null);
    setReadError(null);
    setAction({ busy: false, error: null, retry: null });
    setSuggest({ status: 'idle', items: [], error: null });
    setReading('');
    setReadingError('');
    setOverridden(false);
    setPollStopped(false);
    pollStart.current = Date.now();
    if (issueKey) load(issueKey);
    else setLoading(false);
  }, [issueKey, load]);

  const step = !issueKey ? null : loading && !view && !readError ? BUG_STEPS.LOADING : bugCheckStep(view, readError);
  const status = view ? view.status : '';

  // Poll while the comparison runs: every 5 s for up to 3 minutes (Requirement 2.6).
  useEffect(() => {
    if (!issueKey || step !== BUG_STEPS.PENDING) return undefined;
    const delay = nextCheckPollDelayMs({ status, elapsedMs: Date.now() - pollStart.current });
    if (delay === null) {
      setPollStopped(true);
      return undefined;
    }
    const timer = setTimeout(() => load(issueKey, { quiet: true }), delay);
    return () => clearTimeout(timer);
  }, [issueKey, step, status, view, load]);

  // Ask for story suggestions once, when the LINK step opens.
  useEffect(() => {
    if (step !== BUG_STEPS.LINK || suggest.status !== 'idle') return;
    setSuggest({ status: 'loading', items: [], error: null });
    suggestStories(issueKey).then((res) => {
      if (!mounted.current) return;
      if (res.ok) {
        const items = res.result && Array.isArray(res.result.suggestions) ? res.result.suggestions : [];
        setSuggest({ status: 'ready', items, error: null });
      } else {
        setSuggest({ status: 'error', items: [], error: res.error });
      }
    });
  }, [step, suggest.status, issueKey]);

  /** Runs one write call, then reloads. On failure the error and a retry are kept. Returns true on success. */
  async function run(call) {
    setAction({ busy: true, error: null, retry: null });
    const res = await call();
    if (!mounted.current) return false;
    if (!res.ok) {
      setAction({ busy: false, error: res.error, retry: () => run(call) });
      return false;
    }
    setAction({ busy: false, error: null, retry: null });
    await load(issueKey, { quiet: true });
    return true;
  }

  const handleStart = () => run(() => startBugCheck(issueKey));
  const handleLink = (storyKey) => run(() => linkStory(issueKey, storyKey));

  async function handleSubmitReading(event) {
    if (event && event.preventDefault) event.preventDefault();
    if (action.busy) return;
    const text = reading.trim();
    if (text === '') {
      setReadingError('Write what you think is broken before you submit.');
      return;
    }
    if (text.length > MAX_READING_LENGTH) {
      setReadingError(`Your reading can have at most ${MAX_READING_LENGTH} characters.`);
      return;
    }
    setReadingError('');
    pollStart.current = Date.now();
    setPollStopped(false);
    // On error the typed reading stays in the box (Requirement 2.8).
    const ok = await run(() => submitReading(issueKey, text));
    if (ok && mounted.current) setReading('');
  }

  async function handleOverride(verdict) {
    if (action.busy) return;
    const ok = await run(() => overrideBugVerdict(issueKey, verdict));
    if (ok && mounted.current) setOverridden(true);
  }

  function handleRefresh() {
    pollStart.current = Date.now();
    setPollStopped(false);
    load(issueKey);
  }

  const usedExamples =
    view && step === BUG_STEPS.RESULT
      ? (view.examples || []).filter((e) => (view.exampleIds || []).includes(e.id))
      : [];
  const sending = action.busy;

  return (
    <section className="sy-tc">
      <PageHead
        eyebrow="Right way"
        title="Bug Check"
        subtitle="Compare the developer's reading of a bug with the QA report and the agreed examples."
      />

      <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-pick">
        <h2 id="sy-bc-pick" className="sy-tc__h2">
          Pick a bug
        </h2>
        <StoryCombobox label="Bug" issueType="BUG" selectedKey={issueKey} onSelect={(key) => setIssueKey(key)} />
        {issueKey ? (
          <div className="sy-tc__actions">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                try {
                  Promise.resolve(router.open({ target: 'issue', issueKey })).catch(() => {});
                } catch (_err) {
                  // Ignore navigation errors outside Jira.
                }
              }}
            >
              Open in Jira
            </Button>
          </div>
        ) : null}
      </Card>

      {step === BUG_STEPS.LOADING ? <Spinner label={`Loading the bug check for ${issueKey}`} /> : null}

      {step === BUG_STEPS.ERROR ? (
        <ErrorPanel error={readError || { code: 'UNKNOWN' }} onRetry={() => load(issueKey)} />
      ) : null}

      {action.error ? <ErrorPanel error={action.error} onRetry={action.retry} /> : null}

      {step === BUG_STEPS.START ? (
        <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-start">
          <h2 id="sy-bc-start" className="sy-tc__h2">
            Start the bug check for {issueKey}
          </h2>
          <p className="sy-tc__muted">No bug check exists for this bug yet.</p>
          <div className="sy-tc__actions">
            <Button variant="primary" loading={sending} onClick={handleStart}>
              Start bug check
            </Button>
          </div>
        </Card>
      ) : null}

      {step === BUG_STEPS.LINK ? (
        <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-link">
          <h2 id="sy-bc-link" className="sy-tc__h2">
            Link a story to {issueKey}
          </h2>
          <p className="sy-tc__muted">The bug is compared with the agreed examples of the story it belongs to.</p>

          {suggest.status === 'loading' ? <Spinner label="Looking for related stories" /> : null}
          {suggest.status === 'error' ? (
            <ErrorPanel error={suggest.error} onRetry={() => setSuggest({ status: 'idle', items: [], error: null })} />
          ) : null}
          {suggest.status === 'ready' && suggest.items.length === 0 ? (
            <p className="sy-tc__muted">No suggestions found. Pick the story below.</p>
          ) : null}
          {suggest.items.length > 0 ? (
            <ul className="sy-tc__list">
              {suggest.items.map((s) => (
                <li key={s.key} className="sy-tc__item">
                  <div className="sy-tc__item-head">
                    <span>
                      {s.key}: {s.summary}
                    </span>
                    <Button size="sm" disabled={sending} onClick={() => handleLink(s.key)}>
                      Link {s.key}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          <StoryCombobox
            label="Or search for a story"
            issueType="STORY"
            selectedKey=""
            onSelect={(key) => handleLink(key)}
          />
        </Card>
      ) : null}

      {step === BUG_STEPS.READING && view ? (
        <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-reading">
          <h2 id="sy-bc-reading" className="sy-tc__h2">
            Your private reading of {issueKey}
          </h2>
          <p className="sy-tc__muted">Linked story: {view.storyKey}</p>
          {view.noExamples ? (
            <Banner tone="info" title="This story has no agreed examples">
              The comparison will use the QA report only.
            </Banner>
          ) : null}
          <form onSubmit={handleSubmitReading} noValidate>
            <Field label="What do you think is broken, and what should happen instead?" required error={readingError}>
              <textarea
                rows={5}
                value={reading}
                maxLength={MAX_READING_LENGTH}
                onChange={(e) => setReading(e.target.value)}
              />
            </Field>
            <div className="sy-tc__actions">
              <Button type="submit" variant="primary" loading={sending}>
                Submit reading
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {step === BUG_STEPS.PENDING ? (
        <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-pending">
          <h2 id="sy-bc-pending" className="sy-tc__h2">
            Comparing the readings
          </h2>
          <div className="sy-tc__pending">
            <Spinner label="Comparing your reading with the QA report" />
            {pollStopped ? (
              <Button variant="secondary" onClick={handleRefresh}>
                Refresh
              </Button>
            ) : (
              <span className="sy-tc__muted">Checking again every {CHECK_POLL_MS / 1000} seconds.</span>
            )}
          </div>
        </Card>
      ) : null}

      {step === BUG_STEPS.RESULT && view ? (
        <Card className="sy-tc__card" as="section" aria-labelledby="sy-bc-result">
          <h2 id="sy-bc-result" className="sy-tc__h2">
            Result for {issueKey}
          </h2>
          <div className="sy-tc__labels">
            <Chip tone={VERDICT_TONE[view.verdict] || 'neutral'}>{view.verdict || 'UNCLEAR'}</Chip>
            {overridden ? <Chip tone="info">Overridden</Chip> : null}
            <select
              className="sy-tc__select"
              aria-label="Change verdict"
              value={VERDICTS.includes(view.verdict) ? view.verdict : 'UNCLEAR'}
              disabled={sending}
              onChange={(e) => handleOverride(e.target.value)}
            >
              {VERDICTS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {view.reason ? <p className="sy-tc__evidence">Evidence: {view.reason}</p> : null}
          {view.reading ? <p className="sy-tc__gwt">Developer reading: {view.reading}</p> : null}
          {view.qaReport ? (
            <p className="sy-tc__gwt">
              QA report: {view.qaReport.summary}
              {view.qaReport.description ? `. ${view.qaReport.description}` : ''}
            </p>
          ) : null}

          <h3 className="sy-tc__h2">Examples used{view.storyKey ? ` (${view.storyKey})` : ''}</h3>
          {usedExamples.length > 0 ? (
            <ul className="sy-tc__list">
              {usedExamples.map((e) => (
                <li key={e.id} className="sy-tc__item">
                  <p className="sy-tc__gwt">
                    Given {e.given}, when {e.when}, then {e.then}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sy-tc__muted">No agreed example was used for this verdict.</p>
          )}
        </Card>
      ) : null}
    </section>
  );
}
