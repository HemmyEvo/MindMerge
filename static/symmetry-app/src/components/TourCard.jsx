import Button from './Button';
import '../styles/TourEngine.css';

/**
 * The card shared by both tour modes (R-GP-10.2, 10.3, 11.4).
 *
 * It shows the title, the "Step N of M" label, a body slot and the controls.
 * It knows nothing about step data: the caller passes the body as children.
 *
 * Props:
 *  - title, label: heading text and the step counter text
 *  - headingId: id of the heading, used as the accessible name of the card
 *  - controls: { canBack, showNext, showFinish, showSkip } from controlsFor
 *  - onBack, onNext, onSkip: button handlers (Finish also calls onNext, because
 *    Next on the last step behaves as Finish)
 *  - onRestart: optional; shows a "Restart" button when given
 *  - cardRef, className, role, onKeyDown: focus, layout and keyboard hooks
 *  - children: the step body
 */
export default function TourCard({
  title,
  label,
  headingId,
  controls,
  onBack,
  onNext,
  onSkip,
  onRestart,
  cardRef,
  className = '',
  role,
  onKeyDown,
  children,
}) {
  const classes = ['sy-tour-card', className].filter(Boolean).join(' ');
  const isDialog = role === 'dialog';

  return (
    <section
      ref={cardRef}
      className={classes}
      role={role}
      aria-modal={isDialog ? 'true' : undefined}
      aria-labelledby={headingId}
      // -1 lets the engine move focus onto the card without adding a tab stop.
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <p className="sy-tour-card__count">{label}</p>
      <h2 id={headingId} className="sy-tour-card__title">
        {title}
      </h2>
      <div className="sy-tour-card__body">{children}</div>
      <div className="sy-tour-card__controls">
        <Button size="sm" variant="secondary" onClick={onBack} disabled={!controls.canBack}>
          Back
        </Button>
        {controls.showNext ? (
          <Button size="sm" variant="primary" onClick={onNext}>
            Next
          </Button>
        ) : null}
        {controls.showFinish ? (
          <Button size="sm" variant="primary" onClick={onNext}>
            Finish
          </Button>
        ) : null}
        {controls.showSkip ? (
          <Button size="sm" variant="subtle" onClick={onSkip}>
            Skip
          </Button>
        ) : null}
        {onRestart ? (
          <Button size="sm" variant="subtle" onClick={onRestart}>
            Restart
          </Button>
        ) : null}
      </div>
    </section>
  );
}
