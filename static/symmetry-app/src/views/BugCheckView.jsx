import ComingSoon, { DisabledField } from '../components/ComingSoon';
import Chip from '../components/Chip';
import { isEnabled } from '../lib/capabilities';

// Static sample data for the placeholder (R-GP-15.2). Nothing here is real.
const SAMPLE_DEVELOPER_READING =
  'The discount code field is broken: it accepts a code but the total does not change.';
const SAMPLE_QA_REPORT =
  'An expired code is accepted at checkout. The agreed example says an expired code must be rejected.';
const SAMPLE_PROMPT =
  'The developer is looking at a different problem than QA reported. Talk before work starts.';

/** Bug Check screen (placeholder). Takes no props and calls no resolver. */
export default function BugCheckView() {
  // When the backend exists, flip `bugCheck` in lib/capabilities.js and render
  // the connected component here instead of the placeholder, for example:
  //   if (isEnabled('bugCheck')) return <BugCheckConnected />;
  // The route, heading and layout stay the same (R-GP-13.4).
  if (isEnabled('bugCheck')) return null;

  return (
    <ComingSoon
      title="Bug Check"
      summary="Before starting work on a bug, the developer will write a private reading of what is broken. Symmetry will compare it with the QA report and the agreed examples."
      bullets={[
        'The developer writes the reading privately, before any work starts.',
        'The result is SAME, DIFFERENT, or UNCLEAR.',
        'DIFFERENT and UNCLEAR results ask the team to clarify before work is wasted.',
      ]}
      whatItNeeds="The bug comparison backend. It is not built yet, so nothing here is saved or sent."
      example={
        <ul className="sy-soon-sample">
          <li>
            <h3 className="sy-soon-sample__heading">Developer reading</h3>
          </li>
          <li className="sy-soon-sample__row sy-soon-sample__row--neutral">
            <p className="sy-soon-sample__detail">{SAMPLE_DEVELOPER_READING}</p>
          </li>
          <li>
            <h3 className="sy-soon-sample__heading">QA report</h3>
          </li>
          <li className="sy-soon-sample__row sy-soon-sample__row--neutral">
            <p className="sy-soon-sample__detail">{SAMPLE_QA_REPORT}</p>
          </li>
          <li>
            <h3 className="sy-soon-sample__heading">Result</h3>
          </li>
          <li className="sy-soon-sample__row sy-soon-sample__row--warning">
            <div className="sy-soon-sample__top">
              <Chip tone="warning">DIFFERENT</Chip>
              <span className="sy-soon-sample__title">Clarify before starting</span>
            </div>
            <p className="sy-soon-sample__detail">{SAMPLE_PROMPT}</p>
          </li>
        </ul>
      }
      formTitle="Write your reading (not available yet)"
      form={
        <>
          <DisabledField label="Bug" />
          <DisabledField label="Your reading of what is broken" multiline />
        </>
      }
      note="The form is unavailable until the bug comparison backend exists."
    />
  );
}
