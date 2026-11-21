import { useState } from 'react';
import '../styles/ComingSoon.css';
import Banner from '../components/Banner';
import Chip from '../components/Chip';
import PageHead from '../components/PageHead';
import Tabs from '../components/Tabs';
import { isEnabled } from '../lib/capabilities';

// Shared screen for Test Check and Bug Check. Both routes render ChecksScreen;
// only the tab selected first differs, so Bug Check stays reachable from Test
// Check as a sibling tab. It is static: the only state is the selected tab, and
// it calls no resolver (R-GP-25.10, R-GP-25.27). Nothing here is real data.

const TEST_ROWS = [
  {
    tag: 'CONTRADICTS',
    tone: 'danger',
    test: 'Expired coupon still applies',
    example: 'Expired coupon is rejected at checkout',
  },
  {
    tag: 'MISSING',
    tone: 'warning',
    test: 'No reported test',
    example: 'Two coupons in one order: only the larger one applies',
  },
  {
    tag: 'COVERED',
    tone: 'success',
    test: 'Apply 10% coupon to cart',
    example: 'Valid coupon lowers the total by its percentage',
  },
  {
    tag: 'UNMATCHED',
    tone: 'neutral',
    test: 'Checkout page loads in under 2 seconds',
    example: 'No matching agreed example',
  },
];

const BUG_ROWS = [
  {
    source: 'Developer reading',
    text: 'The discount code field is broken: it accepts a code but the total does not change.',
  },
  { source: 'QA report', text: 'An expired code is accepted at checkout.' },
  { source: 'Agreed example', text: 'An expired code is rejected at checkout with a clear message.' },
];
const BUG_VERDICT = {
  tag: 'DIFFERENT',
  tone: 'warning',
  text: 'The developer is looking at a different problem than QA reported. Talk before work starts.',
};

// The capability "Coming soon" notice stays visible while the flag is off.
function SoonNotice({ text }) {
  return (
    <Banner tone="info" title="Coming soon">
      {text}
    </Banner>
  );
}

function TestCheckPanel() {
  return (
    <div className="sy-checks__panel">
      <SoonNotice text="The test matching backend is not built yet, so nothing here is saved or sent." />
      <Banner tone="warning" title="Example, not real data">
        This table shows how reported tests will be compared with the agreed examples.
      </Banner>
      <div className="sy-checks__tablewrap">
        <table className="sy-checks__table">
          <caption className="sy-checks__caption">
            Example: reported tests compared with agreed examples
          </caption>
          <thead>
            <tr>
              <th scope="col">Result</th>
              <th scope="col">Reported test</th>
              <th scope="col">Agreed example</th>
            </tr>
          </thead>
          <tbody>
            {TEST_ROWS.map((row) => (
              <tr key={row.tag} className={`sy-checks__row sy-checks__row--${row.tone}`}>
                <th scope="row">
                  <Chip tone={row.tone}>{row.tag}</Chip>
                </th>
                <td>{row.test}</td>
                <td>{row.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sy-checks__note">
        AI agents will report tests with the <code>report_tests</code> tool and read results with{' '}
        <code>get_test_check</code>.
      </p>
    </div>
  );
}

function BugCheckPanel() {
  return (
    <div className="sy-checks__panel">
      <SoonNotice text="The bug comparison backend is not built yet, so nothing here is saved or sent." />
      <Banner tone="warning" title="Example, not real data">
        This comparison shows how the developer&apos;s private reading will be checked against the QA
        report and the agreed example.
      </Banner>
      <div className="sy-checks__tablewrap">
        <table className="sy-checks__table">
          <caption className="sy-checks__caption">
            Example: developer reading compared with the QA report and the agreed example
          </caption>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Reading</th>
            </tr>
          </thead>
          <tbody>
            {BUG_ROWS.map((row) => (
              <tr key={row.source} className="sy-checks__row sy-checks__row--neutral">
                <th scope="row">{row.source}</th>
                <td>{row.text}</td>
              </tr>
            ))}
            <tr className={`sy-checks__row sy-checks__row--${BUG_VERDICT.tone}`}>
              <th scope="row">
                <Chip tone={BUG_VERDICT.tone}>{BUG_VERDICT.tag}</Chip>
              </th>
              <td>{BUG_VERDICT.text}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="sy-checks__note">The result is SAME, DIFFERENT, or UNCLEAR.</p>
    </div>
  );
}

/**
 * Test Check / Bug Check screen.
 * Props:
 *  - initialTab: 'test' (default) or 'bug'. The tab selected first.
 * When a backend exists, flip its flag in lib/capabilities.js and render the
 * connected panel instead of the static one (R-GP-13.4).
 */
export function ChecksScreen({ initialTab = 'test' }) {
  const [tab, setTab] = useState(initialTab === 'bug' ? 'bug' : 'test');

  // Connected panels do not exist yet, so a flag flipped early renders an empty panel.
  const tabs = [
    { id: 'test', label: 'Test Check', content: isEnabled('testCheck') ? null : <TestCheckPanel /> },
    { id: 'bug', label: 'Bug Check', content: isEnabled('bugCheck') ? null : <BugCheckPanel /> },
  ];

  return (
    <div className="sy-checks">
      <PageHead
        eyebrow="Right way"
        title={tab === 'bug' ? 'Bug Check' : 'Test Check'}
        subtitle={
          tab === 'bug'
            ? 'Compare the developer reading with the QA report and the agreed examples.'
            : 'Match reported tests against the agreed examples of a story.'
        }
      />
      <Tabs tabs={tabs} label="Test Check and Bug Check" value={tab} onChange={setTab} />
    </div>
  );
}

/** Test Check route. Takes no props and calls no resolver. */
export default function TestCheckView() {
  return <ChecksScreen initialTab="test" />;
}
