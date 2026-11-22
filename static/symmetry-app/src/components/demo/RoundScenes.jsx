import { Chip, FakeButton, Part } from './DemoParts';

/** Scenes for phases 3 and 4: answering, the reveal and the agreed examples. All text is made up. */

export function AnsweringScene({ highlight }) {
  return (
    <div className="sy-demo__stack">
      <p className="sy-demo__label">Question 1 of 3</p>
      <p><strong>What happens if the customer opens the reset link after 2 hours?</strong></p>
      <Part name="form" active={highlight}>
        <div className="sy-demo__input sy-demo__input--area">The page says the link expired and offers to send a new one.</div>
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
          <li><Chip tone="neutral">A</Chip> Expired after 1 hour.</li>
          <li><Chip tone="neutral">B</Chip> Expired after 1 hour.</li>
          <li><Chip tone="neutral">C</Chip> Still works for 24 hours.</li>
          <li><Chip tone="neutral">D</Chip> Expired after 1 hour.</li>
          <li><Chip tone="neutral">E</Chip> I am not sure.</li>
        </ul>
      </Part>
      <Part name="verdict" active={highlight}>
        <p>
          <Chip tone="red">DIFFERENT</Chip> C expects 24 hours, A, B and D expect 1 hour.
        </p>
        <p className="sy-demo__muted">AI labels: AGREED, DIFFERENT or UNCLEAR</p>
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
          <li className="is-selected">The link works for 1 hour</li>
          <li>The link works for 24 hours</li>
        </ul>
      </Part>
      <Part name="gwt" active={highlight} className="sy-demo__code">
        <p><strong>Given</strong> a reset link was sent 2 hours ago</p>
        <p><strong>When</strong> the customer opens the link</p>
        <p><strong>Then</strong> the page says the link has expired</p>
      </Part>
      <Part name="approve" active={highlight}>
        <div className="sy-demo__row">
          <FakeButton primary>Approve and save to DEMO-1</FakeButton>
          <Chip tone="green">Only the PM can approve</Chip>
        </div>
      </Part>
    </div>
  );
}
