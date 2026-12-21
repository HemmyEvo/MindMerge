import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Button,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { toDisplayError } from '../errorHelpers';
import { canRetryComparison, countDone, progressValue } from '../waitingHelpers';
import { formatRemaining } from '../answerFormHelpers';
import { MAX_POLL_MS, POLL_INTERVAL_MS, shouldKeepPolling } from '../generatingHelpers';

/**
 * "Waiting for the others" state (R-RE-5.5, R-RE-4.10, R-RE-7.12).
 *
 * Props contract:
 *   state     {object}   getRoundState result with round.status 'OPEN' | 'CLOSED'.
 *                        Uses `state.players` (done flags only), `state.isPm`
 *                        and `state.round.timerEndsAt`.
 *   onRefresh {function} Reloads the round state. When the round leaves
 *                        OPEN/CLOSED the parent switches views.
 *
 * Privacy: this view only shows who has finished. It never touches answer
 * text, because the server only reveals answers once the round is REVEALED.
 */
const WaitingView = ({ state, onRefresh }) => {
  const round = (state && state.round) || {};
  const players = (state && state.players) || [];
  const isPm = Boolean(state && state.isPm);
  const isClosed = round.status === 'CLOSED';

  // Display error for the shared ErrorPanel; `failedAction` picks what
  // "Try again" repeats ('refresh' or 'close').
  const [error, setError] = useState(null);
  const [failedAction, setFailedAction] = useState('refresh');
  const [confirming, setConfirming] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryNotice, setRetryNotice] = useState(false);
  const [pollingStopped, setPollingStopped] = useState(false);
  // Current time, ticked every second so the countdown moves.
  const [now, setNow] = useState(Date.now());

  const startedAt = useRef(Date.now());

  const { done, total } = countDone(players);

  // Manual refresh that reports failures.
  const refresh = async () => {
    try {
      await onRefresh();
      setError(null);
    } catch (e) {
      setFailedAction('refresh');
      setError(toDisplayError(e));
    }
  };

  // Light auto-refresh with a cap. Cleanup on unmount stops the timers.
  // A CLOSED round keeps polling until it leaves CLOSED (parent unmounts us).
  useEffect(() => {
    const poll = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      if (!shouldKeepPolling(elapsed, null)) {
        if (elapsed >= MAX_POLL_MS) {
          setPollingStopped(true);
          clearInterval(poll);
        }
        return;
      }
      onRefresh().catch(() => {}); // Background polls fail quietly.
    }, POLL_INTERVAL_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // PM closes the round early. The server enforces that only the PM may do this.
  const closeNow = async () => {
    setIsClosing(true);
    setError(null);
    try {
      const result = await invoke('closeRound', { roundId: round.id });
      if (result && result.error) {
        setFailedAction('close');
        setError(toDisplayError(result));
      } else {
        setConfirming(false);
        await onRefresh();
      }
    } catch (e) {
      setFailedAction('close');
      setError(toDisplayError(e));
    } finally {
      setIsClosing(false); // never leave the button stuck on "Closing..."
    }
  };

  // PM re-queues a comparison that seems stuck (task 8.2). The server checks
  // PM + CLOSED again and only enqueues; the poll above picks up the reveal.
  const retryComparison = async () => {
    setIsRetrying(true);
    setError(null);
    setRetryNotice(false);
    try {
      const result = await invoke('retryComparison', { roundId: round.id });
      if (result && result.error) {
        setFailedAction('retry');
        setError(toDisplayError(result));
      } else {
        setRetryNotice(true);
      }
    } catch (e) {
      setFailedAction('retry');
      setError(toDisplayError(e));
    } finally {
      setIsRetrying(false);
    }
  };

  const showRetry = canRetryComparison({ isPm, status: round.status, closedAt: round.closedAt }, now);
  const remaining = isClosed ? null : formatRemaining(round.timerEndsAt, now);

  return (
    <Stack space="space.200">
      {isClosed ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner label="Comparing answers" />
          <Heading size="medium">Alignment closed - comparing answers</Heading>
        </Inline>
      ) : (
        <Heading size="medium">Waiting for the others</Heading>
      )}

      <Text>
        {done} of {total} players done
      </Text>
      <ProgressBar value={progressValue(players)} />
      {remaining ? <Text>{remaining}</Text> : null}

      <Stack space="space.100">
        {players.map((p, index) => (
          <Inline key={p.playerId || index} space="space.100" alignBlock="center">
            <Text>
              {p.role}
              {p.simulated ? ' (simulated)' : ''}
              {p.isYou ? ' - You' : ''}
            </Text>
            <Lozenge appearance={p.done ? 'success' : 'default'}>
              {p.done ? 'done' : 'waiting'}
            </Lozenge>
          </Inline>
        ))}
      </Stack>

      <Text>Answers stay private until the alignment is revealed.</Text>

      {pollingStopped ? (
        <SectionMessage appearance="information">
          <Text>Auto-refresh paused. Press Refresh to check again.</Text>
        </SectionMessage>
      ) : null}

      {error ? (
        <ErrorPanel
          error={error}
          onRetry={
            failedAction === 'close' ? closeNow : failedAction === 'retry' ? retryComparison : refresh
          }
          isRetrying={isClosing || isRetrying}
        />
      ) : null}

      {retryNotice ? (
        <SectionMessage appearance="success">
          <Text>Comparison restarted. Refresh in a moment.</Text>
        </SectionMessage>
      ) : null}

      {confirming ? (
        <SectionMessage appearance="warning" title="Are you sure?">
          <Text>Players who haven't answered will be left out.</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.100">
        {isPm && !isClosed ? (
          confirming ? (
            <>
              <Button appearance="danger" isDisabled={isClosing} onClick={closeNow}>
                {isClosing ? 'Closing...' : 'Yes, close alignment'}
              </Button>
              <Button isDisabled={isClosing} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button onClick={() => setConfirming(true)}>Close alignment now</Button>
          )
        ) : null}
        {showRetry ? (
          <LoadingButton isLoading={isRetrying} onClick={retryComparison}>
            Retry comparison
          </LoadingButton>
        ) : null}
        <Button onClick={refresh}>Refresh</Button>
      </Inline>
    </Stack>
  );
};

export default WaitingView;
