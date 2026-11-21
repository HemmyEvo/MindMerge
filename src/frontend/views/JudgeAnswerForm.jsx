import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Button, Heading, HelperMessage, Inline, Label, LoadingButton, Stack, Text, TextArea } from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';
import { sortQuestions } from '../answerFormHelpers';
import { buildAnswersPayload, isReadyToSubmit, selectPick, setCustomText } from '../judgeAnswerHelpers';

/**
 * Judge Mode answer view: quick-pick buttons plus optional free text.
 *
 * Props:
 *   state     getJudgeRoundState result: questions[], round, and judgePicks
 *             ({ [questionId]: [{ pickKey, label }] }, labels only).
 *   onRefresh reloads the round state after the answers are saved.
 *
 * All four answers are sent in one call. The simulated teammates already
 * answered, and nothing is shown until the round is revealed.
 */
const JudgeAnswerForm = ({ state, onRefresh }) => {
  const questions = sortQuestions(state && state.questions);
  const picks = (state && state.judgePicks) || {};
  // { [questionId]: { pickKey, text } }
  const [choices, setChoices] = useState({});
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSubmit = !isSubmitting && isReadyToSubmit(choices, questions);

  const submit = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      // Identity is never sent; the server reads it from the request context.
      const result = await invoke('submitJudgeAnswers', {
        roundId: state.round.id,
        answers: buildAnswersPayload(choices),
      });
      if (result && result.error) {
        setError(toDisplayError(result));
      } else {
        await onRefresh();
      }
    } catch (e) {
      setError(toDisplayError(e));
    }
    setIsSubmitting(false);
  };

  return (
    <Stack space="space.200">
      <Heading size="medium">Your answers</Heading>
      <Text>Pick an answer for each question, or write your own.</Text>

      {questions.map((q, index) => {
        const choice = choices[q.id] || {};
        return (
          <Stack key={q.id} space="space.050">
            <Label labelFor={`judge-answer-${q.id}`}>{`${index + 1}. ${q.text}`}</Label>
            <Inline space="space.100" shouldWrap>
              {(picks[q.id] || []).map((p) => (
                <Button
                  key={p.pickKey}
                  appearance={choice.pickKey === p.pickKey ? 'primary' : 'default'}
                  isDisabled={isSubmitting}
                  onClick={() => setChoices(selectPick(choices, q.id, p.pickKey))}
                >
                  {p.label}
                </Button>
              ))}
            </Inline>
            <TextArea
              id={`judge-answer-${q.id}`}
              placeholder="Or write your own answer"
              value={choice.text || ''}
              isDisabled={isSubmitting}
              onChange={(e) => setChoices(setCustomText(choices, q.id, e.target.value))}
            />
          </Stack>
        );
      })}

      {error ? (
        <ErrorPanel error={error} title="Could not save your answers" onRetry={submit} isRetrying={isSubmitting} />
      ) : null}

      {!canSubmit && !isSubmitting ? <HelperMessage>Answer every question to continue.</HelperMessage> : null}

      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={isSubmitting} isDisabled={!canSubmit} onClick={submit}>
          Submit my answers
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export default JudgeAnswerForm;
