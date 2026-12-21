import '../styles/StoryBanner.css';
import { PHASE_STEPS, stepStates } from '../lib/phaseSteps';

/**
 * Five-step progress list: Prepare, Answer, Reveal, Agree, Verify.
 * An ordered list, so screen readers announce the order. The current step has
 * aria-current="step". A done step shows a check mark AND the words "Done",
 * so color is never the only signal (R-GP-25.31).
 *
 * Props:
 *  - steps: [{ key, label }] or [string] (default PHASE_STEPS)
 *  - current: index of the current step
 *  - doneThrough: optional index. Steps up to and including it are done
 *    (use 4 for a finished round, where no step is "current").
 *  - currentLabel: optional text that replaces the current step's label
 *    (for example "Waiting" or "Comparing")
 */
export default function PhaseStepper({ steps = PHASE_STEPS, current = 0, doneThrough, currentLabel }) {
  const list = (Array.isArray(steps) ? steps : PHASE_STEPS).map((s, i) =>
    typeof s === 'string' ? { key: `${s}-${i}`, label: s } : s,
  );
  const base = stepStates(current);
  const hasDoneThrough = Number.isInteger(doneThrough);

  return (
    <ol className="sy-phases" aria-label="Alignment progress">
      {list.map((step, index) => {
        let state = base[index] || 'todo';
        if (hasDoneThrough && index <= doneThrough) state = 'done';
        else if (hasDoneThrough && state === 'done') state = 'todo';
        const isCurrent = state === 'current';
        const label = isCurrent && currentLabel ? currentLabel : step.label;
        const isVerify = step.key === 'verify';
        return (
          <li
            key={step.key || index}
            className={`sy-phases__step sy-phases__step--${state}${isVerify ? ' sy-phases__step--later' : ''}`}
            aria-current={isCurrent ? 'step' : undefined}
          >
            {isVerify ? (
              <span className="sy-phases__gap" aria-hidden="true">
                then estimate, build
              </span>
            ) : null}
            <span className="sy-phases__mark" aria-hidden="true">
              {state === 'done' ? '\u2713' : index + 1}
            </span>
            <span className="sy-phases__label">
              {label}
              {isVerify && state !== 'done' ? (
                <small className="sy-phases__after">after coding</small>
              ) : null}
              {state === 'done' ? <span className="sy-sr-only">{' (done)'}</span> : null}
              {isCurrent ? <span className="sy-sr-only">{' (current step)'}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
