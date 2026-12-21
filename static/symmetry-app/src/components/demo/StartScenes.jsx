import { Chip, FakeButton, Part, StoryLine } from './DemoParts';

/** Scenes for phases 1 and 2: the welcome picture and the Start alignment screens. All text is made up. */

export function WelcomeScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <Part name="story" active={highlight}>
        <StoryLine />
        <p className="sy-demo__muted">
          Acceptance criteria: if the payment fails, show an error and let the customer try again.
        </p>
      </Part>
      <Part name="gap" active={highlight}>
        <p className="sy-demo__label">What each person silently assumed</p>
        <ul className="sy-demo__list">
          <li><Chip tone="blue">PM</Chip> Keep it pending until the bank confirms.</li>
          <li><Chip tone="amber">Dev</Chip> Mark it failed and create a new payment on retry.</li>
          <li><Chip tone="neutral">QA</Chip> Retry the original operation safely.</li>
        </ul>
      </Part>
      <Part name="blind" active={highlight}>
        <p className="sy-demo__lock">
          <Chip tone="ai">Blind alignment</Chip> Answers stay hidden until everyone is done.
        </p>
      </Part>
    </div>
  );
}

export function StoryDropdownScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Start alignment</p>
      <Part name="dropdown" active={highlight}>
        <p className="sy-demo__field-label">Story</p>
        <div className="sy-demo__input">PAY-318 Retry failed payment at checkout</div>
        <ul className="sy-demo__options">
          <li className="is-selected">PAY-318 Retry failed payment at checkout</li>
          <li>PAY-142 Saved card expires before Pay</li>
          <li>CHK-90 Apply promo code at checkout</li>
        </ul>
      </Part>
      <Part name="start-button" active={highlight}>
        <div className="sy-demo__row">
          <FakeButton primary>Start alignment</FakeButton>
          <FakeButton>Skip (reason modal)</FakeButton>
        </div>
      </Part>
      <Part name="risk" active={highlight}>
        <p className="sy-demo__note">
          <Chip tone="amber">Risk check</Chip> Undefined outcome after a payment-provider timeout (linked BUG-512, BUG-488).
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
        <p><strong>Q1.</strong> What happens if the payment provider times out after 10 seconds on a £180 ticket order?</p>
        <Part name="sources" active={highlight}>
          <p className="sy-demo__muted">Source: acceptance criteria of PAY-318 and BUG-512</p>
        </Part>
      </Part>
      <div className="sy-demo__card">
        <p><strong>Q2.</strong> What happens when the customer retries while the first charge is unresolved?</p>
      </div>
      <div className="sy-demo__card">
        <p><strong>Q3.</strong> What status message appears if the bank confirms late?</p>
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
        <p className="sy-demo__muted">Human dropdown: PM, DEV, QA (auto-filled from Settings). AI joins via MCP &amp; gets a direct alignment email link.</p>
      </Part>
      <FakeButton primary>Approve and invite</FakeButton>
    </div>
  );
}
