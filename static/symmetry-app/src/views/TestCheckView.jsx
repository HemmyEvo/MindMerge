import ComingSoon, { DisabledField } from '../components/ComingSoon';
import Chip from '../components/Chip';
import { isEnabled } from '../lib/capabilities';

// Static sample data for the placeholder. Sorted as the connected screen will
// sort it: CONTRADICTS, MISSING, COVERED, then UNMATCHED tests (R-GP-14.2).
const SAMPLE_EXAMPLES = [
  {
    label: 'CONTRADICTS',
    tone: 'danger',
    title: 'Expired coupon is rejected at checkout',
    detail: 'Test "Expired coupon still applies" expects the opposite of the agreed Then.',
  },
  {
    label: 'MISSING',
    tone: 'warning',
    title: 'Two coupons in one order: only the larger one applies',
    detail: 'No reported test covers this example.',
  },
  {
    label: 'COVERED',
    tone: 'success',
    title: 'Valid coupon lowers the total by its percentage',
    detail: 'Matched by "Apply 10% coupon to cart".',
  },
];
const SAMPLE_UNMATCHED = [
  { title: 'Checkout page loads in under 2 seconds', detail: 'Matches no agreed example.' },
];

/** Test Check screen (placeholder). Takes no props and calls no resolver. */
export default function TestCheckView() {
  // When the backend exists, flip `testCheck` in lib/capabilities.js and render
  // the connected component here instead of the placeholder, for example:
  //   if (isEnabled('testCheck')) return <TestCheckConnected />;
  // The route, heading and layout stay the same (R-GP-13.4).
  if (isEnabled('testCheck')) return null;

  return (
    <ComingSoon
      title="Test Check"
      summary="Symmetry will match the tests your team reports against the agreed examples of a story."
      bullets={[
        'Each agreed example is marked COVERED, MISSING, or CONTRADICTS.',
        'Each reported test that matches no example is marked UNMATCHED.',
        'You can override any label, and every label shows its evidence.',
      ]}
      whatItNeeds="The test matching backend. It is not built yet, so nothing here is saved or sent."
      example={
        <ul className="sy-soon-sample">
          <li>
            <h3 className="sy-soon-sample__heading">Agreed examples</h3>
          </li>
          {SAMPLE_EXAMPLES.map((row) => (
            <li key={row.title} className={`sy-soon-sample__row sy-soon-sample__row--${row.tone}`}>
              <div className="sy-soon-sample__top">
                <Chip tone={row.tone}>{row.label}</Chip>
                <span className="sy-soon-sample__title">{row.title}</span>
              </div>
              <p className="sy-soon-sample__detail">{row.detail}</p>
            </li>
          ))}
          <li>
            <h3 className="sy-soon-sample__heading">Reported tests with no matching example</h3>
          </li>
          {SAMPLE_UNMATCHED.map((row) => (
            <li key={row.title} className="sy-soon-sample__row sy-soon-sample__row--neutral">
              <div className="sy-soon-sample__top">
                <Chip tone="neutral">UNMATCHED</Chip>
                <span className="sy-soon-sample__title">{row.title}</span>
              </div>
              <p className="sy-soon-sample__detail">{row.detail}</p>
            </li>
          ))}
        </ul>
      }
      formTitle="Report a test (not available yet)"
      form={
        <>
          <DisabledField label="Name" />
          <DisabledField label="Description" multiline />
          <DisabledField label="Steps" multiline />
          <DisabledField label="Expected" multiline />
        </>
      }
      note={
        <>
          AI agents will report tests with the <code>report_tests</code> tool and read results with{' '}
          <code>get_test_check</code>.
        </>
      }
    />
  );
}
