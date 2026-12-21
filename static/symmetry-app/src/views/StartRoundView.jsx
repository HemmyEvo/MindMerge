import { useCallback, useEffect, useRef, useState } from 'react';
import AgreedExamplesModal from '../components/AgreedExamplesModal';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import PageHead from '../components/PageHead';
import SkipReasonModal from '../components/SkipReasonModal';
import Spinner from '../components/Spinner';
import StoryCombobox from '../components/StoryCombobox';
import { dismissAiSuggestion, getAgreedExamples, getRiskPreview, getStoryRoundSummary, skipRound, startRound } from '../api/resolvers';
import { buildViewModel, isValidIssueKey, statusLabel, toDisplayError } from '../shared/helpers';
import { startControls } from '../lib/startControl';
import '../styles/StartRoundView.css';

/** How long the "a round already existed" notice stays before the round opens. */
const REUSED_DELAY_MS = 1500;

/** Summary before any story is chosen. */
const IDLE_SUMMARY = { status: 'idle' };

/** Chip tone per risk level (the same three levels as the UI Kit panel). */
const LEVEL_TONE = { LOW: 'success', MEDIUM: 'warning', HIGH: 'danger' };

/**
 * Turns one risk flag into a sentence. Unknown codes fall back to the raw
 * code so a flag added on the server never crashes the screen.
 */
function describeFlag(flag) {
  const detail = (flag && flag.detail) || {};
  switch (flag && flag.code) {
    case 'VAGUE_WORDS':
      return `Vague wording that people may read differently: ${(detail.words || []).join(', ')}`;
    case 'MISSING_ACCEPTANCE_CRITERIA':
      return 'No acceptance criteria found on this story.';
    case 'PAST_BUGS_IN_COMPONENT':
      return `Past bugs in the same area: ${(detail.bugKeys || []).join(', ')}`;
    default:
      return String((flag && flag.code) || 'Unknown risk flag');
  }
}

/** Trim and uppercase, the one normalization used for every key (R-GP-6.1). */
function normalizeKey(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

/** Story risk block. Renders nothing when there is no risk to show. */
function RiskBlock({ risk, readiness, aiSuggestions = [], canDismiss = false, onDismissAi, dismissBusyIndex = null }) {
  if (!risk || !risk.level) return null;
  const flags = Array.isArray(risk.flags) ? risk.flags : [];
  const reasons = Array.isArray(risk.reasons) ? risk.reasons : [];
  const suggestions = Array.isArray(aiSuggestions) ? aiSuggestions : [];
  const hasScore = typeof risk.score === 'number';
  const threshold = typeof risk.threshold === 'number' ? risk.threshold : 6;
  return (
    <section className="sy-start__block" aria-labelledby="sy-start-risk-title">
      <div className="sy-start__block-head">
        <h3 id="sy-start-risk-title" className="sy-start__block-title">
          Story risk
        </h3>
        <Chip tone={LEVEL_TONE[risk.level] || 'neutral'}>{risk.level}</Chip>
        {hasScore ? (
          <Chip tone={risk.score >= threshold ? 'warning' : 'neutral'} symbol="">
            {`Risk score ${risk.score} · Threshold ${threshold}`}
          </Chip>
        ) : null}
        {readiness && readiness.status === 'SKIPPED' ? (
          <Chip tone="neutral" symbol="">
            {`Alignment skipped: ${readiness.reason || 'By PM'}`}
          </Chip>
        ) : null}
      </div>
      {risk.level === 'LOW' && flags.length === 0 && reasons.length === 0 ? (
        <p className="sy-start__calm">This story looks clear. An alignment can still catch hidden assumptions.</p>
      ) : reasons.length > 0 ? (
        <ul className="sy-start__flags">
          {reasons.map((r, index) => (
            <li key={`${r.code}-${index}`}>
              <strong>{`+${r.points}`}</strong> {r.label}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="sy-start__flags">
          {flags.map((flag, index) => (
            <li key={`${flag.code}-${index}`}>{describeFlag(flag)}</li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 ? (
        <div className="sy-ai-suggestions">
          {suggestions.map((s) => (
            <div key={s.index} className="sy-ai-suggestion">
              <div className="sy-ai-suggestion__head">
                <span className="sy-ai-suggestion__badge">AI suggestion</span>
                <strong className="sy-ai-suggestion__label">{s.label}</strong>
                {canDismiss && onDismissAi ? (
                  <button
                    type="button"
                    className="sy-ai-suggestion__dismiss"
                    disabled={dismissBusyIndex === s.index}
                    onClick={() => onDismissAi(s.index)}
                  >
                    Dismiss
                  </button>
                ) : null}
              </div>
              <p className="sy-ai-suggestion__reason">{s.reason}</p>
              <p className="sy-ai-suggestion__note">Advice only · doesn&apos;t change the risk score</p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Compact list of already agreed examples (one line per example). */
function ExamplesBlock({ model }) {
  if (!model) return null;
  return (
    <section className="sy-start__block" aria-labelledby="sy-start-examples-title">
      <div className="sy-start__block-head">
        <h3 id="sy-start-examples-title" className="sy-start__block-title">
          Saved agreed examples
        </h3>
        {model.kind === 'OK' ? <Chip tone="success">{model.rows.length}</Chip> : null}
      </div>
      {model.kind === 'WARNING' ? <p className="sy-start__calm">{model.warning}</p> : null}
      {model.kind === 'EMPTY' ? <p className="sy-start__calm">No agreed examples are saved on this story yet.</p> : null}
      {model.kind === 'OK' ? (
        <ul className="sy-start__examples">
          {model.rows.map((row) => (
            <li key={row.id} className="sy-start__example">
              <span className="sy-start__example-q">{row.question}</span>
              <span className="sy-start__example-gwt">
                Given {row.given}, when {row.when}, then {row.then}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Start an intent alignment (R-GP-6.1 to 6.5, R-GP-7.3, R-GP-13.x).
 *
 * Flow: the user picks a story, we FIRST read the story's round summary
 * (`getStoryRoundSummary`), and only then decide which control to show. This
 * is what keeps a second round from being started on the same story:
 *  - no round        -> "Start round"
 *  - running round   -> "Open alignment" (or a notice if the viewer is not in it)
 *  - finished round  -> "Round done" + "View agreed examples"
 * The pure `startControls` function makes that decision, so it is tested
 * without rendering. The server still returns the existing round if
 * `startRound` is called twice, so it remains the final guard.
 *
 * All key entry goes through ONE function, `selectKey(key)`: it normalizes,
 * validates and loads the summary. The story dropdown calls it from `onSelect`.
 *
 * @param {object} props
 * @param {string} [props.initialKey] key to load on open
 * @param {(name: string, params?: object) => void} props.navigate
 * @param {boolean} [props.embedded] inside the round screen: no dropdown, h2 heading
 */
export default function StartRoundView({ initialKey, navigate, embedded = false }) {
  const [key, setKey] = useState('');
  const [draft, setDraft] = useState(normalizeKey(initialKey));
  const [keyError, setKeyError] = useState('');
  const [summary, setSummary] = useState(IDLE_SUMMARY);
  const [preview, setPreview] = useState({ status: 'idle', risk: null, examples: null, notes: [] });
  const [start, setStart] = useState({ status: 'idle', error: null, reused: false });

  // Only the newest selection may write state (a slow older one is ignored).
  const previewCall = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Normalize, validate and load a key. Returns true when the key was valid.
   * Invalid input never reaches a resolver (R-GP-6.1).
   * The round summary is read first; the risk preview and saved examples are
   * read only when the story has no round or a finished one (design D5).
   */
  const selectKey = useCallback(async (rawKey) => {
    const next = normalizeKey(rawKey);
    setDraft(next);
    setStart({ status: 'idle', error: null, reused: false });
    setPreview({ status: 'idle', risk: null, examples: null, notes: [] });
    if (!isValidIssueKey(next)) {
      previewCall.current += 1; // drop any load still in flight
      setKey('');
      setSummary(IDLE_SUMMARY);
      setKeyError('Enter an issue key such as PROJ-123.');
      return false;
    }
    setKeyError('');
    setKey(next);
    // While this is 'loading', startControls shows no Start button (13.5).
    setSummary({ status: 'loading' });

    const callId = previewCall.current + 1;
    previewCall.current = callId;

    // Step 1: the round summary. The wrapper never throws (it returns { ok }).
    const summaryRes = await getStoryRoundSummary(next);
    if (!mounted.current || previewCall.current !== callId) return true;
    const result = summaryRes.ok ? summaryRes.result : null;
    if (!result || !['NONE', 'ACTIVE', 'DONE'].includes(result.phase)) {
      // Fail closed: no summary means no Start button (13.6).
      setSummary({ status: 'error', error: summaryRes.ok ? { code: 'UNKNOWN' } : summaryRes.error });
      return true;
    }
    setSummary({ status: 'ready', phase: result.phase, roundStatus: result.status || null, isMember: result.isMember === true });

    // A running round needs no preview: the user opens it instead.
    if (result.phase === 'ACTIVE') return true;

    // Step 2: risk preview and saved examples, read at once.
    setPreview({ status: 'loading', risk: null, examples: null, notes: [] });
    const [riskRes, examplesRes] = await Promise.all([getRiskPreview(next), getAgreedExamples(next)]);
    if (!mounted.current || previewCall.current !== callId) return true;

    // A failed preview is only a note: the round can still be started (R-GP-6.2).
    const notes = [];
    if (!riskRes.ok) notes.push('The story risk check is not available right now.');
    if (!examplesRes.ok) notes.push('Saved agreed examples could not be loaded.');
    setPreview({
      status: 'ready',
      risk: riskRes.ok && riskRes.result ? riskRes.result.risk || null : null,
      aiSuggestions:
        riskRes.ok && riskRes.result && Array.isArray(riskRes.result.aiSuggestions)
          ? riskRes.result.aiSuggestions
          : [],
      canDismiss: Boolean(riskRes.ok && riskRes.result && riskRes.result.canDismiss),
      examples: examplesRes.ok ? buildViewModel({ agreed: examplesRes.result }) : null,
      notes,
    });
    return true;
  }, []);

  // Load the key passed in (deep link or embedded use).
  useEffect(() => {
    if (initialKey) selectKey(initialKey);
  }, [initialKey, selectKey]);

  // After a reused round, show the notice for a moment, then open it (13.9).
  useEffect(() => {
    if (!start.reused || !key) return undefined;
    const timer = setTimeout(() => navigate('round', { issueKey: key }), REUSED_DELAY_MS);
    return () => clearTimeout(timer);
  }, [start.reused, key, navigate]);

  async function handleStart() {
    if (!key || start.status === 'starting') return;
    // 'starting' hides the button at once (13.8).
    setStart({ status: 'starting', error: null, reused: false });
    const res = await startRound(key);
    if (!mounted.current) return;
    if (!res.ok) {
      // Keep the key and the preview so the user can retry (R-GP-6.5).
      setStart({ status: 'error', error: toDisplayError(res.error), reused: false });
      return;
    }
    // 'done' keeps the button hidden after success (13.8).
    if (res.result && res.result.reused === true) {
      setStart({ status: 'done', error: null, reused: true });
      return;
    }
    setStart({ status: 'done', error: null, reused: false });
    navigate('round', { issueKey: key });
  }

  /** Open (or view the agreed examples of) the existing round. */
  function openRound() {
    if (key) navigate('round', { issueKey: key });
  }

  const [skipOpen, setSkipOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [skipState, setSkipState] = useState({ status: 'idle', error: null, skipped: null });
  const [dismissBusyIndex, setDismissBusyIndex] = useState(null);

  async function handleDismissAi(index) {
    if (!key || dismissBusyIndex !== null) return;
    setDismissBusyIndex(index);
    const res = await dismissAiSuggestion(key, index);
    setDismissBusyIndex(null);
    if (res.ok && res.result) {
      setPreview((prev) => ({
        ...prev,
        aiSuggestions: Array.isArray(res.result.aiSuggestions) ? res.result.aiSuggestions : [],
      }));
    }
  }

  async function handleSkip(reason) {
    if (!key) return;
    setSkipState({ status: 'sending', error: null, skipped: null });
    const res = await skipRound(key, reason);
    if (!mounted.current) return;
    if (!res.ok) {
      setSkipState({ status: 'error', error: res.error, skipped: null });
      return;
    }
    setSkipOpen(false);
    setSkipState({ status: 'done', error: null, skipped: res.result && res.result.readiness });
  }

  const controls = startControls({ summary, start });
  const introText = 'Discover before estimation: check the story first, then ask your team 3 scenario questions in private.';
  const ready = summary.status === 'ready';

  return (
    <section className="sy-start">
      {embedded ? (
        // Inside the round screen the page already has an h1, so use a plain h2 here.
        <header className="sy-start__head">
          <h2 className="sy-start__title">Start an intent alignment</h2>
          <p className="sy-start__intro">{introText}</p>
        </header>
      ) : (
        <PageHead eyebrow="Story check" title="Start an intent alignment" subtitle={introText} />
      )}

      {embedded || initialKey ? null : (
        // Story dropdown. `selectKey` stays the only way a key gets chosen.
        <Card className="sy-start__picker" as="section" aria-labelledby="sy-start-picker-title">
          <h2 id="sy-start-picker-title" className="sy-start__picker-title">
            Pick a story
          </h2>
          <StoryCombobox
            label="Story"
            issueType="STORY"
            selectedKey={key || draft}
            onSelect={(issueKey) => selectKey(issueKey)}
          />
          {keyError ? <p role="alert">{keyError}</p> : null}
        </Card>
      )}

      {controls.notice === 'LOADING' ? (
        <div className="sy-start__loading">
          <Spinner label={`Checking ${key}`} />
        </div>
      ) : null}

      {controls.notice === 'ERROR' ? (
        <ErrorPanel error={summary.error} onRetry={() => selectKey(key)} retryLabel="Retry" />
      ) : null}

      {ready ? (
        <section className="sy-start__status" aria-label={`Alignment status for ${key}`}>
          {controls.notice === 'EXISTS' ? (
            <Banner tone="info" title="An alignment already exists">
              {key} already has an alignment
              {summary.roundStatus ? ` (${statusLabel(summary.roundStatus)})` : ''}. Ask the product manager to invite you
              if you should take part.
            </Banner>
          ) : null}
          {controls.secondary === 'OPEN_ROUND' ? (
            <>
              <p className="sy-start__status-text">
                {key} has an alignment in progress
                {summary.roundStatus ? ` (${statusLabel(summary.roundStatus)})` : ''}.
              </p>
              <div className="sy-start__actions">
                <Button variant="primary" onClick={openRound}>
                  Open alignment
                </Button>
              </div>
            </>
          ) : null}
          {controls.notice === 'DONE' ? (
            <div className="sy-start__done-bar">
              <p className="sy-start__status-text">
                <Chip tone="success">Alignment done</Chip> {key} already has agreed examples.
              </p>
              <Button variant="primary" onClick={() => setExamplesOpen(true)}>
                View agreed examples
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {ready && preview.status === 'loading' ? (
        <div className="sy-start__loading">
          <Spinner label={`Checking ${key}`} />
        </div>
      ) : null}

      {ready && preview.status === 'ready' ? (
        <Card className="sy-start__card" as="section" aria-label={`Preview for ${key}`}>
          <div className="sy-start__card-head">
            <span className="sy-start__issue">{key}</span>
            <Chip tone="info" symbol="">
              Preview
            </Chip>
          </div>
          {preview.notes.map((note) => (
            <Banner key={note} tone="info">
              {note}
            </Banner>
          ))}
          <RiskBlock
            risk={preview.risk}
            readiness={skipState.skipped || (preview.raw && preview.raw.readiness)}
            aiSuggestions={preview.aiSuggestions}
            canDismiss={preview.canDismiss}
            onDismissAi={handleDismissAi}
            dismissBusyIndex={dismissBusyIndex}
          />
          {controls.notice !== 'DONE' ? <ExamplesBlock model={preview.examples} /> : null}
        </Card>
      ) : null}

      {start.status === 'error' ? <ErrorPanel error={start.error} onRetry={handleStart} /> : null}

      {controls.notice === 'STARTING' ? (
        <div className="sy-start__loading">
          <Spinner label={`Starting an intent alignment for ${key}`} />
        </div>
      ) : null}

      {start.reused ? (
        <Banner tone="info" title="An alignment already existed">
          Opening the existing alignment for {key}.
        </Banner>
      ) : null}

      {skipState.error ? <ErrorPanel error={skipState.error} /> : null}

      {/* The one Start button. It exists only when `startControls` allows it. */}
      {controls.showStart ? (
        <div className="sy-start__actions">
          <Button variant="primary" onClick={handleStart}>
            Start intent alignment
          </Button>
          <Button
            variant="secondary"
            loading={skipState.status === 'sending'}
            onClick={() => setSkipOpen(true)}
          >
            Skip intent alignment
          </Button>
          {embedded ? null : (
            <Button variant="subtle" onClick={() => navigate('home')}>
              Cancel
            </Button>
          )}
        </div>
      ) : null}

      <SkipReasonModal
        open={skipOpen}
        issueKey={key}
        busy={skipState.status === 'sending'}
        onConfirm={handleSkip}
        onCancel={() => setSkipOpen(false)}
      />
      <AgreedExamplesModal
        open={examplesOpen}
        issueKey={key}
        navigate={navigate}
        onClose={() => setExamplesOpen(false)}
      />
    </section>
  );
}
