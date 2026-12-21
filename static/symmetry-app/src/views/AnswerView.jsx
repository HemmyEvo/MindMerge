import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import '../styles/AnswerView.css';
import {
  CUSTOM_ANSWER_CHOICE,
  CUSTOM_ANSWER_LABEL,
  MAX_ANSWER_LENGTH,
  buildInitialChoices,
  buildInitialDrafts,
  buildInitialTexts,
  changedQuestionIds,
  describeValidation,
  formatRemaining,
  questionOptions,
  seededOptions,
  roleLabel,
  selectAnswerChoice,
  sortQuestions,
  sourceRefLabel,
  validateAnswers,
} from '../shared/helpers';
import { deadlineRefreshDelayMs } from '../lib/pollPolicy';
import { showCloseOnAnswer } from '../lib/roundScreen';
import { closeRound, submitAnswer } from '../api/resolvers';
import { useNow } from '../hooks/useNow';
import { useAnnounce } from '../hooks/useAnnounce';
import Card from '../components/Card';
import Field from '../components/Field';
import Button from '../components/Button';
import Chip from '../components/Chip';
import Banner from '../components/Banner';
import ProgressBar from '../components/ProgressBar';
import StateStrip from '../components/StateStrip';
import ErrorPanel from '../components/ErrorPanel';
import ConfirmDialog from '../components/ConfirmDialog';

/**
 * A player answers the round's questions privately (R-GP-8.x).
 *
 * Privacy: the server sends only the viewer's own saved answers before the
 * reveal. Answer text lives in component state only. It is never written to
 * storage, the URL, or the console.
 *
 * Role rule (same as the UI Kit panel): the page answers as a human role.
 * An 'AI' row (the same account used by an MCP agent) is never offered here.
 * If the account holds only 'AI', that role is used so the page still works.
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => void} props.reload refetches the round state
 */
export default function AnswerView({ state, reload }) {
  const announce = useAnnounce();
  const now = useNow(1000);

  const questions = sortQuestions(state && state.questions);
  const allRoles = (state && state.viewerRoles) || [];
  const humanRoles = allRoles.filter((r) => r !== 'AI');
  const roles = humanRoles.length > 0 ? humanRoles : allRoles;
  const needsRole = roles.length > 1;

  // Player row of the viewer for a given role, so saved answers are scoped.
  const myPlayers = ((state && state.players) || []).filter((p) => p.isYou);
  const playerIdForRole = (r) => {
    const match = myPlayers.find((p) => p.role === r);
    return match ? match.playerId : undefined;
  };

  const initialRole = needsRole ? null : roles[0] || null;
  const [role, setRole] = useState(initialRole);
  const [texts, setTexts] = useState(() =>
    buildInitialTexts(questions, state.answers, initialRole ? playerIdForRole(initialRole) : undefined),
  );
  const [savedTexts, setSavedTexts] = useState(() =>
    buildInitialTexts(questions, state.answers, initialRole ? playerIdForRole(initialRole) : undefined),
  );
  // Selected radio per question ('0'-'2' = a suggested answer,
  // CUSTOM_ANSWER_CHOICE = "Write your own answer"). `texts` always holds the
  // final answer text that will be submitted, whichever radio is selected.
  const initialSeed = (initialRole ? playerIdForRole(initialRole) : undefined) || initialRole || '';
  const [choices, setChoices] = useState(() => buildInitialChoices(questions, texts, initialSeed));
  // Last text typed in each "Write your own answer" box, so flipping to a
  // suggested answer and back keeps what the player wrote.
  const [drafts, setDrafts] = useState(() => buildInitialDrafts(questions, texts, choices));
  // Per question: 'saving' | 'saved' | 'error' (missing = untouched).
  const [statuses, setStatuses] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState(null);

  // Keep the latest reload in a ref so the deadline timer is not reset by
  // every render.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  const timerEndsAt = state && state.round ? state.round.timerEndsAt : null;
  const remaining = formatRemaining(timerEndsAt, now);
  const timeIsUp = remaining === 'Time is up';

  // One reload right after the deadline so the server can close the round
  // and this screen moves on without anyone clicking (R-GP-8.7).
  useEffect(() => {
    const delay = deadlineRefreshDelayMs(timerEndsAt, Date.now());
    if (delay === null) return undefined;
    const timer = setTimeout(() => {
      if (typeof reloadRef.current === 'function') reloadRef.current();
    }, delay);
    return () => clearTimeout(timer);
  }, [timerEndsAt]);

  function chooseRole(event) {
    const next = event.target.value || null;
    setRole(next);
    const initial = buildInitialTexts(questions, state.answers, next ? playerIdForRole(next) : undefined);
    setTexts(initial);
    setSavedTexts(initial);
    const nextSeed = (next ? playerIdForRole(next) : undefined) || next || '';
    const initialChoices = buildInitialChoices(questions, initial, nextSeed);
    setChoices(initialChoices);
    setDrafts(buildInitialDrafts(questions, initial, initialChoices));
    setStatuses({});
    setError(null);
  }

  // A radio was clicked: update the selected choice and the answer text.
  function chooseAnswer(question, value) {
    const seed = (role ? playerIdForRole(role) : undefined) || role || '';
    const next = selectAnswerChoice({ texts, choices, drafts, question, value, seed });
    setTexts(next.texts);
    setChoices(next.choices);
  }

  // The player typed in the "Write your own answer" box.
  function typeCustomAnswer(questionId, value) {
    setTexts({ ...texts, [questionId]: value });
    setDrafts({ ...drafts, [questionId]: value });
  }

  const validation = validateAnswers(questions, texts);
  const roleMissing = needsRole && !role;
  const helper = roleMissing ? 'Choose the role you are answering as.' : describeValidation(validation);
  const canSubmit = !submitting && !helper && !timeIsUp;
  const filled = questions.filter((q) => (texts[q.id] || '').trim().length > 0).length;

  async function submit() {
    setSubmitting(true);
    setError(null);
    const saved = { ...savedTexts };
    const nextStatuses = { ...statuses };
    let failed = false;

    // One at a time: a failure stops cleanly and the server never sees
    // parallel writes for the same player.
    for (const id of changedQuestionIds(questions, texts, savedTexts)) {
      nextStatuses[id] = 'saving';
      setStatuses({ ...nextStatuses });
      const res = await submitAnswer({
        roundId: state.round.id,
        questionId: id,
        text: texts[id],
        playerRole: role,
        needsRole,
      });
      if (!res.ok) {
        nextStatuses[id] = 'error';
        setError(res.error);
        failed = true;
        break;
      }
      saved[id] = texts[id].trim();
      nextStatuses[id] = 'saved';
    }

    setSavedTexts(saved);
    setStatuses({ ...nextStatuses });
    setSubmitting(false);

    // Everything saved: reload so the page switches to the waiting screen.
    if (!failed) {
      announce('Your answers were saved.');
      try {
        await reload();
      } catch (e) {
        setError(e);
      }
    }
  }

  async function doClose() {
    setClosing(true);
    setCloseError(null);
    const res = await closeRound(state.round.id);
    setClosing(false);
    setConfirmClose(false);
    if (!res.ok) {
      setCloseError(res.error);
      return;
    }
    announce('The alignment was closed.');
    reload();
  }

  const statusChip = (status) => {
    if (status === 'saved') return <Chip tone="success">Saved</Chip>;
    if (status === 'saving') return <Chip tone="info" symbol="">Saving…</Chip>;
    if (status === 'error') return <Chip tone="danger">Not saved</Chip>;
    return null;
  };

  return (
    <section className="sy-answer" aria-labelledby="sy-answer-title">
      <header className="sy-answer__header">
        <div className="sy-answer__heading">
          <h2 id="sy-answer-title">Your answers</h2>
          <p className="sy-answer__lead">
            Pick the outcome you expect, or write your own. There is no right answer yet.
          </p>
          <p className="sy-answer__note">
            The choices appear in a different order for each person, so nobody is nudged towards one answer.
          </p>
        </div>
        <div className="sy-answer__meta">
          <StateStrip
            label="Answer state"
            chips={[
              remaining ? { text: remaining, tone: timeIsUp ? 'red' : 'blue' } : null,
              { text: `${filled} of ${questions.length} answered`, tone: 'grey' },
            ]}
          />
        </div>
      </header>

      <ProgressBar
        value={filled}
        max={Math.max(questions.length, 1)}
        label="Questions answered"
        showCount={false}
        className="sy-answer__progress"
      />

      {timeIsUp ? (
        <Banner tone="warning" title="Time is up">
          The alignment is closing. Your saved answers still count.
        </Banner>
      ) : null}

      {needsRole ? (
        <Card className="sy-answer__role">
          <Field label="Answering as" hint="You hold more than one role in this alignment." required>
            <select value={role || ''} onChange={chooseRole} disabled={submitting}>
              <option value="">Choose a role</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </select>
          </Field>
        </Card>
      ) : null}

      <ol className="sy-answer__list">
        {questions.map((q, index) => {
          const refs = (q.source_refs || []).map(sourceRefLabel).filter(Boolean);
          const length = (texts[q.id] || '').trim().length;
          const tooLong = length > MAX_ANSWER_LENGTH;
          const options = seededOptions(q, playerIdForRole(role) || role || '');
          // No suggested answers (older or PM-added question): text box only.
          const showTextBox = options.length === 0 || choices[q.id] === CUSTOM_ANSWER_CHOICE;
          const radioName = `sy-answer-choice-${q.id}`;
          const radios = [
            ...options.map((option, i) => ({ value: String(i), label: option })),
            { value: CUSTOM_ANSWER_CHOICE, label: CUSTOM_ANSWER_LABEL },
          ];
          return (
            <li key={q.id} className="sy-answer__item">
              <Card className="sy-answer__card">
                <div className="sy-answer__qhead">
                  <span className="sy-answer__num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <p className="sy-answer__question">
                    <span className="sy-sr-only">{`Question ${index + 1}: `}</span>
                    {q.text}
                  </p>
                </div>
                {q.why_asked ? <p className="sy-answer__why">{`Why we ask: ${q.why_asked}`}</p> : null}
                {refs.length > 0 ? (
                  <ul className="sy-answer__sources" aria-label="Sources">
                    {refs.map((ref, i) => (
                      <li key={`${i}-${ref}`}>
                        <Chip tone="neutral" symbol="">{ref}</Chip>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {options.length > 0 ? (
                  <fieldset className="sy-answer__choices" disabled={submitting}>
                    <legend className="sy-sr-only">{`Choose an answer for question ${index + 1}`}</legend>
                    {radios.map((radio, optionIdx) => {
                      const checked = (choices[q.id] || '') === radio.value;
                      const letter = String.fromCharCode(65 + optionIdx);
                      return (
                        <label
                          key={radio.value}
                          className={checked ? 'sy-answer__choice sy-answer__choice--checked' : 'sy-answer__choice'}
                        >
                          <input
                            type="radio"
                            className="sy-sr-only"
                            name={radioName}
                            value={radio.value}
                            checked={checked}
                            onChange={() => chooseAnswer(q, radio.value)}
                          />
                          <span
                            className={checked ? 'sy-answer__checkbox sy-answer__checkbox--checked' : 'sy-answer__checkbox'}
                            aria-hidden="true"
                          >
                            {checked ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                          </span>
                          <span className="sy-answer__letter" aria-hidden="true">
                            {letter}
                          </span>
                          <span className="sy-answer__choice-label">{radio.label}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                ) : null}
                {showTextBox ? (
                  <Field
                      label={options.length > 0 ? CUSTOM_ANSWER_LABEL : 'Your answer'}
                      error={tooLong ? `Keep each answer under ${MAX_ANSWER_LENGTH} characters.` : undefined}
                    >
                      <textarea
                        rows={4}
                        className="sy-answer__input"
                        placeholder="Type your answer"
                        value={texts[q.id] || ''}
                        disabled={submitting}
                        onChange={(e) => typeCustomAnswer(q.id, e.target.value)}
                      />
                    </Field>
                ) : null}
                <div className="sy-answer__foot">
                  {showTextBox ? (
                    <span className={tooLong ? 'sy-answer__count sy-answer__count--over' : 'sy-answer__count'}>
                      {`${length} / ${MAX_ANSWER_LENGTH}`}
                    </span>
                  ) : (
                    <span />
                  )}
                  {statusChip(statuses[q.id])}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      {error ? <ErrorPanel error={error} onRetry={submit} /> : null}
      {closeError ? <ErrorPanel error={closeError} onRetry={() => setConfirmClose(true)} /> : null}

      <footer className="sy-answer__actions">
        <div className="sy-answer__submit">
          <Button variant="primary" loading={submitting} disabled={!canSubmit} onClick={submit}>
            {submitting ? 'Submitting…' : 'Submit answers'}
          </Button>
          {helper ? <p className="sy-answer__helper">{helper}</p> : null}
        </div>
        {showCloseOnAnswer(state) ? (
          <Button variant="subtle" disabled={submitting} onClick={() => setConfirmClose(true)}>
            Close alignment now
          </Button>
        ) : null}
      </footer>

      <ConfirmDialog
        open={confirmClose}
        title="Close this alignment now?"
        confirmLabel="Close alignment"
        tone="danger"
        busy={closing}
        onConfirm={doClose}
        onCancel={() => setConfirmClose(false)}
      >
        <p>
          Players who have not answered yet will be left out. Their answers cannot be added after the
          alignment closes.
        </p>
      </ConfirmDialog>
    </section>
  );
}
