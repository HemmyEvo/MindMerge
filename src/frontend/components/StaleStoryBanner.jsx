import React, { useState } from 'react';
import { Inline, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';

/**
 * Shown on LIVE rounds flagged STALE because the Jira story changed after the
 * round started (Task 3.3). Only the PM can Restart or Continue anyway.
 */
const StaleStoryBanner = ({ state, onRefresh }) => {
  const [busyDecision, setBusyDecision] = useState(null);
  const [error, setError] = useState(null);

  const round = state && state.round;
  if (!round || round.stale !== true || round.mode === 'JUDGE') return null;

  const decide = async (decision) => {
    setBusyDecision(decision);
    setError(null);
    const outcome = await callResolver('confirmStaleRound', { roundId: round.id, decision });
    setBusyDecision(null);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    if (typeof onRefresh === 'function') onRefresh();
  };

  return (
    <SectionMessage appearance="warning" title="The story changed after this alignment started">
      <Stack space="space.100">
        <Text>
          {state.isPm
            ? 'Review the updated Jira story, then either restart this alignment with fresh questions or continue anyway.'
            : 'Ask the PM who started this alignment to continue anyway or restart it.'}
        </Text>
        {state.isPm ? (
          <Inline space="space.100" shouldWrap>
            <LoadingButton
              appearance="warning"
              isLoading={busyDecision === 'RESTART'}
              isDisabled={busyDecision !== null}
              onClick={() => decide('RESTART')}
            >
              Restart
            </LoadingButton>
            <LoadingButton
              isLoading={busyDecision === 'CONTINUE'}
              isDisabled={busyDecision !== null}
              onClick={() => decide('CONTINUE')}
            >
              Continue anyway
            </LoadingButton>
          </Inline>
        ) : null}
        {error ? <ErrorPanel error={error} title="Could not update stale alignment" /> : null}
      </Stack>
    </SectionMessage>
  );
};

export default StaleStoryBanner;
