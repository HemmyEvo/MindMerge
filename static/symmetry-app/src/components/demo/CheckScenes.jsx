import { Chip, FakeButton, Part } from './DemoParts';

/** Scenes for phases 5 and 6: Test Check, Bug Check, Connections and Judge Mode. All text is made up. */

export function TestsScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Test Check for PAY-318</p>
      <Part name="input" active={highlight}>
        <p className="sy-demo__field-label">Reported tests</p>
        <div className="sy-demo__input sy-demo__input--area">
          Delayed success marks paid. Timeout sets FAILED. Retry creates new independent charge. Receipt includes PDF.
        </div>
      </Part>
      <Part name="labels" active={highlight}>
        <ul className="sy-demo__list">
          <li><Chip tone="green">COVERED</Chip> Delayed success marks payment paid</li>
          <li><Chip tone="amber">MISSING</Chip> Timeout keeps payment UNRESOLVED (no test yet)</li>
          <li><Chip tone="red">CONTRADICTS</Chip> Retry creates a new independent charge</li>
          <li><Chip tone="neutral">UNMATCHED</Chip> Receipt email includes ticket PDF</li>
        </ul>
      </Part>
    </div>
  );
}

export function BugScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Bug Check: BUG-512 Duplicate £180 charge after timeout</p>
      <Part name="reading" active={highlight}>
        <p className="sy-demo__field-label">The developer&apos;s private reading</p>
        <div className="sy-demo__input sy-demo__input--area">
          I assumed a 10s provider timeout meant FAILED, so clicking retry started a new payment attempt.
        </div>
      </Part>
      <Part name="report" active={highlight}>
        <p className="sy-demo__field-label">QA report</p>
        <p>Customer retried a timed-out £180 ticket checkout and was charged twice.</p>
      </Part>
      <Part name="verdict" active={highlight}>
        <p>
          <Chip tone="red">DIFFERENT</Chip> Developer expects FAILED on timeout. The agreed example keeps it UNRESOLVED.
        </p>
        <p className="sy-demo__muted">AI labels: SAME, DIFFERENT or UNCLEAR</p>
      </Part>
    </div>
  );
}

export function ConnectionsScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Connections</p>
      <Part name="status" active={highlight}>
        <p><Chip tone="amber">Not connected yet</Chip> No AI agent has called MindMerge.</p>
      </Part>
      <Part name="kiro" active={highlight}>
        <p className="sy-demo__field-label">Kiro guide: step 2 of 7</p>
        <p><strong>Copy the MCP server URL</strong></p>
        <p className="sy-demo__muted">The real page shows the URL for your site here.</p>
      </Part>
      <Part name="tools" active={highlight}>
        <p className="sy-demo__field-label">Five tools</p>
        <ul className="sy-demo__tags">
          <li>get_open_questions</li>
          <li>submit_answer</li>
          <li>get_agreed_examples</li>
          <li>report_tests</li>
          <li>get_test_check</li>
        </ul>
      </Part>
    </div>
  );
}

export function JudgeScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">MindMerge Challenge</p>
      <Part name="sandbox" active={highlight}>
        <p><Chip tone="ai">Sandbox</Chip> A sample story with simulated teammates.</p>
        <p className="sy-demo__muted">It never changes a real Jira issue.</p>
        <FakeButton primary>Start a practice alignment</FakeButton>
      </Part>
    </div>
  );
}
