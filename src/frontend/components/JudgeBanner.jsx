import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { Button, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { toDisplayError } from '../errorHelpers';
import { SANDBOX_BANNER_TEXT, SANDBOX_BANNER_TITLE, RESET_LABEL } from '../judgeBannerHelpers';

/**
 * Persistent sandbox banner shown on every Judge Mode view (R-JM-1.7, R-JM-5.1).
 *
 * Props:
 *   onRefresh {function} Called after a successful reset so the parent reloads.
 *
 * Resolvers return `{ error }` instead of throwing, so we check for both that
 * and a rejected promise, like StartRound does.
 */
const JudgeBanner = ({ onRefresh }) => {
  const [isResetting, setIsResetting] = useState(false);
  const [error, setError] = useState(null);

  const reset = async () => {
    setIsResetting(true);
    setError(null);
    try {
      const result = await invoke('resetJudgeRound', {});
      if (result && result.error) {
        setError(toDisplayError(result));
        return;
      }
      if (onRefresh) await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <Stack space="space.100">
      <SectionMessage appearance="information" title={SANDBOX_BANNER_TITLE}>
        <Text>{SANDBOX_BANNER_TEXT}</Text>
      </SectionMessage>
      {error ? <ErrorPanel error={error} title="Could not reset the sandbox" onRetry={reset} isRetrying={isResetting} /> : null}
      {isResetting ? (
        <LoadingButton isLoading>{RESET_LABEL}</LoadingButton>
      ) : (
        <Button onClick={reset}>{RESET_LABEL}</Button>
      )}
    </Stack>
  );
};

export default JudgeBanner;
