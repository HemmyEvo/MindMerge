import { useId } from 'react';
import ComingSoon from '../components/ComingSoon';
import { isEnabled } from '../lib/capabilities';

// Static preview of the five steps of a Judge Mode round (R-GP-16). Plain
// sample text only: nothing here is read from, or written to, Jira.
const SAMPLE_STEPS = [
  { title: 'Load the sample story', detail: 'A built-in story with acceptance criteria and sample context.' },
  { title: 'Read the questions', detail: 'Three to five "what happens if..." scenarios about the story.' },
  { title: 'Answer privately', detail: 'You answer; simulated teammates answer too. Nobody sees the others yet.' },
  { title: 'Reveal the differences', detail: 'Answers are grouped as AGREED, DIFFERENT, or UNCLEAR, with evidence.' },
  { title: 'Review the examples', detail: 'See the Given / When / Then examples the team would approve.' },
];

/** Judge Mode screen (placeholder). Takes no props and calls no resolver. */
export default function JudgeView() {
  const hintId = useId();

  // When the backend exists, flip `judgeMode` in lib/capabilities.js and render
  // the connected component here instead of the placeholder. The route, heading
  // and layout stay the same (R-GP-13.4). Nothing is created, read or reset
  // while the capability is off (R-GP-16.3).
  if (isEnabled('judgeMode')) return null;

  return (
    <ComingSoon
      title="Judge Mode"
      summary="Judge Mode is a sandbox round with sample data and simulated teammates. You can try the whole blind round in under a minute."
      bullets={[
        'Sandbox, nothing is written to Jira.',
        'No setup and no invitations are needed.',
        'The round can be reset and started again.',
      ]}
      whatItNeeds="The Judge Mode backend. It is not built yet, so nothing here is saved or sent."
      exampleLabel="Preview of the five steps, not real data"
      example={
        <ol className="sy-soon-sample">
          {SAMPLE_STEPS.map((step, index) => (
            <li key={step.title} className="sy-soon-sample__row sy-soon-sample__row--neutral">
              <div className="sy-soon-sample__top">
                <span className="sy-soon-sample__title">
                  {index + 1}. {step.title}
                </span>
              </div>
              <p className="sy-soon-sample__detail">{step.detail}</p>
            </li>
          ))}
        </ol>
      }
    >
      <p className="sy-soon__needs">Sandbox, nothing is written to Jira</p>
      <div>
        {/* Announced as unavailable, but never focusable and never clickable. */}
        <button
          type="button"
          className="sy-btn sy-btn--primary"
          disabled
          aria-disabled="true"
          tabIndex={-1}
          aria-describedby={hintId}
        >
          Start demo
        </button>{' '}
        <button
          type="button"
          className="sy-btn sy-btn--secondary"
          disabled
          aria-disabled="true"
          tabIndex={-1}
          aria-describedby={hintId}
        >
          Reset
        </button>
        <p id={hintId} className="sy-soon__hint">
          Not available yet.
        </p>
      </div>
    </ComingSoon>
  );
}
