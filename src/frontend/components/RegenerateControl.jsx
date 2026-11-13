import React, { useState } from 'react';
import {
  Button,
  HelperMessage,
  Inline,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  Stack,
  Text,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import { regenerateRule } from '../questionEditHelpers';

/**
 * "Regenerate questions" control for the PM review list (R-QW-3.4).
 * Plugged into QuestionReview through its `regenerateSlot`.
 *
 * Regenerating replaces ALL current questions, including PM edits, so a
 * confirm dialog comes first. The resolver only enqueues the AI job (no AI
 * runs in the resolver); after it succeeds we refresh and the parent shows
 * the "generating" view until the new questions arrive.
 *
 * Props:
 *   state     {object}   getRoundState result (round id, regenerationsLeft).
 *   onRefresh {function} Reloads the round state after a successful request.
 */
const RegenerateControl = ({ state, onRefresh }) => {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const rule = regenerateRule(state);

  const confirm = async () => {
    setIsSending(true);
    setError(null);
    const outcome = await callResolver('regenerateQuestions', { roundId });
    setIsSending(false);
    if (!outcome.ok) {
      // Close the dialog so the error is visible on the page behind it.
      setIsConfirming(false);
      setError(outcome.error);
      return;
    }
    setIsConfirming(false);
    try {
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    }
  };

  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Button isDisabled={!rule.allowed} onClick={() => setIsConfirming(true)}>
          Regenerate questions
        </Button>
        <Text>{`${rule.left} ${rule.left === 1 ? 'regeneration' : 'regenerations'} left`}</Text>
      </Inline>
      {!rule.allowed ? <HelperMessage>{rule.reason}</HelperMessage> : null}
      {error ? <ErrorPanel error={error} title="Could not regenerate the questions" /> : null}

      <ModalTransition>
        {isConfirming ? (
          <Modal onClose={() => (isSending ? null : setIsConfirming(false))}>
            <ModalHeader>
              <ModalTitle>Replace all questions?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Text>
                The current questions and any edits you made will be replaced by a new set. This
                cannot be undone and uses one of your regenerations.
              </Text>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" isDisabled={isSending} onClick={() => setIsConfirming(false)}>
                Cancel
              </Button>
              <LoadingButton appearance="warning" isLoading={isSending} onClick={confirm}>
                Replace questions
              </LoadingButton>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
};

export default RegenerateControl;
