import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Button, LoadingButton, Stack, Text } from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';

/**
 * "No round yet" call to action (R-RE-5.1, R-RE-5.2, R-RE-5.6).
 *
 * Props contract:
 *   state     {object}   getRoundState result with `round: null`.
 *   onStarted {function} Called with the startRound result after success so
 *                        the parent can reload the panel.
 *
 * Who sees the button? Any signed-in user who can see the panel. The service
 * answers `canStart: true` to everyone because, by design (R-RE-4.1), whoever
 * starts the round becomes its PM. So we do not hide the button; instead the
 * label says so plainly, so nobody starts a round by accident.
 *
 * Errors: resolvers do not throw to the browser. They return
 * `{ error: { code, message } }`, so we check for that as well as for a
 * rejected promise. Both go through `toDisplayError` and the shared ErrorPanel.
 */
// eslint-disable-next-line no-unused-vars
const StartRound = ({ state, onStarted }) => {
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState(null);

  const start = async () => {
    setIsStarting(true);
    setError(null);
    try {
      // Empty payload: the issue key and caller identity come from the signed
      // Forge context on the server, never from the browser.
      const result = await invoke('startRound', {});
      if (result && result.error) {
        setError(toDisplayError(result));
        return;
      }
      if (onStarted) await onStarted(result);
    } catch (e) {
      setError(toDisplayError(e));
    } finally {
      // Always stop the loading state, whatever happened above.
      setIsStarting(false);
    }
  };

  return (
    <Stack space="space.100">
      <Text>No intent alignment has been started for this story yet.</Text>
      {error ? <ErrorPanel error={error} title="Could not start the alignment" onRetry={start} isRetrying={isStarting} /> : null}
      {isStarting ? (
        <LoadingButton appearance="primary" isLoading>
          Starting...
        </LoadingButton>
      ) : (
        <Button appearance="primary" onClick={start}>
          Start intent alignment - you will be the PM
        </Button>
      )}
    </Stack>
  );
};

export default StartRound;
