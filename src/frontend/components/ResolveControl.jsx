import React, { useState } from 'react';
import { LoadingButton, Stack } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import { shouldShowResolve } from '../resolveHelpers';

/**
 * PM-only "Resolve" button (R-CE-4.1). Plugged into RevealView's `resolveSlot`.
 *
 * It calls `startResolution` (REVEALED -> RESOLVING) and then reloads the
 * round state. Nothing is rendered unless the viewer is the PM and the round
 * is REVEALED; the server checks both again.
 *
 * Props:
 *   state     {object}   getRoundState result.
 *   onRefresh {function} Reloads the round state after success.
 */
const ResolveControl = ({ state, onRefresh }) => {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);

  if (!shouldShowResolve(state)) return null;

  const resolve = async () => {
    setIsSending(true);
    setError(null);
    const outcome = await callResolver('startResolution', { roundId: state.round.id });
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
      <LoadingButton appearance="primary" isLoading={isSending} onClick={resolve}>
        Resolve
      </LoadingButton>
      {error ? <ErrorPanel error={error} title="Could not start the resolution" /> : null}
    </Stack>
  );
};

export default ResolveControl;
