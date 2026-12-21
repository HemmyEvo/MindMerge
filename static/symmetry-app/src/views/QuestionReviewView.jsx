import { useState } from 'react';
import { router } from '@forge/bridge';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorPanel from '../components/ErrorPanel';
import Field from '../components/Field';
import InviteForm from '../components/InviteForm';
import ApprovePanel from '../components/ApprovePanel';
import { addQuestion, regenerateQuestions, removeQuestion, updateQuestion } from '../api/resolvers';
import {
  MAX_OPTIONS,
  MAX_OPTION_LENGTH,
  MAX_QUESTION_LENGTH,
  MAX_WHY_LENGTH,
  CUSTOM_ANSWER_LABEL,
  addRule,
  originDisplay,
  questionCount,
  questionOptions,
  regenerateRule,
  removeRule,
  shouldShowFallbackNotice,
  sortByPosition,
  toSourceTags,
  validateOptions,
  validateQuestionText,
  validateWhyAsked,
} from '../shared/helpers';
import '../styles/QuestionReviewView.css';

// Chip tone for each question origin (the label text always comes from the helper).
// v4 tones: AI-written is purple ("ai"), the standard checklist is "grey".
const ORIGIN_TONE = { AI: 'ai', CHECKLIST: 'grey', PM: 'success' };

// Matches a Jira browse path such as "/browse/PROJ-123".
const BROWSE_PATH_RE = /^\/browse\/([A-Z][A-Z0-9_]*-\d+)$/;

/**
 * Opens a source link with the Forge router. The Custom UI iframe sandbox has no
 * allow-popups, so a target="_blank" anchor would be blocked (R-GP-17.8).
 * Failures are swallowed on purpose: a dead chip must not break the review screen.
 */
function openSource(href) {
  try {
    const match = BROWSE_PATH_RE.exec(href);
    const result = match ? router.open({ target: 'issue', issueKey: match[1] }) : router.open(href);
    // router.open returns a promise; catch it so a rejection is not unhandled.
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (e) {
    // Ignore: see above.
  }
}

function normalizeOptions(list) {
  return (Array.isArray(list) ? list : []).map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean);
}

function sameOptions(a, b) {
  if (a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

/** Shared editor for a question's answer choices (used by Edit and Add). */
function AnswerOptionsEditor({ options, onChange, disabled, error }) {
  function updateAt(index, value) {
    onChange(options.map((item, i) => (i === index ? value : item)));
  }

  function removeAt(index) {
    onChange(options.filter((_, i) => i !== index));
  }

  function addChoice() {
    if (options.length < MAX_OPTIONS) {
      onChange([...options, '']);
    }
  }

  return (
    <Field
      label="Answer choices (optional)"
      hint={`Up to ${MAX_OPTIONS} choices, max ${MAX_OPTION_LENGTH} characters each. "${CUSTOM_ANSWER_LABEL}" is always included.`}
      error={error}
    >
      <div className="sy-qr__edit-options">
        {options.map((opt, idx) => (
          <div key={idx} className="sy-qr__edit-option-row">
            <span className="sy-qa-letter" aria-hidden="true">
              {String.fromCharCode(65 + idx)}
            </span>
            <input
              type="text"
              className="sy-qr__input"
              maxLength={MAX_OPTION_LENGTH}
              value={opt}
              placeholder={`Choice ${String.fromCharCode(65 + idx)}`}
              disabled={disabled}
              onChange={(e) => updateAt(idx, e.target.value)}
            />
            <Button
              size="sm"
              variant="subtle"
              disabled={disabled}
              onClick={() => removeAt(idx)}
            >
              Remove
            </Button>
          </div>
        ))}
        {options.length < MAX_OPTIONS ? (
          <div>
            <Button size="sm" variant="secondary" disabled={disabled} onClick={addChoice}>
              Add answer choice
            </Button>
          </div>
        ) : null}
      </div>
    </Field>
  );
}

/**
 * One question card with inline edit and remove (R-GP-6.7).
 * Only ids, text and optional answer choices are sent. Who is calling is decided by the server.
 */
function QuestionCard({ question, index, state, reload }) {
  const initialOptions = questionOptions(question);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(question.text || '');
  const [draftOptions, setDraftOptions] = useState(initialOptions);
  // Which call is running: 'save' | 'remove' | null.
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const roundId = state && state.round ? state.round.id : undefined;
  const origin = originDisplay(question.origin);
  const tags = toSourceTags(question.source_refs);
  const number = question.position || index + 1;
  const remove = removeRule(questionCount(state));

  // Quick feedback only; the server validates again.
  const validation = validateQuestionText(draft);
  const optionsValidation = validateOptions(draftOptions);
  const cleanDraftOptions = normalizeOptions(draftOptions);
  const unchanged =
    draft.trim() === (question.text || '').trim() &&
    sameOptions(cleanDraftOptions, initialOptions);
  const isBusy = busy !== null;

  function startEdit() {
    setDraft(question.text || '');
    setDraftOptions(questionOptions(question));
    setError(null);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setError(null);
  }

  async function save() {
    setBusy('save');
    setError(null);
    const res = await updateQuestion(roundId, question.id, draft.trim(), cleanDraftOptions);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEditing(false);
    await reload();
  }

  async function doRemove() {
    setBusy('remove');
    setError(null);
    const res = await removeQuestion(roundId, question.id);
    setBusy(null);
    setConfirmRemove(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await reload();
  }

  return (
    <Card as="li" className="sy-qr__card" aria-labelledby={`sy-qr-q-${question.id}`}>
      <div className="sy-qr__card-head">
        <span className="sy-qr__number" aria-hidden="true">
          {number}
        </span>
        <h3 id={`sy-qr-q-${question.id}`} className="sy-qr__card-title">
          Question {number}
        </h3>
        <div className="sy-qr__badges">
          <Chip tone={ORIGIN_TONE[question.origin] || 'neutral'} symbol="">
            {origin.label}
          </Chip>
          {question.edited_by_pm ? (
            <Chip tone="info" symbol="">
              Edited by PM
            </Chip>
          ) : null}
        </div>
      </div>

      {editing ? (
        <div className="sy-qr__edit">
          <Field
            label="Question text"
            hint={`${draft.trim().length} / ${MAX_QUESTION_LENGTH} characters`}
            error={validation}
          >
            <textarea
              className="sy-qr__textarea"
              rows={4}
              value={draft}
              disabled={isBusy}
              onChange={(e) => setDraft(e.target.value)}
            />
          </Field>
          <AnswerOptionsEditor
            options={draftOptions}
            onChange={setDraftOptions}
            disabled={isBusy}
            error={optionsValidation}
          />
          {error ? <ErrorPanel error={error} onRetry={save} /> : null}
          <div className="sy-qr__actions">
            <Button
              variant="primary"
              loading={busy === 'save'}
              disabled={Boolean(validation) || Boolean(optionsValidation) || unchanged || isBusy}
              onClick={save}
            >
              Save
            </Button>
            <Button disabled={isBusy} onClick={cancelEdit}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="sy-qr__text">{question.text}</p>

          {question.why_asked ? (
            <p className="sy-qr__why">
              <strong>Why we ask:</strong> {question.why_asked}
            </p>
          ) : null}

          {/* Suggested answers players pick from, plus the free-text choice. */}
          {questionOptions(question).length > 0 ? (
            <div className="sy-qr__options">
              <span className="sy-qr__sources-label">Answer choices</span>
              <ol className="sy-qr__options-list">
                {questionOptions(question).map((option, optionIdx) => (
                  <li key={option} className="sy-qr__option-card">
                    <span className="sy-qa-checkbox" aria-hidden="true" />
                    <span className="sy-qa-letter" aria-hidden="true">
                      {String.fromCharCode(65 + optionIdx)}
                    </span>
                    <span className="sy-qr__option-text">{option}</span>
                  </li>
                ))}
                <li className="sy-qr__option-card sy-qr__options-custom">
                  <span className="sy-qa-checkbox" aria-hidden="true" />
                  <span className="sy-qa-letter" aria-hidden="true">
                    {String.fromCharCode(65 + questionOptions(question).length)}
                  </span>
                  <span className="sy-qr__option-text">{`${CUSTOM_ANSWER_LABEL} (free text)`}</span>
                </li>
              </ol>
            </div>
          ) : null}

          <div className="sy-qr__sources">
            <span className="sy-qr__sources-label">Sources</span>
            {tags.length > 0 ? (
              <ul className="sy-qr__chips">
                {tags.map((tag) => (
                  <li key={tag.text}>
                    {tag.href ? (
                      <button
                        type="button"
                        className="sy-qr__chip sy-qr__chip--link"
                        onClick={() => openSource(tag.href)}
                      >
                        {tag.text}
                      </button>
                    ) : (
                      <span className="sy-qr__chip">{tag.text}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="sy-qr__none">None recorded</span>
            )}
          </div>

          {error ? <ErrorPanel error={error} /> : null}

          <div className="sy-qr__actions">
            <Button variant="secondary" size="sm" disabled={isBusy} onClick={startEdit}>
              Edit
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!remove.allowed || isBusy}
              onClick={() => setConfirmRemove(true)}
            >
              Remove
            </Button>
          </div>
          {/* Visible text, not only a tooltip, so everyone learns why Remove is off. */}
          {!remove.allowed ? <p className="sy-qr__note">{remove.reason}</p> : null}
        </>
      )}

      <ConfirmDialog
        open={confirmRemove}
        title="Remove this question?"
        confirmLabel="Remove"
        tone="danger"
        busy={busy === 'remove'}
        onConfirm={doRemove}
        onCancel={() => setConfirmRemove(false)}
      >
        <p>{question.text}</p>
      </ConfirmDialog>
    </Card>
  );
}

/** Form for a PM-written question. Collapsed until the PM asks for it. */
function AddQuestion({ state, reload }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [options, setOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const rule = addRule(questionCount(state));
  const textError = text ? validateQuestionText(text) : null;
  const whyError = validateWhyAsked(why);
  const optionsError = validateOptions(options);
  const cleanOptions = normalizeOptions(options);
  const canSubmit = !validateQuestionText(text) && !whyError && !optionsError && !busy;

  function close() {
    setOpen(false);
    setText('');
    setWhy('');
    setOptions([]);
    setError(null);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await addQuestion(roundId, text.trim(), why.trim(), cleanOptions);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    close();
    await reload();
  }

  if (!open) {
    return (
      <div className="sy-qr__add-row">
        <Button disabled={!rule.allowed} onClick={() => setOpen(true)}>
          Add a question
        </Button>
        {!rule.allowed ? <p className="sy-qr__note">{rule.reason}</p> : null}
      </div>
    );
  }

  return (
    <Card className="sy-qr__add">
      <h3 className="sy-qr__card-title">Add a question</h3>
      <Field
        label="Question text"
        hint={`${text.trim().length} / ${MAX_QUESTION_LENGTH} characters`}
        error={textError}
        required
      >
        <textarea
          className="sy-qr__textarea"
          rows={3}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Field
        label="Why we ask (optional)"
        hint={`${why.trim().length} / ${MAX_WHY_LENGTH} characters`}
        error={whyError}
      >
        <input
          className="sy-qr__input"
          type="text"
          value={why}
          disabled={busy}
          onChange={(e) => setWhy(e.target.value)}
        />
      </Field>
      <AnswerOptionsEditor
        options={options}
        onChange={setOptions}
        disabled={busy}
        error={optionsError}
      />
      {error ? <ErrorPanel error={error} onRetry={submit} /> : null}
      <div className="sy-qr__actions">
        <Button variant="primary" loading={busy} disabled={!canSubmit} onClick={submit}>
          Add question
        </Button>
        <Button disabled={busy} onClick={close}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

/** Regenerate all questions. Asks first because it replaces the current set. */
function Regenerate({ state, reload }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const rule = regenerateRule(state);

  async function run() {
    setBusy(true);
    setError(null);
    const res = await regenerateQuestions(roundId);
    setBusy(false);
    setConfirm(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // The round goes back to the "Writing questions" screen.
    await reload();
  }

  return (
    <div className="sy-qr__regen">
      <div className="sy-qr__regen-text">
        <h3 className="sy-qr__card-title">Not happy with the set?</h3>
        <p className="sy-qr__note">
          {rule.allowed
            ? `Write a new set of questions. ${rule.left} regeneration${rule.left === 1 ? '' : 's'} left.`
            : rule.reason}
        </p>
      </div>
      <Button disabled={!rule.allowed || busy} onClick={() => setConfirm(true)}>
        Regenerate questions
      </Button>
      {error ? <ErrorPanel error={error} onRetry={run} /> : null}
      <ConfirmDialog
        open={confirm}
        title="Regenerate all questions?"
        confirmLabel="Regenerate"
        busy={busy}
        onConfirm={run}
        onCancel={() => setConfirm(false)}
      >
        <p>
          This replaces every question below, including your edits and added questions. It uses one of
          your {rule.left} remaining regenerations.
        </p>
      </ConfirmDialog>
    </div>
  );
}

/**
 * PM reviews the generated questions, invites players, and approves (R-GP-6.7).
 * Shown only to the PM while the round is DRAFT. No answers are involved.
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => (void | Promise<any>)} props.reload refetches the round state
 */
export default function QuestionReviewView({ state, reload, navigate }) {
  const questions = sortByPosition(state && state.questions);
  const roundCloses = state && state.round ? state.round.roundCloses : 'BEFORE_ESTIMATION';
  const closePhrase = roundCloses === 'BEFORE_SPRINT_PLANNING' ? 'before sprint planning' : 'before estimation';

  return (
    <section className="sy-qr" aria-labelledby="sy-qr-title">
      <header className="sy-qr__header">
        <h2 id="sy-qr-title" className="sy-qr__title">
          {`${questions.length || 3} ${questions.length === 1 ? 'question' : 'questions'} ${closePhrase}`}
        </h2>
        <p className="sy-qr__intro">
          Check the questions before the team sees them. Players answer privately, and answers stay hidden
          until the reveal.
        </p>
      </header>

      {shouldShowFallbackNotice(questions) ? (
        <Banner tone="warning" title="Standard questions were used">
          The AI could not write questions for this story, so a standard checklist was used. Edit them or
          add your own to fit the story.
        </Banner>
      ) : null}

      <ol className="sy-qr__list">
        {questions.map((q, index) => (
          <QuestionCard key={q.id} question={q} index={index} state={state} reload={reload} />
        ))}
      </ol>

      <AddQuestion state={state} reload={reload} />
      <Regenerate state={state} reload={reload} />

      <section className="sy-qr__step" aria-labelledby="sy-qr-invite">
        <h2 id="sy-qr-invite" className="sy-qr__step-title">
          Invite players
        </h2>
        <InviteForm state={state} reload={reload} navigate={navigate} />
      </section>

      <section className="sy-qr__step" aria-labelledby="sy-qr-approve">
        <h2 id="sy-qr-approve" className="sy-qr__step-title">
          Approve and open the alignment
        </h2>
        <ApprovePanel state={state} reload={reload} />
      </section>
    </section>
  );
}
