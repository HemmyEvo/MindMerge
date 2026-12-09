import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  RadioGroup,
  Select,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';
import { MAX_ANSWER_LENGTH } from '../constants';
import {
  CUSTOM_ANSWER_CHOICE,
  CUSTOM_ANSWER_LABEL,
  buildInitialChoices,
  buildInitialDrafts,
  buildInitialTexts,
  buildSubmitPayload,
  changedQuestionIds,
  describeValidation,
  formatRemaining,
  questionOptions,
  seededOptions,
  selectAnswerChoice,
  sortQuestions,
  sourceRefLabel,
  validateAnswers,
} from '../answerFormHelpers';

/**
 * Private answer form (R-RE-5.4).
 *
 * Props contract:
 *   state     {object}   getRoundState result for an OPEN round. We use:
 *                        questions[]   (id, position, text, why_asked, source_refs)
 *                        answers[]     the viewer's OWN saved answers only
 *                                      ({ questionId, playerId, text }); the server
 *                                      never sends anyone else's before reveal.
 *                        viewerRoles[] roles the viewer plays (more than one => chooser)
 *                        players[]     rows with `isYou`, used to map role -> playerId
 *                        round.timerEndsAt
 *   onRefresh {function} Reloads the round state. Once every answer is saved
 *                        the parent sees the viewer as done and shows the Waiting view.
 *
 * This view only ever renders the viewer's own text. Other players' data is
 * never read here.
 */
const AnswerForm = ({ state, onRefresh }) => {
  const questions = sortQuestions(state && state.questions);
  const allRoles = (state && state.viewerRoles) || [];
  // The panel answers as the human role. An 'AI' row (same account, played by an
  // MCP agent through submit_answer) is never offered here (R-MCP-4.1). If the
  // account only holds 'AI', fall back to it so the panel still works.
  const humanRoles = allRoles.filter((r) => r !== 'AI');
  const roles = humanRoles.length > 0 ? humanRoles : allRoles;
  const needsRole = roles.length > 1;

  // The viewer's own player rows, so we can find the player id for a role.
  const myPlayers = ((state && state.players) || []).filter((p) => p.isYou);
  const playerIdForRole = (r) => {
    const match = myPlayers.find((p) => p.role === r);
    return match ? match.playerId : undefined;
  };

  const initialRole = needsRole ? null : roles[0] || null;
  const [role, setRole] = useState(initialRole);

  // Texts being edited vs. texts known to be saved on the server. Scoped to the
  // chosen player row so an AI row's answers never fill the human's form.
  const initialPlayerId = initialRole ? playerIdForRole(initialRole) : undefined;
  const [texts, setTexts] = useState(() => buildInitialTexts(questions, state.answers, initialPlayerId));
  const [savedTexts, setSavedTexts] = useState(() => buildInitialTexts(questions, state.answers, initialPlayerId));
  // Which radio is selected per question ('0'-'2' = a suggested answer,
  // CUSTOM_ANSWER_CHOICE = "Write your own answer"). `texts` always holds the
  // final answer text that will be submitted, whichever choice is selected.
  const initialSeed = initialPlayerId || initialRole || '';
  const [choices, setChoices] = useState(() => buildInitialChoices(questions, texts, initialSeed));
  // Last text typed in each "Write your own answer" box, so switching to a
  // suggested answer and back does not wipe what the player wrote.
  const [drafts, setDrafts] = useState(() => buildInitialDrafts(questions, texts, choices));
  // Per-question status: 'saving' | 'saved' | 'error' (missing = untouched).
  const [statuses, setStatuses] = useState({});
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Tick every second so the countdown stays current. Cleanup stops the timer.
  const timerEndsAt = state && state.round ? state.round.timerEndsAt : null;
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    if (!timerEndsAt) return undefined;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timerEndsAt]);
  const remaining = formatRemaining(timerEndsAt, nowMs);

  // When the viewer picks a different role, load that role's saved answers.
  const chooseRole = (option) => {
    const next = option ? option.value : null;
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
  };

  // A radio was clicked: update the selected choice and the answer text.
  const chooseAnswer = (question, value) => {
    const seed = (role ? playerIdForRole(role) : undefined) || role || '';
    const next = selectAnswerChoice({ texts, choices, drafts, question, value, seed });
    setTexts(next.texts);
    setChoices(next.choices);
  };

  // The player typed in the "Write your own answer" box.
  const typeCustomAnswer = (questionId, value) => {
    setTexts({ ...texts, [questionId]: value });
    setDrafts({ ...drafts, [questionId]: value });
  };

  const validation = validateAnswers(questions, texts);
  const roleMissing = needsRole && !role;
  const helper = roleMissing ? 'Choose the role you are answering as.' : describeValidation(validation);
  const canSubmit = !isSubmitting && !helper;

  const submit = async () => {
    setIsSubmitting(true);
    setError(null);
    const saved = { ...savedTexts };
    const nextStatuses = { ...statuses };
    let failed = false;

    // Send changed answers one at a time so a failure stops cleanly and
    // the server never sees parallel writes for the same player.
    for (const id of changedQuestionIds(questions, texts, savedTexts)) {
      nextStatuses[id] = 'saving';
      setStatuses({ ...nextStatuses });
      try {
        // The resolver requires roundId; identity is never sent (server reads it).
        const payload = buildSubmitPayload({
          roundId: state.round.id,
          questionId: id,
          text: texts[id],
          playerRole: role,
          needsRole,
        });
        const result = await invoke('submitAnswer', payload);
        if (result && result.error) {
          // e.g. FORBIDDEN, INVALID_STATE ("timer ended"), INVALID_INPUT.
          nextStatuses[id] = 'error';
          setError(toDisplayError(result));
          failed = true;
          break;
        }
        saved[id] = texts[id].trim();
        nextStatuses[id] = 'saved';
      } catch (e) {
        nextStatuses[id] = 'error';
        setError(toDisplayError(e));
        failed = true;
        break;
      }
    }

    setSavedTexts(saved);
    setStatuses({ ...nextStatuses });
    setIsSubmitting(false);

    // All saved: reload so the parent switches to the Waiting view.
    if (!failed) {
      try {
        await onRefresh();
      } catch (e) {
        // Answers are saved; "Try again" re-runs submit, which only refreshes.
        setError(toDisplayError(e));
      }
    }
  };

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Heading size="medium">Your answers</Heading>
        {remaining ? <Lozenge appearance={remaining === 'Time is up' ? 'removed' : 'inprogress'}>{remaining}</Lozenge> : null}
      </Inline>
      <Text>Pick the outcome you expect, or write your own. There is no right answer yet. Choices appear in a different order for each person.</Text>

      {needsRole ? (
        <Stack space="space.050">
          <Label labelFor="answering-as">Answering as</Label>
          <Select
            inputId="answering-as"
            placeholder="Choose a role"
            options={roles.map((r) => ({ label: r, value: r }))}
            onChange={chooseRole}
          />
        </Stack>
      ) : null}

      {questions.map((q, index) => {
        const refs = (q.source_refs || []).map(sourceRefLabel).filter(Boolean);
        const length = (texts[q.id] || '').trim().length;
        const status = statuses[q.id];
        const options = seededOptions(q, (role ? playerIdForRole(role) : undefined) || role || '');
        // No suggested answers (older or PM-added question): text box only.
        const showTextBox = options.length === 0 || choices[q.id] === CUSTOM_ANSWER_CHOICE;
        return (
          <Stack key={q.id} space="space.050">
            <Label labelFor={`answer-${q.id}`}>{`${index + 1}. ${q.text}`}</Label>
            {q.why_asked ? <HelperMessage>{`Why we ask: ${q.why_asked}`}</HelperMessage> : null}
            {refs.length > 0 ? <HelperMessage>{`Sources: ${refs.join(', ')}`}</HelperMessage> : null}
            {options.length > 0 ? (
              <RadioGroup
                name={`choice-${q.id}`}
                value={choices[q.id] || ''}
                isDisabled={isSubmitting}
                options={[
                  // The 3 suggested answers, then the "write your own" choice.
                  ...options.map((option, i) => ({ name: `choice-${q.id}`, value: String(i), label: option })),
                  { name: `choice-${q.id}`, value: CUSTOM_ANSWER_CHOICE, label: CUSTOM_ANSWER_LABEL },
                ]}
                onChange={(e) => chooseAnswer(q, e && e.target ? e.target.value : '')}
              />
            ) : null}
            {showTextBox ? (
              <TextArea
                id={`answer-${q.id}`}
                placeholder="Type your answer"
                value={texts[q.id] || ''}
                isDisabled={isSubmitting}
                onChange={(e) => typeCustomAnswer(q.id, e.target.value)}
              />
            ) : null}
            <Inline space="space.100" alignBlock="center">
              {showTextBox ? <Text>{`${length} / ${MAX_ANSWER_LENGTH}`}</Text> : null}
              {status === 'saved' ? <Lozenge appearance="success">Saved</Lozenge> : null}
              {status === 'saving' ? <Lozenge appearance="inprogress">Saving</Lozenge> : null}
              {status === 'error' ? <Lozenge appearance="removed">Not saved</Lozenge> : null}
            </Inline>
          </Stack>
        );
      })}

      {error ? (
        <ErrorPanel
          error={error}
          title="Could not save your answers"
          onRetry={submit}
          isRetrying={isSubmitting}
        />
      ) : null}

      {helper ? <HelperMessage>{helper}</HelperMessage> : null}

      <Inline space="space.100">
        <Button appearance="primary" isDisabled={!canSubmit} onClick={submit}>
          {isSubmitting ? 'Submitting...' : 'Submit answers'}
        </Button>
      </Inline>
    </Stack>
  );
};

export default AnswerForm;
