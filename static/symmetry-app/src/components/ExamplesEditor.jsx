import { useState } from 'react';
import '../styles/ExamplesEditor.css';
import {
  EMPTY_EXAMPLE,
  EXAMPLE_LIMITS,
  canAddExample,
  counterText,
  examplesFor,
  isExampleChanged,
  originLabel,
  sortQuestionsForResolution,
  validateExampleDraft,
} from '../shared/helpers';
import { addExample, removeExample, updateExample } from '../api/resolvers';
import Button from './Button';
import Card from './Card';
import Chip from './Chip';
import ConfirmDialog from './ConfirmDialog';
import ErrorPanel from './ErrorPanel';
import Field from './Field';

// The three parts of an example, in reading order.
const PARTS = [
  { key: 'given', label: 'Given', hint: 'The starting situation.' },
  { key: 'when', label: 'When', hint: 'The action or event.' },
  { key: 'then', label: 'Then', hint: 'The expected result.' },
];

// Maps originLabel().appearance (from the UI Kit era) to a Chip tone.
const ORIGIN_TONES = { success: 'success', new: 'discovery', moved: 'info' };

/** Three labelled textareas with counters. Used by the edit and add forms. */
function GivenWhenThen({ idPrefix, draft, onChange, disabled, showErrors }) {
  const { errors } = validateExampleDraft(draft);
  return (
    <div className="sy-examples__fields">
      {PARTS.map((part, index) => {
        // validateExampleDraft messages start with the part label ("Given cannot...").
        const error = showErrors ? errors.find((e) => e.startsWith(part.label)) : undefined;
        return (
          <Field key={part.key} label={part.label} hint={part.hint} error={error}>
            <textarea
              className="sy-examples__textarea"
              rows={index === 2 ? 3 : 2}
              value={draft[part.key]}
              disabled={disabled}
              name={`${idPrefix}-${part.key}`}
              onChange={(event) => onChange(part.key, event.target.value)}
            />
          </Field>
        );
      })}
      <p className="sy-examples__counters" aria-hidden="true">
        {PARTS.map((part) => (
          <span key={part.key}>
            {part.label}: {counterText(draft[part.key], EXAMPLE_LIMITS[part.key])}
          </span>
        ))}
      </p>
    </div>
  );
}

/** Origin chip, shown only when the server sent an origin. */
function OriginChip({ origin }) {
  if (!origin) return null;
  const label = originLabel(origin);
  return <Chip tone={ORIGIN_TONES[label.appearance] || 'neutral'}>{label.text}</Chip>;
}

/** One saved example the PM can edit. */
function ExampleRow({ example, number, busy, onSave, onAskRemove }) {
  const [draft, setDraft] = useState({ given: example.given, when: example.when, then: example.then });
  const [showErrors, setShowErrors] = useState(false);
  const changed = isExampleChanged(example, draft);

  function handleSave() {
    if (!validateExampleDraft(draft).valid) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    onSave(example.id, draft);
  }

  return (
    <li className="sy-examples__item">
      <div className="sy-examples__item-head">
        <span className="sy-examples__number">Example {number}</span>
        <OriginChip origin={example.origin} />
      </div>
      <GivenWhenThen
        idPrefix={`example-${example.id}`}
        draft={draft}
        disabled={busy}
        showErrors={showErrors}
        onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))}
      />
      <div className="sy-examples__actions">
        <Button variant="primary" size="sm" disabled={busy || !changed} onClick={handleSave}>
          Save changes
        </Button>
        <Button variant="subtle" size="sm" disabled={busy} onClick={() => onAskRemove(example)}>
          Remove
        </Button>
      </div>
    </li>
  );
}

/** One saved example, read only. */
function ReadOnlyRow({ example, number }) {
  return (
    <li className="sy-examples__item sy-examples__item--readonly">
      <div className="sy-examples__item-head">
        <span className="sy-examples__number">Example {number}</span>
        <OriginChip origin={example.origin} />
      </div>
      <dl className="sy-examples__gwt">
        {PARTS.map((part) => (
          <div key={part.key} className="sy-examples__gwt-row">
            <dt className="sy-examples__gwt-term">{part.label}</dt>
            <dd className="sy-examples__gwt-text">{example[part.key]}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/** "Add example" form for one question. */
function AddForm({ questionId, disabled, onAdd }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...EMPTY_EXAMPLE });
  const [showErrors, setShowErrors] = useState(false);

  function close() {
    setOpen(false);
    setShowErrors(false);
    setDraft({ ...EMPTY_EXAMPLE });
  }

  async function handleAdd() {
    if (!validateExampleDraft(draft).valid) {
      setShowErrors(true);
      return;
    }
    // Close and clear the form only when the server accepted the example.
    if (await onAdd(questionId, draft)) close();
  }

  if (!open) {
    return (
      <div className="sy-examples__actions">
        <Button variant="secondary" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
          Add example
        </Button>
      </div>
    );
  }

  return (
    <div className="sy-examples__add">
      <h4 className="sy-examples__add-title">New example</h4>
      <GivenWhenThen
        idPrefix={`new-${questionId}`}
        draft={draft}
        disabled={disabled}
        showErrors={showErrors}
        onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))}
      />
      <div className="sy-examples__actions">
        <Button variant="primary" size="sm" disabled={disabled} onClick={handleAdd}>
          Add example
        </Button>
        <Button variant="subtle" size="sm" disabled={disabled} onClick={close}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// The server trims too; sending trimmed text keeps the "changed" check honest.
function trimmed(draft) {
  return { given: draft.given.trim(), when: draft.when.trim(), then: draft.then.trim() };
}

/**
 * Examples grouped by question, editable by the PM and read only for others
 * (R-GP-11.4, R-GP-11.7).
 *
 * Props:
 *  - state: round state from getRoundState. Uses state.round.id and
 *    state.questions ([{ id, text, position }]).
 *  - examples: [{ id, questionId, given, when, then, origin }] (state.examples).
 *  - readOnly: true shows plain text only, with no buttons.
 *  - reload: () => void | Promise. Called after every successful write so the
 *    parent refetches the round state.
 *
 * The server is the source of truth: the editor never changes the list itself.
 * It calls the resolver, then `reload`, then the new `examples` prop arrives.
 */
export default function ExamplesEditor({ state, examples, readOnly = false, reload }) {
  const roundId = state && state.round ? state.round.id : undefined;
  const list = Array.isArray(examples) ? examples : [];
  const questions = sortQuestionsForResolution((state && state.questions) || []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [pendingRemove, setPendingRemove] = useState(null);
  // Bumped after a successful write so every row restarts from server values.
  const [version, setVersion] = useState(0);

  // Runs one resolver call, then reloads. Returns true on success.
  async function run(call) {
    setBusy(true);
    setError(null);
    const response = await call();
    if (!response || response.ok === false) {
      setError(response ? response.error : { code: 'UNKNOWN' });
      setBusy(false);
      return false;
    }
    setVersion((v) => v + 1);
    if (typeof reload === 'function') await reload();
    setBusy(false);
    return true;
  }

  const handleSave = (exampleId, draft) => run(() => updateExample(roundId, exampleId, trimmed(draft)));
  const handleAdd = (questionId, draft) => run(() => addExample(roundId, questionId, trimmed(draft)));

  async function confirmRemove() {
    const target = pendingRemove;
    if (!target) return;
    await run(() => removeExample(roundId, target.id));
    setPendingRemove(null);
  }

  if (list.length === 0 && readOnly) {
    return <p className="sy-examples__empty">No examples have been drafted yet.</p>;
  }

  const atLimit = !canAddExample(list);
  const known = new Set(questions.map((q) => q.id));
  // Examples whose question is missing from state must still be visible.
  const orphans = list.filter((e) => !known.has(e.questionId));
  const groups = questions.map((q, index) => ({
    id: q.id,
    title: q.text || `Question ${index + 1}`,
    items: examplesFor(list, q.id),
    canAdd: true,
  }));
  if (orphans.length > 0) {
    groups.push({ id: '__other__', title: 'Other examples', items: orphans, canAdd: false });
  }

  return (
    <div className="sy-examples">
      {error ? <ErrorPanel error={error} /> : null}
      {!readOnly && atLimit ? (
        <p className="sy-examples__limit" role="status">
          This alignment has the maximum number of examples. Remove one to add another.
        </p>
      ) : null}

      {groups.map((group) => (
        <Card key={group.id} as="section" className="sy-examples__group" aria-label={group.title}>
          <h3 className="sy-examples__question">{group.title}</h3>
          {group.items.length === 0 ? (
            <p className="sy-examples__empty">No examples for this question yet.</p>
          ) : (
            <ol className="sy-examples__list">
              {group.items.map((example, index) =>
                readOnly ? (
                  <ReadOnlyRow key={example.id} example={example} number={index + 1} />
                ) : (
                  <ExampleRow
                    key={`${example.id}-${version}`}
                    example={example}
                    number={index + 1}
                    busy={busy}
                    onSave={handleSave}
                    onAskRemove={setPendingRemove}
                  />
                ),
              )}
            </ol>
          )}
          {!readOnly && group.canAdd ? (
            <AddForm questionId={group.id} disabled={busy || atLimit} onAdd={handleAdd} />
          ) : null}
        </Card>
      ))}

      {!readOnly ? (
        <ConfirmDialog
          open={Boolean(pendingRemove)}
          title="Remove this example?"
          confirmLabel="Remove"
          tone="danger"
          busy={busy}
          onConfirm={confirmRemove}
          onCancel={() => setPendingRemove(null)}
        >
          <p>This example is deleted from the alignment. You can add a new one afterwards.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
