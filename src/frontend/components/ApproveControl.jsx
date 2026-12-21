import React, { useState } from 'react';
import { HelperMessage, List, ListItem, LoadingButton, SectionMessage, Stack } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import { approvalReasons } from '../approveHelpers';
import { timeLimitLabel } from '../playerInviteHelpers';

/**
 * "Approve and start the alignment" control for the PM review screen (R-QW-3.3, R-QW-3.8).
 * Plugged into QuestionReview through its `approveSlot`.
 *
 * Two layers of validation:
 *   1. Client pre-checks (approvalReasons) list what is missing and disable
 *      the button, so the PM gets feedback without a round trip.
 *   2. The server re-checks everything. If it still refuses, it answers
 *      INVALID_INPUT with `error.details` (a list of reasons); ErrorPanel
 *      shows them as a list.
 *
 * The payload carries only the round id and the time limit. The PM's identity
 * is read on the server from the Forge invocation context, never from here.
 *
 * Props:
 *   state              {object}   getRoundState result (round id, questions, players).
 *   timeLimitMinutes   {number}   Selected in PlayerInvite, owned by ReviewScreen.
 *   onRefresh          {function} Reloads the round state. After a successful
 *                                 approval the round is OPEN and the panel routes
 *                                 to the answer view.
 */
const ApproveControl = ({ state, timeLimitMinutes, onRefresh }) => {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const reasons = approvalReasons(state);
  const canApprove = reasons.length === 0;

  const approve = async () => {
    setIsSending(true);
    setError(null);
    // Identity is never sent: the server reads it from the invocation context.
    const outcome = await callResolver('approveQuestions', { roundId, timeLimitMinutes });
    if (!outcome.ok) {
      setIsSending(false);
      setError(outcome.error);
      return;
    }
    try {
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    }
    setIsSending(false);
  };

  return (
    <Stack space="space.100">
      {!canApprove ? (
        <SectionMessage appearance="warning" title="Before you can approve">
          <List type="unordered">
            {reasons.map((reason) => (
              <ListItem key={reason}>{reason}</ListItem>
            ))}
          </List>
        </SectionMessage>
      ) : (
        <HelperMessage>
          {`Players will see the questions right away and have ${timeLimitLabel(timeLimitMinutes)} to answer.`}
        </HelperMessage>
      )}

      <LoadingButton appearance="primary" isLoading={isSending} isDisabled={!canApprove} onClick={approve}>
        Approve and start the alignment
      </LoadingButton>

      {error ? <ErrorPanel error={error} title="Could not approve the questions" /> : null}
    </Stack>
  );
};

export default ApproveControl;
