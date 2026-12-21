import React, { useState } from 'react';
import {
  Button,
  HelperMessage,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import {
  approveDisabledReason,
  confirmationLines,
  isJudgeRound,
  lastSaveFailed,
  showApproveControl,
  summaryText,
} from '../approveExamplesHelpers';

/**
 * "Approve and save to Jira" control for the PM resolution screen
 * (R-CE-5.2, R-CE-5.5, R-CE-5.7). Plugged into ResolutionView through its
 * `approveSlot`.
 *
 * Flow:
 *   1. The button opens a confirmation Modal (nothing is written yet).
 *   2. "Approve" calls `approveExamples` with the round id ONLY. The PM's
 *      identity is read on the server from the Forge context; the server also
 *      re-checks PM, status, examples and Jira edit permission (it stays
 *      authoritative, the checks here are only fast feedback).
 *   3. On failure the Modal STAYS OPEN and shows the safe server message plus
 *      any `details` (e.g. invalid examples). The footer button becomes
 *      "Try again". The round stays RESOLVING on the server (R-CE-5.5).
 *   4. On success the Modal closes and `onRefresh` reloads the state: the
 *      round is now DONE, so ResolutionView is replaced and this control goes.
 *
 * If a previous attempt failed and the panel was reloaded, `round.writeBack`
 * (PM only) is FAILED and a persistent warning explains it.
 *
 * Props:
 *   state     {object}   getRoundState result (round, isPm, drafting).
 *   examples  {Array}    The LIVE examples list from ResolutionView (it changes
 *                        locally on edit/add/remove before any reload).
 *   onRefresh {function} Reloads the round state (rejects with a display error).
 */
const ApproveExamplesControl = ({ state, examples, onRefresh }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);

  // Hooks above run on every render; only then do we decide to render nothing.
  if (!showApproveControl(state)) return null;

  const roundId = state.round.id;
  const judge = isJudgeRound(state);
  const stale = !judge && state.round.stale === true;
  const disabledReason = stale
    ? 'The story changed after this alignment started. Choose Continue anyway or Restart first.'
    : approveDisabledReason(examples);
  const lines = confirmationLines(state);

  const close = () => {
    // Do not allow closing mid-request: the write may still succeed.
    if (isSending) return;
    setIsOpen(false);
    setError(null);
  };

  const approve = async () => {
    setIsSending(true);
    setError(null);
    // Identity is never sent: the server reads it from the invocation context.
    const outcome = await callResolver('approveExamples', { roundId });
    if (!outcome.ok) {
      // Keep the Modal open so the PM sees the reason and can retry (R-CE-5.5).
      setIsSending(false);
      setError(outcome.error);
      return;
    }
    setIsOpen(false);
    try {
      await onRefresh();
    } catch (e) {
      // The save worked; only the reload failed. Say so instead of hiding it.
      setRefreshError(toDisplayError(e));
    }
    setIsSending(false);
  };

  return (
    <Stack space="space.100">
      {lastSaveFailed(state) && !judge ? (
        <SectionMessage appearance="warning" title="The last save to Jira failed">
          <Text>The last save to Jira failed — try again. Your examples are unchanged.</Text>
        </SectionMessage>
      ) : null}

      <Button appearance="primary" isDisabled={Boolean(disabledReason)} onClick={() => setIsOpen(true)}>
        Approve and save to Jira
      </Button>
      {disabledReason ? <HelperMessage>{disabledReason}</HelperMessage> : null}
      {refreshError ? <ErrorPanel error={refreshError} title="Saved, but the screen could not refresh" /> : null}

      <ModalTransition>
        {isOpen ? (
          <Modal label="Approve the agreed examples" width="medium" onClose={close}>
            <ModalHeader>
              <ModalTitle>{judge ? 'Approve examples (sandbox)' : 'Approve and save to Jira?'}</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Text weight="bold">{summaryText(examples)}</Text>
                {lines.map((line) => (
                  <Text key={line}>{line}</Text>
                ))}
                {error ? <ErrorPanel error={error} title="Could not save the examples" /> : null}
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" isDisabled={isSending} onClick={close}>
                Cancel
              </Button>
              <LoadingButton appearance="primary" isLoading={isSending} onClick={approve}>
                {error ? 'Try again' : 'Approve'}
              </LoadingButton>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
};

export default ApproveExamplesControl;
