import { useEffect, useRef, useState } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorPanel from '../components/ErrorPanel';
import ProgressBar from '../components/ProgressBar';
import StateStrip from '../components/StateStrip';
import { closeRound, retryComparison } from '../api/resolvers';
import { useAnnounce } from '../hooks/useAnnounce';
import { useNow } from '../hooks/useNow';
import { usePolling } from '../hooks/usePolling';
import { nextPollDelayMs } from '../lib/pollPolicy';
import { canRetryComparison, retryCooldownLeftMs } from '../lib/roundScreen';
import { countDone, formatRemaining, roleLabel } from '../shared/helpers';
import '../styles/WaitingView.css';

/** Elapsed milliseconds as m:ss (for example 1:05). */
function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * Groups players by role and counts how many of each role are done.
 * Only roles and done flags are used. Names and account IDs never reach
 * this screen's output (R-GP-9.2).
 *
 * @param {Array<{ role?: string, done?: boolean }>} players
 * @returns {Array<{ role: string, done: number, total: number }>}
 */
function summarizeByRole(players) {
  const order = [];
  const byRole = new Map();
  (Array.isArray(players) ? players : []).forEach((p) => {
    if (!p) return;
    const role = p.role || 'PLAYER';
    if (!byRole.has(role)) {
      byRole.set(role, { role, done: 0, total: 0 });
      order.push(role);
    }
    const entry = byRole.get(role);
    entry.total += 1;
    if (p.done) entry.done += 1;
  });
  return order.map((role) => byRole.get(role));
}

/** Chip text for one role row. */
function roleStatusText(r) {
  if (r.done === r.total) return r.total > 1 ? `All ${r.total} done` : 'Done';
  return r.total > 1 ? `${r.done} of ${r.total} done` : 'Waiting';
}

/**
 * "Waiting for others" screen (R-GP-9.1 to R-GP-9.7).
 *
 * Shown while the round is OPEN (and the viewer has finished) or CLOSED
 * (the comparison is running). It reloads on a timer and the parent switches
 * screens when the status changes. It shows who has finished by role only,
 * never answers and never names.
 *
 * The PM gets two extra actions. "Close alignment now" works while OPEN.
 * "Retry comparison" works while CLOSED once the comparison looks stuck.
 * The server checks both rules again.
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => (void | Promise<any>)} props.reload refetches the round state
 */
export default function WaitingView({ state, reload }) {
  const round = (state && state.round) || {};
  const players = (state && state.players) || [];
  const isPm = Boolean(state && state.isPm);
  const isClosed = round.status === 'CLOSED';

  const announce = useAnnounce();
  const now = useNow(1000);

  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // Which action failed, so "Try again" repeats the right one.
  const [failure, setFailure] = useState({ action: null, error: null });
  // Time of the last successful retry; drives the 30 second cooldown.
  const [lastRetryMs, setLastRetryMs] = useState(null);

  // Polling: the delay comes from the policy and slows down after 3 minutes.
  // It never stops for good while the tab is visible (usePolling pauses it
  // for hidden tabs).
  const startedAt = useRef(Date.now());
  const delay = nextPollDelayMs({ screen: 'WAITING', elapsedMs: now - startedAt.current, hidden: false });
  usePolling(reload, delay);

  const { done, total } = countDone(players);
  const roles = summarizeByRole(players);

  // Tell screen readers when progress or the phase changes. The first render
  // is skipped so opening the screen is not announced twice.
  const lastNote = useRef(null);
  useEffect(() => {
    const note = isClosed ? 'Alignment closed. Comparing answers.' : `${done} of ${total} players done.`;
    if (lastNote.current !== null && lastNote.current !== note) announce(note);
    lastNote.current = note;
  }, [done, total, isClosed, announce]);

  async function handleClose() {
    if (closing) return;
    setClosing(true);
    setFailure({ action: null, error: null });
    const res = await closeRound(round.id);
    setClosing(false);
    setConfirming(false);
    if (!res.ok) {
      // INVALID_STATE usually means the round already closed: reload shows it.
      setFailure({ action: 'close', error: res.error });
      reload();
      return;
    }
    announce('Alignment closed.');
    reload();
  }

  async function handleRetry() {
    if (retrying) return;
    setRetrying(true);
    setFailure({ action: null, error: null });
    const res = await retryComparison(round.id);
    setRetrying(false);
    if (!res.ok) {
      setFailure({ action: 'retry', error: res.error });
      return;
    }
    setLastRetryMs(Date.now());
    announce('Comparison restarted.');
    reload();
  }

  const cooldownLeft = retryCooldownLeftMs(lastRetryMs, now);
  const inCooldown = cooldownLeft > 0;
  const showRetry = canRetryComparison(state, now) || (isPm && isClosed && inCooldown);
  const showClose = isPm && !isClosed;

  const remaining = isClosed ? null : formatRemaining(round.timerEndsAt, now);
  const closedMs = round.closedAt ? new Date(round.closedAt).getTime() : NaN;
  const sinceClosed = isClosed && Number.isFinite(closedMs) ? formatElapsed(now - closedMs) : null;

  const title = isClosed ? 'Comparing answers' : 'Waiting for others';
  const text = isClosed
    ? 'The alignment is closed. MindMerge is comparing the answers, and this page updates by itself.'
    : 'You have finished. This page updates by itself as the other players answer.';

  let onErrorRetry = reload;
  if (failure.action === 'retry') onErrorRetry = handleRetry;
  if (failure.action === 'close') onErrorRetry = () => setConfirming(true);

  return (
    <section className="sy-wait" aria-labelledby="sy-wait-title" aria-busy={isClosed}>
      <Card className="sy-wait__card">
        <header className="sy-wait__head">
          {isClosed ? (
            <span className="sy-wait__spinner" aria-hidden="true" />
          ) : (
            <span className="sy-wait__icon" aria-hidden="true">
              {'\u23F3'}
            </span>
          )}
          <div className="sy-wait__headtext">
            <h2 id="sy-wait-title" className="sy-wait__title">
              {title}
            </h2>
            <p className="sy-wait__text">{text}</p>
          </div>
        </header>

        <div className="sy-wait__meta">
          {round.issueKey ? <span className="sy-wait__key">{round.issueKey}</span> : null}
          <StateStrip
            label="Waiting state"
            chips={[
              sinceClosed ? { text: `Closed ${sinceClosed} ago`, tone: 'blue' } : null,
              remaining ? { text: remaining, tone: 'grey' } : null,
            ]}
          />
        </div>

        {isClosed ? null : (
          <ProgressBar value={done} max={Math.max(total, 1)} label={`${done} of ${total} players done`} showCount={false} />
        )}

        {roles.length > 0 ? (
          <ul className="sy-wait__roles" aria-label="Progress by role">
            {roles.map((r) => (
              <li key={r.role} className="sy-wait__role">
                <span className="sy-wait__rolename">{roleLabel(r.role)}</span>
                <Chip tone={r.done === r.total ? 'success' : 'neutral'}>{roleStatusText(r)}</Chip>
              </li>
            ))}
          </ul>
        ) : null}

        <Banner tone="info">Answers stay private until the alignment is revealed.</Banner>

        {failure.error ? <ErrorPanel error={failure.error} onRetry={onErrorRetry} /> : null}

        {inCooldown && isClosed ? (
          <Banner tone="success">
            Comparison restarted. You can retry again in {Math.ceil(cooldownLeft / 1000)} seconds. Retrying sooner would only
            queue a second comparison.
          </Banner>
        ) : null}

        {showClose || showRetry ? (
          <div className="sy-wait__actions">
            {showClose ? (
              <Button variant="danger" onClick={() => setConfirming(true)} disabled={closing}>
                Close alignment now
              </Button>
            ) : null}
            {showRetry ? (
              <Button variant="secondary" onClick={handleRetry} loading={retrying} disabled={inCooldown}>
                Retry comparison
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      <ConfirmDialog
        open={confirming}
        title="Close the alignment now?"
        confirmLabel="Close alignment"
        tone="danger"
        busy={closing}
        onConfirm={handleClose}
        onCancel={() => setConfirming(false)}
      >
        <p>Players who have not finished answering will be left out of the comparison.</p>
      </ConfirmDialog>
    </section>
  );
}
