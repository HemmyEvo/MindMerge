import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Button, Heading, Inline, LoadingButton, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import RiskSummary from './RiskSummary';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';
import { MAX_POLL_MS, POLL_INTERVAL_MS, retryAction, shouldKeepPolling } from '../generatingHelpers';

/**
 * "Generating questions" state (R-RE-5.3, R-RE-5.6).
 *
 * Props contract:
 *   state     {object}   getRoundState result with round.status === 'DRAFT'.
 *                        Uses `state.isPm`, `state.round.risk` and
 *                        `state.round.generation` ('QUEUED' | 'ENQUEUE_FAILED' | null).
 *   onRefresh {function} Reloads the round state. When the round leaves DRAFT
 *                        the parent switches views and this component unmounts.
 *                        It rejects with a display error when the reload fails.
 *
 * This view never shows answers or calls AI; it only waits for the
 * background job and offers manual refresh / PM retry.
 */
const GeneratingView = ({ state, onRefresh }) => {
  const round = (state && state.round) || {};
  const isPm = Boolean(state && state.isPm);
  const generation = round.generation || null;
  const enqueueFailed = generation === 'ENQUEUE_FAILED';

  // `error` is shown by the shared ErrorPanel. `failedAction` remembers which
  // button failed so "Try again" repeats the right thing.
  const [error, setError] = useState(null);
  const [failedAction, setFailedAction] = useState('refresh');
  const [isRetrying, setIsRetrying] = useState(false);
  // True while a manual Refresh is reloading (drives the LoadingButton).
  const [isRefreshing, setIsRefreshing] = useState(false);
  // True once the polling cap is hit, so we can tell the user to refresh by hand.
  const [pollingStopped, setPollingStopped] = useState(false);

  // Remember when we mounted so the cap is measured from the first render.
  const startedAt = useRef(Date.now());
  // Keep the latest generation in a ref so the interval need not be recreated.
  const generationRef = useRef(generation);
  generationRef.current = generation;

  // Refresh and surface any failure instead of leaving a silent spinner.
  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      setError(null);
    } catch (e) {
      setFailedAction('refresh');
      setError(toDisplayError(e));
    } finally {
      setIsRefreshing(false); // always release the button
    }
  };

  // Light auto-refresh. Cleanup on unmount stops the timer (no leaks).
  useEffect(() => {
    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      if (!shouldKeepPolling(elapsed, generationRef.current)) {
        // Past the cap: stop for good and tell the user. If the enqueue
        // failed we just skip this tick, so polling resumes after a PM retry.
        if (elapsed >= MAX_POLL_MS) {
          setPollingStopped(true);
          clearInterval(timer);
        }
        return;
      }
      onRefresh().catch(() => {}); // Background polls fail quietly; the Refresh button reports errors.
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // PM retry (R-QW-3.11). Which resolver depends on what failed:
  //  - initial generation: startRound on an existing DRAFT round with a
  //    failed enqueue re-queues the job (self-heal).
  //  - regeneration (old questions exist): regenerateQuestions re-pushes the
  //    same generation and does not spend another regeneration.
  // Afterwards we reload the state.
  const retry = async () => {
    setIsRetrying(true);
    setError(null);
    try {
      const result =
        retryAction(state) === 'regenerate'
          ? await invoke('regenerateQuestions', { roundId: round.id })
          : await invoke('startRound', {});
      if (result && result.error) {
        setFailedAction('retry');
        setError(toDisplayError(result));
      } else {
        await onRefresh();
      }
    } catch (e) {
      setFailedAction('retry');
      setError(toDisplayError(e));
    } finally {
      setIsRetrying(false); // never leave the button stuck on "Retrying..."
    }
  };

  return (
    <Stack space="space.200">
      {enqueueFailed ? (
        <SectionMessage appearance="warning" title="Question generation could not be queued">
          <Text>
            {isPm
              ? 'The background job did not start. Press Retry to queue it again.'
              : 'The background job did not start. Ask the PM to retry from this panel.'}
          </Text>
        </SectionMessage>
      ) : (
        <Inline space="space.100" alignBlock="center">
          <Spinner label="Generating questions" />
          <Heading size="medium">Generating questions</Heading>
        </Inline>
      )}

      <Text>
        MindMerge is writing a few scenario questions from this story. This usually takes under a
        minute. Answers stay private until the alignment is revealed.
      </Text>

      {pollingStopped ? (
        <SectionMessage appearance="information">
          <Text>Auto-refresh paused. Press Refresh to check again.</Text>
        </SectionMessage>
      ) : null}

      {error ? (
        <ErrorPanel
          error={error}
          onRetry={failedAction === 'retry' ? retry : refresh}
          isRetrying={isRetrying}
        />
      ) : null}

      {/* Risk summary is for the PM only. */}
      {isPm ? <RiskSummary risk={round.risk} /> : null}

      <Inline space="space.100">
        {enqueueFailed && isPm ? (
          <Button appearance="primary" isDisabled={isRetrying} onClick={retry}>
            {isRetrying ? 'Retrying...' : 'Retry'}
          </Button>
        ) : null}
        <LoadingButton isLoading={isRefreshing} onClick={refresh}>
          Refresh
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export default GeneratingView;
