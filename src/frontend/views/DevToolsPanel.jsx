import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Button,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';

/**
 * Dev tools for simulated teammates (R-RE-7.2, 7.3, 7.5, 7.7, 7.12).
 *
 * The parent (index.jsx) renders this ONLY when `state.devTools === true`
 * (the server decided: gate on, viewer is the PM, LIVE round) and the round
 * is DRAFT or OPEN. The dev resolvers re-check everything on the server, so
 * hiding the panel is a convenience, not the protection.
 *
 * Props contract:
 *   state     {object}   getRoundState result. Uses `state.round.status`,
 *                        `state.questions` and `state.players` (role and
 *                        `simulated` flag only).
 *   onRefresh {function} Reloads the round state after each success.
 *
 * Privacy: the resolvers return counts only ({ written, remainingPlayers }).
 * The only answer text this panel ever holds is what the PM types into the
 * "Write answer" box. Nothing is read back from the server.
 */
const DevToolsPanel = ({ state, onRefresh }) => {
  const status = state && state.round ? state.round.status : null;
  const isOpen = status === 'OPEN';
  const questions = (state && state.questions) || [];
  const simulatedRoles = ((state && state.players) || [])
    .filter((p) => p.simulated)
    .map((p) => p.role);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [role, setRole] = useState(null);
  const [questionId, setQuestionId] = useState(null);
  const [text, setText] = useState('');

  // One place to call a dev resolver, show counts or an error, and refresh.
  const run = async (resolverName, payload, onSuccess) => {
    setBusy(true);
    setError(null);
    try {
      const response = await invoke(resolverName, payload);
      if (response && response.error) {
        setError(toDisplayError(response));
        return;
      }
      setResult(response && typeof response.written === 'number' ? response : null);
      if (onSuccess) onSuccess();
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    } finally {
      setBusy(false); // never leave the buttons stuck disabled
    }
  };

  const canWrite = isOpen && !busy && role && questionId && text.trim().length > 0;

  return (
    <SectionMessage appearance="warning" title="Dev tools (not visible in production)">
      <Stack space="space.150">
        <Text>Simulated teammates (simulated) let you test an alignment alone.</Text>

        <Inline space="space.100">
          <Button isDisabled={busy} onClick={() => run('devAddSimulatedPlayers', {})}>
            Add simulated teammates
          </Button>
          <Button isDisabled={busy || !isOpen} onClick={() => run('devSimulateAnswers', {})}>
            Simulate teammate answers
          </Button>
        </Inline>

        <Stack space="space.050">
          <Label labelFor="dev-answer-as">Answer as</Label>
          <Select
            inputId="dev-answer-as"
            placeholder="Choose a simulated player"
            options={simulatedRoles.map((r) => ({ label: `${r} (simulated)`, value: r }))}
            onChange={(option) => setRole(option ? option.value : null)}
          />
          <Label labelFor="dev-question">Question</Label>
          <Select
            inputId="dev-question"
            placeholder="Choose a question"
            options={questions.map((q, i) => ({ label: `${i + 1}. ${q.text}`, value: q.id }))}
            onChange={(option) => setQuestionId(option ? option.value : null)}
          />
          <Label labelFor="dev-answer-text">Custom answer</Label>
          <TextArea
            id="dev-answer-text"
            value={text}
            isDisabled={busy}
            onChange={(e) => setText(e.target.value)}
          />
          <Inline>
            <Button
              isDisabled={!canWrite}
              onClick={() => run('devAnswerAs', { role, questionId, text }, () => setText(''))}
            >
              Write answer
            </Button>
          </Inline>
        </Stack>

        {result ? (
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance="success">{`${result.written} written`}</Lozenge>
            <Text>{`${result.remainingPlayers} player(s) still to finish`}</Text>
          </Inline>
        ) : null}

        {error ? <ErrorPanel error={error} /> : null}
      </Stack>
    </SectionMessage>
  );
};

export default DevToolsPanel;
