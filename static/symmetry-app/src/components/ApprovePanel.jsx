import { useState } from 'react';
import '../styles/components.css';
import '../styles/ApprovePanel.css';
import {
  TIME_LIMIT_OPTIONS,
  DEFAULT_TIME_LIMIT_MINUTES,
  approvalReasons,
  minutesFromOption,
  timeLimitLabel,
} from '../shared/helpers';
import { approveQuestions } from '../api/resolvers';
import Banner from './Banner';
import Button from './Button';
import ErrorPanel from './ErrorPanel';
import Field from './Field';

/**
 * "Approve and open round" panel for the PM review screen (R-GP-6.10, R-GP-6.11).
 *
 * Two layers of checking: `approvalReasons` gives instant feedback and keeps the
 * button disabled; the server re-checks and answers INVALID_INPUT with
 * `error.details`, which ErrorPanel lists.
 * Only the round id and time limit are sent. The PM's identity is read on the
 * server from the Forge context.
 *
 * Props:
 *  - state: getRoundState result
 *  - reload: async function that reloads the round state
 */
export default function ApprovePanel({ state, reload }) {
  const [minutes, setMinutes] = useState(DEFAULT_TIME_LIMIT_MINUTES);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const reasons = approvalReasons(state);
  const canApprove = reasons.length === 0 && Boolean(roundId);

  const approve = async () => {
    setSending(true);
    setError(null);
    const outcome = await approveQuestions(roundId, minutes);
    if (!outcome.ok) {
      setSending(false);
      setError(outcome.error);
      return;
    }
    // On success the round is OPEN; reloading switches the screen.
    try {
      await reload();
    } catch (e) {
      setError(e);
    }
    setSending(false);
  };

  return (
    <section className="sy-approve" aria-labelledby="sy-approve-title">
      <h3 className="sy-approve__title" id="sy-approve-title">
        Approve and open the round
      </h3>

      <Field label="Time limit" hint="How long players have to answer once the round opens." className="sy-approve__limit">
        {(controlProps) => (
          <select
            {...controlProps}
            value={minutes}
            disabled={sending}
            onChange={(event) => setMinutes(minutesFromOption(Number(event.target.value)))}
          >
            {TIME_LIMIT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>

      {reasons.length > 0 ? (
        <Banner tone="warning" title="Before you can approve">
          <ul className="sy-approve__reasons">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Banner>
      ) : (
        <p className="sy-approve__note">
          {`Players see the questions right away and have ${timeLimitLabel(minutes)} to answer.`}
        </p>
      )}

      <div className="sy-approve__actions">
        <Button variant="primary" loading={sending} disabled={!canApprove} onClick={approve}>
          Approve and open round
        </Button>
      </div>

      {error ? <ErrorPanel error={error} /> : null}
    </section>
  );
}
