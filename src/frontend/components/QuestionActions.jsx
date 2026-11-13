import React, { useState } from 'react';
import {
  Button,
  ErrorMessage,
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  Stack,
  TextArea,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import { MAX_QUESTION_LENGTH } from '../constants';
import { questionCount, removeRule, validateQuestionText } from '../questionEditHelpers';

/**
 * Edit and Remove controls for ONE question on the PM review list
 * (R-QW-3.2, R-QW-3.3). Plugged into QuestionReview through its
 * `renderQuestionActions(question)` slot.
 *
 * Props:
 *   question  {object}   One item of `state.questions` ({ id, text, ... }).
 *   state     {object}   getRoundState result (round id, question count).
 *   onRefresh {function} Reloads the round state after a successful change.
 *
 * Only the question id, the round id and the new text are sent. Who is
 * calling is decided by the server, never by this payload.
 */
const QuestionActions = ({ question, state, onRefresh }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(question.text);
  // Which call is running: 'save' | 'remove' | null. Drives LoadingButton.
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const remove = removeRule(questionCount(state));

  // Fast feedback only; the server validates again.
  const validation = validateQuestionText(draft);
  const unchanged = draft.trim() === (question.text || '').trim();
  const isBusy = busy !== null;

  const startEdit = () => {
    setDraft(question.text);
    setError(null);
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setIsEditing(false);
    setError(null);
  };

  // Runs a resolver, then refreshes. Failures stay on screen with ErrorPanel.
  const run = async (kind, resolverName, payload, onSuccess) => {
    setBusy(kind);
    setError(null);
    const outcome = await callResolver(resolverName, { roundId, questionId: question.id, ...payload });
    setBusy(null);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    if (onSuccess) onSuccess();
    try {
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    }
  };

  const save = () => run('save', 'updateQuestion', { text: draft.trim() }, () => setIsEditing(false));
  const removeQuestion = () => run('remove', 'removeQuestion', {});

  if (isEditing) {
    return (
      <Stack space="space.100">
        <Label labelFor={`edit-question-${question.id}`}>Edit question text</Label>
        <TextArea
          id={`edit-question-${question.id}`}
          value={draft}
          isDisabled={isBusy}
          onChange={(e) => setDraft(e.target.value)}
        />
        <HelperMessage>{`${draft.trim().length} / ${MAX_QUESTION_LENGTH} characters`}</HelperMessage>
        {validation ? <ErrorMessage>{validation}</ErrorMessage> : null}
        {error ? <ErrorPanel error={error} title="Could not save the question" /> : null}
        <Inline space="space.100">
          <LoadingButton
            appearance="primary"
            isLoading={busy === 'save'}
            isDisabled={Boolean(validation) || unchanged || isBusy}
            onClick={save}
          >
            Save
          </LoadingButton>
          <Button isDisabled={isBusy} onClick={cancelEdit}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    );
  }

  return (
    <Stack space="space.100">
      <Inline space="space.100">
        <Button isDisabled={isBusy} onClick={startEdit}>
          Edit
        </Button>
        <LoadingButton
          appearance="danger"
          isLoading={busy === 'remove'}
          isDisabled={!remove.allowed || isBusy}
          onClick={removeQuestion}
        >
          Remove
        </LoadingButton>
      </Inline>
      {/* Visible text (not only a tooltip) so keyboard and screen reader users learn why. */}
      {!remove.allowed ? <HelperMessage>{remove.reason}</HelperMessage> : null}
      {error ? <ErrorPanel error={error} title="Could not update the question" /> : null}
    </Stack>
  );
};

export default QuestionActions;
