import React, { useEffect, useState } from 'react';
import {
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  Lozenge,
  RadioGroup,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import { MAX_ANSWER_LENGTH } from '../constants';
import {
  CUSTOM_CHOICE,
  EMPTY_EXAMPLE,
  EXAMPLE_LIMITS,
  answerOptions,
  buildDecisions,
  canAddExample,
  counterText,
  examplesFor,
  initialForm,
  isExampleChanged,
  originLabel,
  resolutionControls,
  showTemplateNotice,
  sortQuestions,
  validateDecisions,
  validateExampleDraft,
  validationMessage,
} from '../resolutionHelpers';

/** Reads the value from a UI Kit change event (`e.target.value`) or a plain value. */
const valueOf = (e) => (e && e.target ? e.target.value : e);

/** Three read-only lines: Given / When / Then. */
const ExampleText = ({ example }) => (
  <Stack space="space.050">
    <Text>{`Given ${example.given}`}</Text>
    <Text>{`When ${example.when}`}</Text>
    <Text>{`Then ${example.then}`}</Text>
  </Stack>
);

/**
 * Three Textfields for Given / When / Then with a character counter each.
 * Shared by "edit an example" and "add an example". `idPrefix` keeps the
 * Label/Textfield pairs unique on the page (accessible names).
 */
const ExampleFields = ({ idPrefix, draft, onChange, isDisabled }) => (
  <Stack space="space.100">
    {[
      ['given', 'Given'],
      ['when', 'When'],
      ['then', 'Then'],
    ].map(([key, label]) => (
      <Stack key={key} space="space.050">
        <Label labelFor={`${idPrefix}-${key}`}>{label}</Label>
        <Textfield
          id={`${idPrefix}-${key}`}
          value={draft[key]}
          isDisabled={isDisabled}
          onChange={(e) => onChange({ ...draft, [key]: valueOf(e) })}
        />
        <HelperMessage>{counterText(draft[key], EXAMPLE_LIMITS[key])}</HelperMessage>
      </Stack>
    ))}
  </Stack>
);

/**
 * One example: read-only text with its origin Lozenge. For the PM (when
 * `editable`) it also has Edit / Remove, and Edit opens the three Textfields
 * with Save / Cancel (R-CE-4.6).
 *
 * `mutate(name, payload)` is owned by the parent: it calls the resolver, keeps
 * the parent's fresh examples list, and returns { ok, error }.
 */
const ExampleItem = ({ example, editable, busy, mutate }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ given: example.given, when: example.when, then: example.then });
  const [error, setError] = useState(null);
  const origin = originLabel(example.origin);

  const save = async () => {
    const check = validateExampleDraft(draft);
    if (!check.valid) {
      setError({ code: 'INVALID_INPUT', message: 'Check your input', details: check.errors });
      return;
    }
    // Nothing changed: close the editor without calling the server.
    if (!isExampleChanged(example, draft)) {
      setEditing(false);
      return;
    }
    setError(null);
    // The server wants the CURRENT id. Ids shift after a remove, but the parent
    // always hands us the fresh list, so `example.id` is up to date here.
    const outcome = await mutate('updateExample', {
      exampleId: example.id,
      given: draft.given,
      when: draft.when,
      then: draft.then,
    });
    if (!outcome.ok) setError(outcome.error);
    // On success the parent re-renders this row with fresh data (new key), so
    // there is no state left to reset here.
  };

  const remove = async () => {
    setError(null);
    const outcome = await mutate('removeExample', { exampleId: example.id });
    if (!outcome.ok) setError(outcome.error);
  };

  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={origin.appearance}>{origin.text}</Lozenge>
      </Inline>

      {editing ? (
        <Stack space="space.100">
          <ExampleFields idPrefix={`edit-${example.id}`} draft={draft} onChange={setDraft} isDisabled={busy} />
          <Inline space="space.100" alignBlock="center">
            <Button appearance="primary" isDisabled={busy} onClick={save}>
              Save example
            </Button>
            <Button
              isDisabled={busy}
              onClick={() => {
                setEditing(false);
                setError(null);
                setDraft({ given: example.given, when: example.when, then: example.then });
              }}
            >
              Cancel
            </Button>
          </Inline>
        </Stack>
      ) : (
        <ExampleText example={example} />
      )}

      {editable && !editing ? (
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={busy} onClick={() => setEditing(true)}>
            Edit example
          </Button>
          <Button appearance="danger" isDisabled={busy} onClick={remove}>
            Remove example
          </Button>
        </Inline>
      ) : null}

      {error ? <ErrorPanel error={error} title="Could not change this example" /> : null}
    </Stack>
  );
};

/** "Add example" for one question: a button that opens the three Textfields. */
const AddExample = ({ question, busy, mutate }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...EMPTY_EXAMPLE });
  const [error, setError] = useState(null);

  const add = async () => {
    const check = validateExampleDraft(draft);
    if (!check.valid) {
      setError({ code: 'INVALID_INPUT', message: 'Check your input', details: check.errors });
      return;
    }
    setError(null);
    const outcome = await mutate('addExample', {
      questionId: question.id,
      given: draft.given,
      when: draft.when,
      then: draft.then,
    });
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setDraft({ ...EMPTY_EXAMPLE });
    setOpen(false);
  };

  if (!open) {
    return (
      <Button isDisabled={busy} onClick={() => setOpen(true)}>
        {`Add example to question ${question.position}`}
      </Button>
    );
  }
  return (
    <Stack space="space.100">
      <Text weight="bold">{`New example for question ${question.position}`}</Text>
      <ExampleFields idPrefix={`add-${question.id}`} draft={draft} onChange={setDraft} isDisabled={busy} />
      <Inline space="space.100" alignBlock="center">
        <LoadingButton appearance="primary" isLoading={busy} onClick={add}>
          Add example
        </LoadingButton>
        <Button
          isDisabled={busy}
          onClick={() => {
            setOpen(false);
            setError(null);
            setDraft({ ...EMPTY_EXAMPLE });
          }}
        >
          Cancel
        </Button>
      </Inline>
      {error ? <ErrorPanel error={error} title="Could not add the example" /> : null}
    </Stack>
  );
};

/**
 * Resolution screen for a RESOLVING round (R-CE-4.2, R-CE-4.6, R-CE-4.7).
 *
 * Props:
 *   state        {object}   getRoundState result. Reads `round`, `questions`,
 *                           `answers` (all players' answers, only present after
 *                           the reveal), `players` (roles), `decisions` (PM
 *                           only, to pre-fill), `examples`, `drafting`, `isPm`.
 *   onRefresh    {function} Reloads the round state (rejects with a display
 *                           error on failure).
 *   approveSlot  {node|function} Optional. The "Approve and save to Jira" button
 *                           and its confirmation Modal. A function is called
 *                           with `{ examples }` (the live list).
 *
 * Roles: the PM sees the decision form and the example editor. Everybody else
 * gets a read-only list; the server rejects every resolution call from anyone
 * but the PM, so hiding the buttons is only about clarity, not security.
 * Identity is never sent: the server reads it from the Forge context.
 */
const ResolutionView = ({ state, onRefresh, approveSlot = null }) => {
  const roundId = state && state.round ? state.round.id : undefined;
  const questions = sortQuestions(state && state.questions);
  const controls = resolutionControls(state);

  // Decision form values, pre-filled once from the PM's saved decisions.
  const [form, setForm] = useState(() => initialForm(state));
  const [attempted, setAttempted] = useState(false); // show client validation only after a click
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // The examples we show. Every example call returns the fresh list (ids shift
  // after a remove), so we keep it locally and re-sync when a reload brings a
  // new list from the server.
  const [examples, setExamples] = useState((state && state.examples) || []);
  useEffect(() => {
    setExamples((state && state.examples) || []);
  }, [state && state.examples]);
  const [busy, setBusy] = useState(false); // one example call at a time

  const [refreshError, setRefreshError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  /** Reloads the state; shows an error instead of throwing. */
  const refresh = async () => {
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      await onRefresh();
    } catch (e) {
      setRefreshError(toDisplayError(e));
    }
    setIsRefreshing(false);
  };

  /** Validates, saves the decisions, and reloads so the drafting state shows. */
  const saveDecisions = async () => {
    setAttempted(true);
    const validation = validateDecisions(questions, form);
    if (!validation.valid) return;
    setIsSaving(true);
    setSaveError(null);
    const outcome = await callResolver('saveDecisions', {
      roundId,
      decisions: buildDecisions(questions, form),
    });
    if (!outcome.ok) {
      setSaveError(outcome.error);
      setIsSaving(false);
      return;
    }
    try {
      await onRefresh();
    } catch (e) {
      setSaveError(toDisplayError(e));
    }
    setIsSaving(false);
  };

  /**
   * Runs one example call (update / add / remove) and keeps the fresh list.
   * Always uses the returned `examples`: after a remove the ids of the other
   * examples change, so the old list must never be reused.
   */
  const mutate = async (name, payload) => {
    setBusy(true);
    const outcome = await callResolver(name, { roundId, ...payload });
    setBusy(false);
    if (!outcome.ok) return { ok: false, error: outcome.error };
    if (outcome.result && Array.isArray(outcome.result.examples)) {
      setExamples(outcome.result.examples);
    } else {
      // Unexpected shape: fall back to a full reload instead of guessing.
      await refresh();
    }
    return { ok: true };
  };

  if (!state || !state.round) return <Text>Resolution is not available yet.</Text>;

  const validation = validateDecisions(questions, form);
  const decisionHint = attempted ? validationMessage(validation) : '';
  const showSpinner = controls.spinner;
  const hasExamples = examples.length > 0;

  return (
    <Stack space="space.200">
      <Heading size="medium">Resolution</Heading>

      {/* Decisions (PM only): pick an answer or write your own per question. */}
      {controls.decisionForm ? (
        <Stack space="space.200">
          <Text>
            For each question, pick the answer the team agreed on, or write the agreed behaviour in your own words.
          </Text>

          {questions.map((q) => {
            const entry = form[q.id] || { choice: '', customText: '' };
            return (
              <Stack key={q.id} space="space.100">
                <Heading size="small">{`${q.position}. ${q.text}`}</Heading>
                <RadioGroup
                  name={`decision-${q.id}`}
                  options={answerOptions(state, q.id)}
                  value={entry.choice}
                  isDisabled={isSaving}
                  onChange={(e) => setForm({ ...form, [q.id]: { ...entry, choice: valueOf(e) } })}
                />
                {entry.choice === CUSTOM_CHOICE ? (
                  <Stack space="space.050">
                    <Label labelFor={`own-${q.id}`}>{`Agreed behaviour for question ${q.position}, in your own words`}</Label>
                    <TextArea
                      id={`own-${q.id}`}
                      value={entry.customText}
                      isDisabled={isSaving}
                      onChange={(e) => setForm({ ...form, [q.id]: { ...entry, customText: valueOf(e) } })}
                    />
                    <HelperMessage>{counterText(entry.customText, MAX_ANSWER_LENGTH)}</HelperMessage>
                  </Stack>
                ) : null}
              </Stack>
            );
          })}

          {decisionHint ? (
            <SectionMessage appearance="warning" title="Finish your decisions">
              <Text>{decisionHint}</Text>
            </SectionMessage>
          ) : null}
          {hasExamples ? (
            <HelperMessage>Saving again drafts new examples and replaces the current ones, including your edits.</HelperMessage>
          ) : null}
          {saveError ? <ErrorPanel error={saveError} title="Could not save your decisions" /> : null}

          <Inline space="space.100" alignBlock="center" shouldWrap>
            <LoadingButton appearance="primary" isLoading={isSaving} isDisabled={showSpinner} onClick={saveDecisions}>
              Save decisions and draft examples
            </LoadingButton>
          </Inline>
        </Stack>
      ) : null}

      {/* Drafting state (R-CE-4.3 to R-CE-4.5). */}
      {showSpinner ? (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Spinner label="Drafting examples" />
            <Text>Drafting examples...</Text>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <LoadingButton isLoading={isRefreshing} onClick={refresh}>
              Refresh
            </LoadingButton>
          </Inline>
        </Stack>
      ) : null}
      {controls.tryAgain ? (
        <SectionMessage appearance="warning" title="Drafting could not start">
          <Stack space="space.100">
            <Text>Your decisions are saved, but the drafting job could not be queued.</Text>
            <Inline space="space.100" alignBlock="center">
              <LoadingButton appearance="primary" isLoading={isSaving} onClick={saveDecisions}>
                Try again
              </LoadingButton>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
      {refreshError ? <ErrorPanel error={refreshError} title="Could not refresh" onRetry={refresh} /> : null}
      {controls.mode === 'READY' && showTemplateNotice(state) ? (
        <SectionMessage appearance="warning" title="AI drafting was unavailable">
          <Text>
            These examples come from a standard template, not from AI. Review and edit them before approving.
          </Text>
        </SectionMessage>
      ) : null}

      {/* Non-PM players wait for the PM. */}
      {!state.isPm && !hasExamples && !showSpinner ? (
        <Text>The PM is choosing the agreed behaviour. Examples will appear here once they are drafted.</Text>
      ) : null}

      {/* Examples (R-CE-4.6): editable for the PM, read-only for others. */}
      {hasExamples || controls.examplesEditable ? (
        <Stack space="space.200">
          <Heading size="medium">Examples</Heading>
          {questions.map((q) => {
            const list = examplesFor(examples, q.id);
            // Questions without examples only matter to the PM (to add one).
            if (list.length === 0 && !controls.examplesEditable) return null;
            return (
              <Stack key={q.id} space="space.100">
                <Heading size="small">{`${q.position}. ${q.text}`}</Heading>
                {list.length === 0 ? <Text>No examples for this question yet.</Text> : null}
                {list.map((example) => (
                  // Content in the key: ids shift after a remove, so a row must
                  // never keep editor state that belonged to a different example.
                  <ExampleItem
                    key={`${example.id}|${example.given}|${example.when}|${example.then}`}
                    example={example}
                    editable={controls.examplesEditable}
                    busy={busy}
                    mutate={mutate}
                  />
                ))}
                {controls.examplesEditable && canAddExample(examples) ? (
                  <AddExample question={q} busy={busy} mutate={mutate} />
                ) : null}
              </Stack>
            );
          })}
        </Stack>
      ) : null}

      {/* Approve button + confirmation Modal (task 6.4). A function slot receives
          the LIVE examples list, which changes locally before any reload. */}
      {typeof approveSlot === 'function' ? approveSlot({ examples }) : approveSlot}
    </Stack>
  );
};

export default ResolutionView;
