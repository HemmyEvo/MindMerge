import { Chip, FakeButton, Part, StoryLine } from './DemoParts';

/** Scenes for phases 1 and 2: the welcome picture and the Start round screens. All text is made up. */

export function WelcomeScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <Part name="story" active={highlight}>
        <StoryLine />
        <p className="sy-demo__muted">Acceptance criteria: the customer gets a reset link by email.</p>
      </Part>
      <Part name="gap" active={highlight}>
        <p className="sy-demo__label">What each person silently assumed</p>
        <ul className="sy-demo__list">
          <li><Chip tone="blue">PM</Chip> The link works for 24 hours.</li>
          <li><Chip tone="amber">Dev</Chip> The link works for 1 hour.</li>
          <li><Chip tone="neutral">QA</Chip> It was never written down.</li>
        </ul>
      </Part>
      <Part name="blind" active={highlight}>
        <p className="sy-demo__lock">
          <Chip tone="ai">Blind round</Chip> Answers stay hidden until everyone is done.
        </p>
      </Part>
    </div>
  );
}

export function StoryDropdownScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Start a round</p>
      <Part name="dropdown" active={highlight}>
        <p className="sy-demo__field-label">Story</p>
        <div className="sy-demo__input">DEMO-1 Customer can reset password</div>
        <ul className="sy-demo__options">
          <li className="is-selected">DEMO-1 Customer can reset password</li>
          <li>DEMO-2 Export a report as CSV</li>
          <li>DEMO-3 Add a dark mode toggle</li>
        </ul>
      </Part>
      <Part name="start-button" active={highlight}>
        <FakeButton primary>Start round</FakeButton>
      </Part>
      <Part name="risk" active={highlight}>
        <p className="sy-demo__note">
          <Chip tone="amber">Risk check</Chip> The story does not say how long the reset link works.
        </p>
      </Part>
    </div>
  );
}

export function QuestionsScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Questions written by the AI (3 of 3)</p>
      <Part name="question" active={highlight} className="sy-demo__card">
        <p><strong>Q1.</strong> What happens if the customer opens the reset link after 2 hours?</p>
        <Part name="sources" active={highlight}>
          <p className="sy-demo__muted">Source: acceptance criteria of DEMO-1</p>
        </Part>
      </Part>
      <div className="sy-demo__card">
        <p><strong>Q2.</strong> What happens if the same link is used twice?</p>
      </div>
      <div className="sy-demo__card">
        <p><strong>Q3.</strong> What happens if the email address is not registered?</p>
      </div>
    </div>
  );
}

export function ApproveScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Approve the questions</p>
      <Part name="time-limit" active={highlight}>
        <p className="sy-demo__field-label">Time limit</p>
        <div className="sy-demo__row">
          <div className="sy-demo__input sy-demo__input--short">24</div>
          <div className="sy-demo__input sy-demo__input--short">hours</div>
          <Chip tone="neutral">5 minutes to 30 days</Chip>
        </div>
      </Part>
      <Part name="invite" active={highlight}>
        <p className="sy-demo__field-label">Invite players</p>
        <div className="sy-demo__row">
          <Chip tone="blue">PM</Chip>
          <Chip tone="blue">DEV</Chip>
          <Chip tone="blue">QA</Chip>
          <Chip tone="ai">AI</Chip>
        </div>
        <p className="sy-demo__muted">The AI role needs a connected MCP.</p>
      </Part>
      <FakeButton primary>Approve and invite</FakeButton>
    </div>
  );
}
