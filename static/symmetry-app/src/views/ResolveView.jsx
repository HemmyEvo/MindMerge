import { useEffect, useRef, useState } from 'react';
import '../styles/ResolveView.css';
import {
  CUSTOM_CHOICE,
  MAX_ANSWER_LENGTH,
  SANDBOX_DETAIL,
  SANDBOX_NOTICE,
  answerOptions,
  approveDisabledReason,
  buildDecisions,
  confirmationLines,
  counterText,
  initialForm,
  isJudgeRound,
  lastSaveFailed,
  resolutionControls,
  showApproveControl,
  showTemplateNotice,
  sortQuestionsForResolution,
  summaryText,
  validateDecisions,
  validationMessage,
} from '../shared/helpers';
import { approveExamples, saveDecisions } from '../api/resolvers';
import { usePolling } from '../hooks/usePolling';
import { nextPollDelayMs } from '../lib/pollPolicy';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Chip from '../components/Chip';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorPanel from '../components/ErrorPanel';
import ExamplesEditor from '../components/ExamplesEditor';
import Spinner from '../components/Spinner';
import Tabs from '../components/Tabs';
import RevealView from './RevealView';

/**
 * One decision card: the question, a radio per answer, and "Write my own".
 * Native radio inputs inside a fieldset give keyboard and screen reader
 * support for free (arrow keys move between options).
 */
function DecisionCard({ question, options, entry, disabled, invalidReason, onChange }) {
  const name = `sy-decision-${question.id}`;
  const customSelected = entry.choice === CUSTOM_CHOICE;
  const ownLength = entry.customText.trim().length;

  return (
    <fieldset className={`sy-decision${invalidReason ? ' sy-decision--invalid' : ''}`} disabled={disabled}>
      <legend className="sy-decision__legend">
        <span className="sy-decision__number">{question.position}</span>
        <span>{question.text}</span>
      </legend>

      <ul className="sy-decision__options">
        {options.map((option) => {
          const selected = entry.choice === option.value;
          const isCustom = option.value === CUSTOM_CHOICE;
          const classes = [
            'sy-decision__option',
            selected ? 'sy-decision__option--selected' : '',
            isCustom ? 'sy-decision__option--custom' : '',
            disabled ? 'sy-decision__option--disabled' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={option.value}>
              <label className={classes}>
                <input
                  type="radio"
                  className="sy-decision__radio"
                  name={name}
                  value={option.value}
                  checked={selected}
                  onChange={() => onChange({ ...entry, choice: option.value })}
                />
                <span className="sy-decision__option-text">{option.label}</span>
              </label>
            </li>
          );
        })}
      </ul>

      {customSelected ? (
        <>
          <label className="sy-sr-only" htmlFor={`${name}-own`}>
            {`Agreed behaviour for question ${question.position}, in your own words`}
          </label>
          <textarea
            id={`${name}-own`}
            className="sy-decision__textarea"
            placeholder="Describe the agreed behaviour in your own words"
            value={entry.customText}
            onChange={(event) => onChange({ ...entry, customText: event.target.value })}
          />
          <p
            className={`sy-decision__counter${ownLength > MAX_ANSWER_LENGTH ? ' sy-decision__counter--over' : ''}`}
          >
            {counterText(entry.customText, MAX_ANSWER_LENGTH)}
          </p>
        </>
      ) : null}
    </fieldset>
  );
}

/** Runs `reload` and turns a rejection into an error value instead of throwing. */
async function safeReload(reload) {
  try {
    if (typeof reload === 'function') await reload();
    return null;
  } catch (e) {
    return e || { code: 'UNKNOWN' };
  }
}

/**
 * Content of the "Resolution" tab. A top-level component (not defined inside
 * ResolveView) so its form state survives the quiet reloads that polling does.
 */
function ResolutionTab({ state, reload }) {
  const roundId = state.round.id;
  const questions = sortQuestionsForResolution(state.questions);
  const controls = resolutionControls(state);
  const judge = isJudgeRound(state);
  const examples = Array.isArray(state.examples) ? state.examples : [];

  // Decision form, pre-filled once from the PM's saved decisions.
  const [form, setForm] = useState(() => initialForm(state));
  const [attempted, setAttempted] = useState(false); // show validation only after a click
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Approval dialog.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);

  // Poll while the drafting job runs. usePolling pauses on hidden tabs, and
  // `elapsedMs` slows the rate after 3 minutes without ever stopping it.
  const draftingSince = useRef(Date.now());
  useEffect(() => {
    if (controls.spinner) draftingSince.current = Date.now();
  }, [controls.spinner]);
  const delay = controls.spinner
    ? nextPollDelayMs({ screen: 'RESOLVE', elapsedMs: Date.now() - draftingSince.current, hidden: false })
    : null;
  usePolling(reload, delay);

  const validation = validateDecisions(questions, form);
  const hint = attempted ? validationMessage(validation) : '';
  const invalidIds = attempted
    ? new Set([...validation.missing, ...validation.empty, ...validation.tooLong])
    : new Set();

  // Saving drafts new examples on the server, so the screen then shows the
  // drafting state until the job finishes.
  async function handleSave() {
    setAttempted(true);
    if (!validateDecisions(questions, form).valid) return;
    setSaving(true);
    setSaveError(null);
    const outcome = await saveDecisions(roundId, buildDecisions(questions, form));
    if (!outcome.ok) {
      setSaveError(outcome.error);
      setSaving(false);
      return;
    }
    const failure = await safeReload(reload);
    if (failure) setSaveError(failure);
    setSaving(false);
  }

  // The dialog stays open on failure so the PM sees the reason and can retry.
  async function handleApprove() {
    setApproving(true);
    setApproveError(null);
    // Only the round id is sent; the server reads the approver from the Forge context.
    const outcome = await approveExamples(roundId);
    if (!outcome.ok) {
      setApproveError(outcome.error);
      setApproving(false);
      return;
    }
    setConfirmOpen(false);
    const failure = await safeReload(reload);
    if (failure) setRefreshError(failure);
    setApproving(false);
  }

  function closeDialog() {
    if (approving) return;
    setConfirmOpen(false);
    setApproveError(null);
  }

  const showApprove = showApproveControl(state);
  const disabledReason = approveDisabledReason(examples);
  const hasExamples = examples.length > 0;
  const showExamples = hasExamples || controls.examplesEditable;

  return (
    <div className="sy-resolve__section">
      {judge ? (
        <Banner tone="info" title={SANDBOX_NOTICE}>
          {SANDBOX_DETAIL}.
        </Banner>
      ) : null}

      {/* Decisions: PM only. The server rejects everyone else anyway. */}
      {controls.decisionForm ? (
        <section className="sy-resolve__section" aria-labelledby="sy-resolve-decisions">
          <h3 id="sy-resolve-decisions" className="sy-resolve__subtitle">
            Agreed behaviour
          </h3>
          <p className="sy-resolve__intro">
            For each question, pick the answer the team agreed on, or write the behaviour in your own words.
          </p>

          {questions.map((question) => (
            <DecisionCard
              key={question.id}
              question={question}
              options={answerOptions(state, question.id)}
              entry={form[question.id] || { choice: '', customText: '' }}
              disabled={saving || controls.spinner}
              invalidReason={invalidIds.has(question.id)}
              onChange={(entry) => setForm((current) => ({ ...current, [question.id]: entry }))}
            />
          ))}

          {hint ? (
            <Banner tone="warning" title="Finish your decisions">
              {hint}
            </Banner>
          ) : null}
          {hasExamples ? (
            <p className="sy-resolve__hint">
              Saving again drafts new examples and replaces the current ones, including your edits.
            </p>
          ) : null}
          {saveError ? <ErrorPanel error={saveError} onRetry={handleSave} /> : null}

          <div className="sy-resolve__actions">
            <Button variant="primary" loading={saving} disabled={controls.spinner} onClick={handleSave}>
              Save decisions and draft examples
            </Button>
          </div>
        </section>
      ) : null}

      {/* Drafting state. */}
      {controls.spinner ? (
        <div className="sy-resolve__drafting" aria-busy="true">
          <Spinner label="Drafting examples" />
          <div className="sy-resolve__drafting-text">
            <p className="sy-resolve__drafting-title">Drafting examples</p>
            <p className="sy-resolve__drafting-note">This page updates by itself when the examples are ready.</p>
          </div>
        </div>
      ) : null}
      {controls.tryAgain ? (
        <Banner
          tone="warning"
          title="Drafting could not start"
          action={
            <Button size="sm" variant="primary" loading={saving} onClick={handleSave}>
              Try again
            </Button>
          }
        >
          Your decisions are saved, but the drafting job could not be queued.
        </Banner>
      ) : null}
      {controls.mode === 'READY' && showTemplateNotice(state) ? (
        <Banner tone="warning" title="AI drafting was unavailable">
          These examples come from a standard template, not from AI. Review and edit them before approving.
        </Banner>
      ) : null}

      {/* Players wait for the PM. */}
      {!state.isPm && !hasExamples && !controls.spinner ? (
        <p className="sy-resolve__waiting">
          The PM is choosing the agreed behaviour. Examples appear here once they are drafted.
        </p>
      ) : null}

      {/* Examples: editable for the PM, read only for everyone else. */}
      {showExamples ? (
        <section className="sy-resolve__section" aria-labelledby="sy-resolve-examples">
          <h3 id="sy-resolve-examples" className="sy-resolve__subtitle">
            Examples
          </h3>
          <ExamplesEditor
            state={state}
            examples={examples}
            readOnly={!controls.examplesEditable}
            reload={reload}
          />
        </section>
      ) : null}

      {/* Approval: PM only, round RESOLVING, drafting not running. */}
      {showApprove ? (
        <section className="sy-resolve__approve" aria-labelledby="sy-resolve-approve">
          <h3 id="sy-resolve-approve" className="sy-resolve__approve-title">
            Approve the examples
          </h3>
          {lastSaveFailed(state) && !judge ? (
            <Banner tone="warning" title="The last save to Jira failed">
              Try again. Your examples are unchanged.
            </Banner>
          ) : null}
          {judge ? <Chip tone="discovery">Sandbox round</Chip> : null}
          <div className="sy-resolve__actions">
            <Button variant="primary" disabled={Boolean(disabledReason)} onClick={() => setConfirmOpen(true)}>
              {judge ? 'Approve examples (sandbox)' : 'Approve and save to Jira'}
            </Button>
          </div>
          {disabledReason ? <p className="sy-resolve__hint">{disabledReason}</p> : null}
          {refreshError ? <ErrorPanel error={refreshError} /> : null}
        </section>
      ) : null}

      <ConfirmDialog
        open={confirmOpen && showApprove}
        title={judge ? 'Approve examples (sandbox)' : 'Approve and save to Jira?'}
        confirmLabel={approveError ? 'Try again' : 'Approve'}
        busy={approving}
        onConfirm={handleApprove}
        onCancel={closeDialog}
      >
        <p className="sy-resolve__confirm-summary">{summaryText(examples)}</p>
        {confirmationLines(state).map((line) => (
          <p key={line} className="sy-resolve__confirm-line">
            {line}
          </p>
        ))}
        {approveError ? <ErrorPanel error={approveError} /> : null}
      </ConfirmDialog>
    </div>
  );
}

/**
 * Resolve screen for a RESOLVING round (R-GP-11.x). Two tabs: "Resolution"
 * (decisions, examples, approval) and "Results" (the reveal, so the PM can
 * still compare answers or override a verdict while resolving).
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => void} props.reload refetches the round state
 */
export default function ResolveView({ state, reload }) {
  if (!state || !state.round) {
    return (
      <section className="sy-resolve">
        <h2 className="sy-resolve__title">Resolve differences</h2>
        <p className="sy-resolve__waiting">Resolution is not available yet.</p>
      </section>
    );
  }

  return (
    <section className="sy-resolve" aria-labelledby="sy-resolve-title">
      <h2 id="sy-resolve-title" className="sy-resolve__title">
        Resolve differences
      </h2>
      <Tabs
        label="Resolve sections"
        tabs={[
          { id: 'resolution', label: 'Resolution', content: <ResolutionTab state={state} reload={reload} /> },
          {
            id: 'results',
            label: 'Results',
            content: <RevealView state={state} reload={reload} hideResolutionAction />,
          },
        ]}
      />
    </section>
  );
}
