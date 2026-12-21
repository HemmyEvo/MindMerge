import { useRef, useState } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import { regenerateQuestions, startRound } from '../api/resolvers';
import { usePolling } from '../hooks/usePolling';
import { useNow } from '../hooks/useNow';
import { nextPollDelayMs } from '../lib/pollPolicy';
import { retryAction } from '../shared/helpers';
import '../styles/GeneratingView.css';

/** Elapsed milliseconds as m:ss (for example 1:05). */
function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * "Writing questions" screen (R-GP-6.6, R-GP-6.12).
 *
 * The round is a DRAFT and a background job is writing the questions. This
 * screen only waits: it reloads the round on a timer (the parent switches
 * screens once the questions exist) and, when queueing failed, lets the PM
 * try again. Nothing here shows answers.
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => (void | Promise<any>)} props.reload refetches the round state
 * @param {boolean} [props.readOnly] true when the viewer cannot act (not the PM)
 */
export default function GeneratingView({ state, reload, readOnly = false }) {
  const round = (state && state.round) || {};
  const enqueueFailed = round.generation === 'ENQUEUE_FAILED';

  const [retry, setRetry] = useState({ busy: false, error: null });

  // Elapsed time counts from the first render of this screen.
  const startedAt = useRef(Date.now());
  const now = useNow(1000);
  const elapsedMs = now - startedAt.current;

  // Poll while the job is running. A failed enqueue will not change by
  // itself, so polling stops until the PM retries. `nextPollDelayMs` slows
  // the rate after three minutes but never stops it. Hidden tabs are paused
  // inside usePolling.
  const delay = enqueueFailed ? null : nextPollDelayMs({ screen: 'GENERATING', elapsedMs, hidden: false });
  usePolling(reload, delay);

  /**
   * PM retry. Which resolver to call depends on what failed (retryAction):
   * a failed regeneration re-pushes the same generation, a failed first push
   * re-queues the job through startRound.
   */
  async function handleRetry() {
    if (retry.busy) return;
    setRetry({ busy: true, error: null });
    const res =
      retryAction(state) === 'regenerate'
        ? await regenerateQuestions(round.id)
        : await startRound(round.issueKey);
    if (!res.ok) {
      setRetry({ busy: false, error: res.error });
      return;
    }
    setRetry({ busy: false, error: null });
    // Restart the clock and reload so the screen leaves the failed state.
    startedAt.current = Date.now();
    reload();
  }

  const canAct = !readOnly;

  let title = 'Writing questions';
  let text =
    'MindMerge is writing a few scenario questions from this story. This usually takes under a minute, and this page updates by itself.';
  if (enqueueFailed) {
    title = 'Questions could not be queued';
    text = canAct
      ? 'The background job did not start. Try again to queue it.'
      : 'The background job did not start. Ask the PM to try again.';
  } else if (readOnly) {
    title = 'The PM is preparing this alignment';
    text = 'You will see the alignment here as soon as the PM has reviewed the questions. This page updates by itself.';
  }

  return (
    <section className="sy-gen" aria-labelledby="sy-gen-title" aria-busy={!enqueueFailed}>
      <Card className="sy-gen__card">
        {enqueueFailed ? (
          <div className="sy-gen__icon sy-gen__icon--failed" aria-hidden="true">
            {'\u26A0'}
          </div>
        ) : (
          <div className="sy-gen__icon" aria-hidden="true">
            <span className="sy-gen__pulse" />
            <span className="sy-gen__pulse sy-gen__pulse--late" />
            <span className="sy-gen__dot" />
          </div>
        )}

        <h2 id="sy-gen-title" className="sy-gen__title">
          {title}
        </h2>
        <p className="sy-gen__text">{text}</p>
        {enqueueFailed ? null : <div className="sy-gen__progress" aria-hidden="true" />}

        {enqueueFailed ? null : (
          <div className="sy-gen__meta">
            <Chip tone="info" symbol="">
              Elapsed {formatElapsed(elapsedMs)}
            </Chip>
            {round.issueKey ? <span className="sy-gen__key">{round.issueKey}</span> : null}
          </div>
        )}

        {retry.error ? <ErrorPanel error={retry.error} onRetry={canAct ? handleRetry : undefined} /> : null}

        {enqueueFailed && canAct ? (
          <div className="sy-gen__actions">
            <Button variant="primary" onClick={handleRetry} loading={retry.busy}>
              Try again
            </Button>
          </div>
        ) : null}

        {enqueueFailed ? null : <Banner tone="info">Answers stay private until the alignment is revealed.</Banner>}
      </Card>
    </section>
  );
}
