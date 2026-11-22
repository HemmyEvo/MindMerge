import { Chip, FakeButton, Part } from './DemoParts';

/** Scenes for phases 5 and 6: Test Check, Bug Check, Connections and Judge Mode. All text is made up. */

export function TestsScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Test Check for DEMO-1</p>
      <Part name="input" active={highlight}>
        <p className="sy-demo__field-label">Reported tests</p>
        <div className="sy-demo__input sy-demo__input--area">
          Expired link shows a message. Link works for 24 hours. Footer shows the logo.
        </div>
      </Part>
      <Part name="labels" active={highlight}>
        <ul className="sy-demo__list">
          <li><Chip tone="green">COVERED</Chip> Expired link shows a message</li>
          <li><Chip tone="amber">MISSING</Chip> Used link cannot open again (no test yet)</li>
          <li><Chip tone="red">CONTRADICTS</Chip> Link works for 24 hours</li>
          <li><Chip tone="neutral">UNMATCHED</Chip> Footer shows the logo</li>
        </ul>
      </Part>
    </div>
  );
}

export function BugScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Bug Check: Reset link fails after 90 minutes</p>
      <Part name="reading" active={highlight}>
        <p className="sy-demo__field-label">The developer&apos;s private reading</p>
        <div className="sy-demo__input sy-demo__input--area">I think the link should last 24 hours, so this is a bug.</div>
      </Part>
      <Part name="report" active={highlight}>
        <p className="sy-demo__field-label">QA report</p>
        <p>The link stopped working after 90 minutes.</p>
      </Part>
      <Part name="verdict" active={highlight}>
        <p>
          <Chip tone="red">DIFFERENT</Chip> The developer expects 24 hours. The agreed example says 1 hour.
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
        <p><Chip tone="amber">Not connected yet</Chip> No AI agent has called Symmetry.</p>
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
      <p className="sy-demo__label">Judge Mode</p>
      <Part name="sandbox" active={highlight}>
        <p><Chip tone="ai">Sandbox</Chip> A sample story with simulated teammates.</p>
        <p className="sy-demo__muted">It never changes a real Jira issue.</p>
        <FakeButton primary>Start a practice round</FakeButton>
      </Part>
    </div>
  );
}
