import { useCallback, useEffect, useRef, useState } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import Field from '../components/Field';
import PageHead from '../components/PageHead';
import Spinner from '../components/Spinner';
import StoryPicker from '../components/StoryPicker';
import { getAgreedExamples, getRiskPreview, startRound } from '../api/resolvers';
import { buildViewModel, isValidIssueKey, toDisplayError } from '../shared/helpers';
import '../styles/StartRoundView.css';

/** How long the "a round already existed" notice stays before the round opens. */
const REUSED_DELAY_MS = 1500;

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
function RiskBlock({ risk }) {
  if (!risk || !risk.level) return null;
  const flags = Array.isArray(risk.flags) ? risk.flags : [];
  return (
    <section className="sy-start__block" aria-labelledby="sy-start-risk-title">
      <div className="sy-start__block-head">
        <h3 id="sy-start-risk-title" className="sy-start__block-title">
          Story risk
        </h3>
        <Chip tone={LEVEL_TONE[risk.level] || 'neutral'}>{risk.level}</Chip>
      </div>
      {risk.level === 'LOW' && flags.length === 0 ? (
        <p className="sy-start__calm">This story looks clear. A round can still catch hidden assumptions.</p>
      ) : (
        <ul className="sy-start__flags">
          {flags.map((flag, index) => (
            <li key={`${flag.code}-${index}`}>{describeFlag(flag)}</li>
          ))}
        </ul>
      )}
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
 * Start a round (R-GP-6.1 to 6.5, R-GP-7.3).
 *
 * The user gives an issue key. We show a story risk preview and any saved
 * agreed examples, then "Start round" calls `startRound` and opens the round.
 *
 * All key entry goes through ONE function, `selectKey(key)`: it normalizes,
 * validates and runs the preview. The manual box calls it, and so can the
 * story picker (task 12.19) through its `onSelect`.
 *
 * @param {object} props
 * @param {string} [props.initialKey] key to preview on open
 * @param {(name: string, params?: object) => void} props.navigate
 * @param {boolean} [props.embedded] inside the round screen: no key box, h2 heading
 */
export default function StartRoundView({ initialKey, navigate, embedded = false }) {
  const [key, setKey] = useState('');
  const [draft, setDraft] = useState(normalizeKey(initialKey));
  const [keyError, setKeyError] = useState('');
  const [preview, setPreview] = useState({ status: 'idle', risk: null, examples: null, notes: [] });
  const [start, setStart] = useState({ status: 'idle', error: null, reused: false });

  // Only the newest preview may write state (a slow older one is ignored).
  const previewCall = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Normalize, validate and preview a key. Returns true when the key was valid.
   * Invalid input never reaches a resolver (R-GP-6.1).
   */
  const selectKey = useCallback(async (rawKey) => {
    const next = normalizeKey(rawKey);
    setDraft(next);
    setStart({ status: 'idle', error: null, reused: false });
    if (!isValidIssueKey(next)) {
      previewCall.current += 1; // drop any preview still in flight
      setKey('');
      setPreview({ status: 'idle', risk: null, examples: null, notes: [] });
      setKeyError('Enter an issue key such as PROJ-123.');
      return false;
    }
    setKeyError('');
    setKey(next);
    setPreview({ status: 'loading', risk: null, examples: null, notes: [] });

    const callId = previewCall.current + 1;
    previewCall.current = callId;
    // Run both reads at once. Neither wrapper throws (they return { ok }).
    const [riskRes, examplesRes] = await Promise.all([getRiskPreview(next), getAgreedExamples(next)]);
    if (!mounted.current || previewCall.current !== callId) return true;

    // A failed preview is only a note: the round can still be started (R-GP-6.2).
    const notes = [];
    if (!riskRes.ok) notes.push('The story risk check is not available right now.');
    if (!examplesRes.ok) notes.push('Saved agreed examples could not be loaded.');
    setPreview({
      status: 'ready',
      risk: riskRes.ok && riskRes.result ? riskRes.result.risk || null : null,
      examples: examplesRes.ok ? buildViewModel({ agreed: examplesRes.result }) : null,
      notes,
    });
    return true;
  }, []);

  // Preview the key passed in (deep link or embedded use).
  useEffect(() => {
    if (initialKey) selectKey(initialKey);
  }, [initialKey, selectKey]);

  // After a reused round, show the notice for a moment, then open it.
  useEffect(() => {
    if (!start.reused || !key) return undefined;
    const timer = setTimeout(() => navigate('round', { issueKey: key }), REUSED_DELAY_MS);
    return () => clearTimeout(timer);
  }, [start.reused, key, navigate]);

  async function handleStart() {
    if (!key || start.status === 'starting') return;
    setStart({ status: 'starting', error: null, reused: false });
    const res = await startRound(key);
    if (!mounted.current) return;
    if (!res.ok) {
      // Keep the key and the preview so the user can retry (R-GP-6.5).
      setStart({ status: 'error', error: toDisplayError(res.error), reused: false });
      return;
    }
    if (res.result && res.result.reused === true) {
      setStart({ status: 'done', error: null, reused: true });
      return;
    }
    setStart({ status: 'done', error: null, reused: false });
    navigate('round', { issueKey: key });
  }

  function handleSubmit(event) {
    event.preventDefault();
    selectKey(draft);
  }

  const starting = start.status === 'starting';
  const busy = starting || start.status === 'done';
  const introText = 'Check the story first, then ask your team the same scenario questions in private.';

  return (
    <section className="sy-start">
      {embedded ? (
        // Inside the round screen the page already has an h1, so use a plain h2 here.
        <header className="sy-start__head">
          <h2 className="sy-start__title">Start a round</h2>
          <p className="sy-start__intro">{introText}</p>
        </header>
      ) : (
        <PageHead eyebrow="Story check" title="Start a round" subtitle={introText} />
      )}

      {embedded ? null : (
        <>
          {/* Story picker (task 12.19). `selectKey` stays the only way a key gets chosen. */}
          <Card className="sy-start__picker" as="section" aria-labelledby="sy-start-picker-title">
            <h2 id="sy-start-picker-title" className="sy-start__picker-title">
              Pick a story
            </h2>
            <StoryPicker onSelect={(issueKey) => selectKey(issueKey)} selectedKey={key} />
          </Card>
          <div className="sy-start__divider" role="separator">
            <span>or type a key</span>
          </div>
          <form className="sy-start__form" onSubmit={handleSubmit} noValidate>
            <Field
              label="Issue key"
              hint="The story you want the team to align on."
              error={keyError}
            >
              <input
                type="text"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (keyError) setKeyError('');
                }}
                placeholder="PROJ-123"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </Field>
            <Button type="submit" variant="secondary" loading={preview.status === 'loading'}>
              Check story
            </Button>
          </form>
        </>
      )}

      {preview.status === 'loading' ? (
        <div className="sy-start__loading">
          <Spinner label={`Checking ${key}`} />
        </div>
      ) : null}

      {preview.status === 'ready' ? (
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
          <RiskBlock risk={preview.risk} />
          <ExamplesBlock model={preview.examples} />
        </Card>
      ) : null}

      {start.status === 'error' ? <ErrorPanel error={start.error} onRetry={handleStart} /> : null}

      {start.reused ? (
        <Banner tone="info" title="A round already existed">
          Opening the existing round for {key}.
        </Banner>
      ) : null}

      {key ? (
        <div className="sy-start__actions">
          <Button variant="primary" onClick={handleStart} loading={starting} disabled={busy}>
            Start round
          </Button>
          {embedded ? null : (
            <Button variant="subtle" onClick={() => navigate('home')} disabled={busy}>
              Cancel
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}
