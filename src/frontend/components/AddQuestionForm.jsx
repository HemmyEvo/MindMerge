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
import { MAX_QUESTION_LENGTH, MAX_WHY_LENGTH } from '../constants';
import { addRule, questionCount, validateQuestionText, validateWhyAsked } from '../questionEditHelpers';

/**
 * "Add question" control for the PM review list (R-QW-3.2, R-QW-3.3).
 * Plugged into QuestionReview through its `addQuestionSlot`.
 *
 * Props:
 *   state     {object}   getRoundState result (round id, question count).
 *   onRefresh {function} Reloads the round state after a successful add.
 *
 * At the maximum number of questions the form is replaced by an explanation.
 * Only the round id and the two text fields are sent; identity stays on the server.
 */
const AddQuestionForm = ({ state, onRefresh }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const rule = addRule(questionCount(state));

  if (!rule.allowed) {
    return <HelperMessage>{rule.reason}</HelperMessage>;
  }

  if (!isOpen) {
    return (
      <Inline>
        <Button onClick={() => setIsOpen(true)}>Add a question</Button>
      </Inline>
    );
  }

  const textError = text.length > 0 ? validateQuestionText(text) : null;
  const whyError = validateWhyAsked(why);
  const canSave = !validateQuestionText(text) && !whyError && !isSaving;

  const close = () => {
    setIsOpen(false);
    setText('');
    setWhy('');
    setError(null);
  };

  const save = async () => {
    setIsSaving(true);
    setError(null);
    const payload = { roundId, text: text.trim() };
    // why_asked is optional; leave it out when empty.
    if (why.trim()) payload.why_asked = why.trim();
    const outcome = await callResolver('addQuestion', payload);
    setIsSaving(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    close();
    try {
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    }
  };

  return (
    <Stack space="space.100">
      <Label labelFor="add-question-text">New question</Label>
      <TextArea
        id="add-question-text"
        value={text}
        isDisabled={isSaving}
        onChange={(e) => setText(e.target.value)}
      />
      <HelperMessage>{`${text.trim().length} / ${MAX_QUESTION_LENGTH} characters`}</HelperMessage>
      {textError ? <ErrorMessage>{textError}</ErrorMessage> : null}

      <Label labelFor="add-question-why">Why we ask (optional)</Label>
      <TextArea
        id="add-question-why"
        value={why}
        isDisabled={isSaving}
        onChange={(e) => setWhy(e.target.value)}
      />
      <HelperMessage>{`${why.trim().length} / ${MAX_WHY_LENGTH} characters`}</HelperMessage>
      {whyError ? <ErrorMessage>{whyError}</ErrorMessage> : null}

      {error ? <ErrorPanel error={error} title="Could not add the question" /> : null}

      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={isSaving} isDisabled={!canSave} onClick={save}>
          Add question
        </LoadingButton>
        <Button isDisabled={isSaving} onClick={close}>
          Cancel
        </Button>
      </Inline>
    </Stack>
  );
};

export default AddQuestionForm;
