import '../styles/StatusStepper.css';

// The six steps of a round, in order. Each round status maps to one step.
// The server owns the state machine; this list is only for display.
export const STEPS = [
  { key: 'DRAFT', label: 'Preparing' },
  { key: 'OPEN', label: 'Answering' },
  { key: 'CLOSED', label: 'Comparing' },
  { key: 'REVEALED', label: 'Revealed' },
  { key: 'RESOLVING', label: 'Resolving' },
  { key: 'DONE', label: 'Done' },
];

/**
 * Index of the current step for a round status, or -1 when unknown.
 * @param {string} status
 */
export function stepIndexFor(status) {
  return STEPS.findIndex((step) => step.key === status);
}

/**
 * Horizontal progress track for the round lifecycle.
 *
 * The current step is marked by text ("Current step") and aria-current="step",
 * and finished steps by a check mark with the text "Completed", so color is
 * never the only signal. The track wraps onto more lines on narrow widths.
 *
 * Props:
 *  - status: round status (DRAFT, OPEN, CLOSED, REVEALED, RESOLVING, DONE)
 */
export default function StatusStepper({ status }) {
  const current = stepIndexFor(status);

  return (
    <ol className="sy-stepper" aria-label="Alignment progress">
      {STEPS.map((step, index) => {
        let stateName = 'upcoming';
        if (current >= 0 && index < current) stateName = 'done';
        else if (index === current) stateName = 'current';

        const hint =
          stateName === 'done' ? 'Completed' : stateName === 'current' ? 'Current step' : 'Not started';

        return (
          <li
            key={step.key}
            className={`sy-stepper__step sy-stepper__step--${stateName}`}
            aria-current={stateName === 'current' ? 'step' : undefined}
          >
            <span className="sy-stepper__marker" aria-hidden="true">
              {stateName === 'done' ? '\u2713' : index + 1}
            </span>
            <span className="sy-stepper__text">
              <span className="sy-stepper__label">{step.label}</span>
              <span className="sy-stepper__hint">{hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
