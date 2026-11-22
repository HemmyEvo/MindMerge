import { useState } from 'react';
import '../styles/components.css';
import '../styles/ApprovePanel.css';
import {
  MIN_TIME_LIMIT_MINUTES,
  MAX_TIME_LIMIT_MINUTES,
  approvalReasons,
  describeDuration,
  timeLimitFromEntry,
} from '../shared/helpers';
import { approveQuestions } from '../api/resolvers';
import Banner from './Banner';
import Button from './Button';
import ErrorPanel from './ErrorPanel';
import Field from './Field';

// Units offered next to the number field (Requirement 7.1).
const UNIT_OPTIONS = [
  { value: 'minutes', label: 'Minutes' },
  { value: 'hours', label: 'Hours' },
  { value: 'days', label: 'Days' },
];

// Quick choices (Requirement 7.2). Each one fills the number and the unit.
const QUICK_CHOICES = [
  { label: '15 minutes', value: '15', unit: 'minutes' },
  { label: '1 hour', value: '1', unit: 'hours' },
  { label: '24 hours', value: '24', unit: 'hours' },
];

// 24 hours is the starting value (Requirement 7.3).
const DEFAULT_ENTRY = { value: '24', unit: 'hours' };

/**
 * "Approve and open round" panel for the PM review screen (R-GP-6.10, R-GP-6.11).
 *
 * The PM types a number and picks a unit (or uses a quick button). The helper
 * `timeLimitFromEntry` checks the range and converts to minutes, and the
 * approve button stays disabled until it says ok. The server re-checks and
 * answers INVALID_INPUT with `error.details`, which ErrorPanel lists.
 * Only the round id and time limit in minutes are sent. The PM's identity is
 * read on the server from the Forge context.
 *
 * Props:
 *  - state: getRoundState result
 *  - reload: async function that reloads the round state
 */
export default function ApprovePanel({ state, reload }) {
  const [entry, setEntry] = useState(DEFAULT_ENTRY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const reasons = approvalReasons(state);
  const limit = timeLimitFromEntry(entry);
  const canApprove = reasons.length === 0 && Boolean(roundId) && limit.ok;
  const rangeHint = `Whole numbers only, from ${describeDuration(MIN_TIME_LIMIT_MINUTES)} to ${describeDuration(
    MAX_TIME_LIMIT_MINUTES,
  )}.`;

  const approve = async () => {
    if (!limit.ok) return;
    setSending(true);
    setError(null);
    const outcome = await approveQuestions(roundId, limit.minutes);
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

      <Field
        label="Time limit"
        hint={limit.ok ? `${rangeHint}` : undefined}
        error={limit.ok ? undefined : limit.message}
        className="sy-approve__limit"
      >
        {(controlProps) => (
          <div className="sy-approve__limit-row">
            <input
              {...controlProps}
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={entry.value}
              disabled={sending}
              onChange={(event) => setEntry({ ...entry, value: event.target.value })}
            />
            <select
              aria-label="Time limit unit"
              value={entry.unit}
              disabled={sending}
              onChange={(event) => setEntry({ ...entry, unit: event.target.value })}
            >
              {UNIT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </Field>

      <div className="sy-approve__quick" role="group" aria-label="Quick time limits">
        {QUICK_CHOICES.map((choice) => (
          <Button
            key={choice.label}
            size="sm"
            disabled={sending}
            onClick={() => setEntry({ value: choice.value, unit: choice.unit })}
          >
            {choice.label}
          </Button>
        ))}
      </div>

      {limit.ok ? <p className="sy-approve__note">{`Players will have ${describeDuration(limit.minutes)}`}</p> : null}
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
          {`Players see the questions right away and have ${describeDuration(limit.minutes)} to answer.`}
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
