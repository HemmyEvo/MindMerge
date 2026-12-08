import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Button, LoadingButton, Stack, Text } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { toDisplayError } from '../errorHelpers';

/**
 * "Try Judge Mode" entry (R-JM-1.1, R-JM-1.6).
 *
 * Props:
 *   onStarted {function} Called after the sandbox round exists, so the parent
 *                        can switch to the Judge screen.
 *
 * No payload is sent: the sandbox round belongs to the signed-in account and
 * is never tied to the issue this panel is open on.
 */
const JudgeEntry = ({ onStarted }) => {
  const [hasRound, setHasRound] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState(null);

  // Cheap check so the label can say "Continue". Failures are ignored; the
  // button then just keeps its default label.
  useEffect(() => {
    let cancelled = false;
    invoke('getJudgeRoundState', {})
      .then((result) => {
        if (!cancelled && result && !result.error && result.round) setHasRound(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const start = async () => {
    setIsStarting(true);
    setError(null);
    try {
      const result = await invoke('startJudgeRound', {});
      if (result && result.error) {
        setError(toDisplayError(result));
        return;
      }
      if (onStarted) await onStarted(result);
    } catch (e) {
      setError(toDisplayError(e));
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <Stack space="space.100">
      {error ? <ErrorPanel error={error} title="Could not start MindMerge Challenge" onRetry={start} isRetrying={isStarting} /> : null}
      {isStarting ? (
        <LoadingButton isLoading>Starting...</LoadingButton>
      ) : (
        <Button onClick={start}>{hasRound ? 'Continue MindMerge Challenge' : 'Try MindMerge Challenge'}</Button>
      )}
      <Text>No setup, no Jira changes</Text>
    </Stack>
  );
};

export default JudgeEntry;
