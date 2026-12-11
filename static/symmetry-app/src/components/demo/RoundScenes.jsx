import { Chip, FakeButton, Part } from './DemoParts';

/** Scenes for phases 3 and 4: answering, the reveal and the agreed examples. All text is made up. */

export function AnsweringScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Question 1 of 3</p>
      <p><strong>What happens if the payment provider times out after 10 seconds on a £180 ticket order?</strong></p>
      <Part name="form" active={highlight}>
        <ul className="sy-demo__options">
          <li className="is-selected"><strong>A.</strong> Keep the payment UNRESOLVED, show Pending, and block duplicate charges.</li>
          <li><strong>B.</strong> Mark FAILED and start a new payment operation on retry.</li>
          <li><strong>C.</strong> Hold order until bank confirms via webhook.</li>
          <li><strong>D.</strong> Write your own answer (free text).</li>
        </ul>
        <p className="sy-demo__muted">Only you can see your answer.</p>
      </Part>
      <Part name="status" active={highlight}>
        <p className="sy-demo__field-label">Waiting for players: 3 of 5 done</p>
        <div className="sy-demo__meter">
          <span className="sy-demo__meter-fill" />
        </div>
        <p className="sy-demo__muted">Answers appear when everyone is done or the timer ends.</p>
      </Part>
    </div>
  );
}

export function RevealScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Reveal: question 1</p>
      <Part name="answers" active={highlight}>
        <ul className="sy-demo__list">
          <li><Chip tone="neutral">A</Chip> UNKNOWN state, show Pending, do not create a new charge.</li>
          <li><Chip tone="neutral">B</Chip> UNKNOWN state, reuse original operation safely.</li>
          <li><Chip tone="neutral">C</Chip> FAILED state, show Try again, new payment operation.</li>
          <li><Chip tone="neutral">D</Chip> FAILED state, mark failed and retry as new charge.</li>
          <li><Chip tone="neutral">E</Chip> Need the bank webhook confirmation window first.</li>
        </ul>
      </Part>
      <Part name="verdict" active={highlight}>
        <p>
          <Chip tone="red">DIFFERENT</Chip> A and B keep the charge UNRESOLVED; C and D treat timeout as FAILED and create a new charge.
        </p>
        <p className="sy-demo__muted">AI labels: AGREED, DIFFERENT or UNCLEAR (evidence: BUG-512)</p>
      </Part>
      <Part name="override" active={highlight}>
        <p className="sy-demo__field-label">Your decision</p>
        <div className="sy-demo__input">Override verdict: keep DIFFERENT</div>
      </Part>
    </div>
  );
}

export function ExamplesScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Resolve: question 1</p>
      <Part name="choice" active={highlight}>
        <ul className="sy-demo__options">
          <li className="is-selected">Keep payment UNRESOLVED; show Pending; do not create a duplicate charge</li>
          <li>Mark FAILED and start a new payment operation on retry</li>
        </ul>
      </Part>
      <Part name="gwt" active={highlight} className="sy-demo__code">
        <p><strong>Given</strong> a provider receives the £180 payment request</p>
        <p><strong>When</strong> the response does not arrive within 10 seconds</p>
        <p><strong>Then</strong> keep the payment UNRESOLVED, show Pending, and do not initiate a duplicate charge</p>
      </Part>
      <Part name="approve" active={highlight}>
        <div className="sy-demo__row">
          <FakeButton primary>Approve and save to PAY-318</FakeButton>
          <Chip tone="green">Only the PM can approve</Chip>
        </div>
      </Part>
    </div>
  );
}
