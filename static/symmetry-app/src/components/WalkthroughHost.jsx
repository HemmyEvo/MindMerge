import { useCallback, useEffect, useId, useRef } from 'react';
import { useReducedMotion } from '../hooks/useTyping';
import { useWalkthrough } from '../hooks/useWalkthrough';
import { PHASES } from '../lib/walkthroughPhases';
import Button from './Button';
import GuideAvatar from './GuideAvatar';
import DemoScene from './demo/DemoScene';
import '../styles/Walkthrough.css';

const FINAL_NARRATION =
  "That's everything! Next, pick a real story on the Start page, or connect an AI agent on the Connections page. You can come back to me from the Help page any time.";

/**
 * The demo walkthrough: a full-screen dialog with a guide and made-up screens
 * (R-GP-15.1 to 15.16).
 *
 * Props:
 *  - onClose(): called once when the dialog closes (Close button or Escape)
 *  - onGoStart(), onGoConnect(): optional. When given, the final screen shows
 *    "Go to Start an intent alignment" and "Connect AI"
 *
 * Why a native <dialog> opened with showModal(): the browser then keeps Tab
 * inside the dialog (a focus trap), makes the rest of the page inert, and
 * sends Escape as a "cancel" event. We turn that into a normal close.
 *
 * The walkthrough calls no resolver and saves nothing. All content is fixed
 * demo data from lib/walkthroughPhases.js and components/demo/.
 */
export default function WalkthroughHost({ onClose, onGoStart, onGoConnect }) {
  const dialogRef = useRef(null);
  const closedRef = useRef(false);
  const titleId = useId();
  const reduced = useReducedMotion();
  const w = useWalkthrough();

  // Close once, whichever way it happens (button, Escape, unmount).
  const requestClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (typeof onClose === 'function') onClose();
  }, [onClose]);

  // Open as a full-screen modal on mount and lock outer document scroll so the
  // Forge iframe fits the viewport cleanly instead of creating a huge scroll.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    closedRef.current = false;
    document.documentElement.classList.add('sy-walk-open');
    if (!dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
    return () => {
      document.documentElement.classList.remove('sy-walk-open');
      // Unmounting must not report a second close.
      closedRef.current = true;
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
    };
  }, []);

  // Put focus on the main button when the dialog opens and when the final
  // screen appears (the Next button is gone by then).
  useEffect(() => {
    const dialog = dialogRef.current;
    const target = dialog && dialog.querySelector('[data-autofocus]');
    if (target && typeof target.focus === 'function') target.focus();
  }, [w.finished]);

  // Escape arrives as "cancel". Handle it ourselves so there is one close path.
  const handleCancel = (event) => {
    event.preventDefault();
    requestClose();
  };

  const { position, beat } = w;
  const resetKey = `${beat.id}:${w.replayCount}`;
  const currentPhase = w.finished ? PHASES.length : position.phaseIndex;

  return (
    <dialog
      ref={dialogRef}
      className="sy-walk"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onKeyDown={w.onKeyDown}
    >
      <div className="sy-walk__panel">
        <header className="sy-walk__head">
          <div className="sy-walk__heading">
            <h2 id={titleId} className="sy-walk__title">Guided walkthrough</h2>
            <p className="sy-walk__count">{w.finished ? 'All done' : position.label}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={requestClose}>
            Close
          </Button>
        </header>

        <ol className="sy-walk__stepper" aria-label="Phases">
          {PHASES.map((phase, i) => {
            const state = i === currentPhase ? 'is-current' : i < currentPhase ? 'is-done' : '';
            return (
              <li key={phase.id} className="sy-walk__stepper-item">
                <button
                  type="button"
                  className={`sy-walk__dot-button ${state}`}
                  aria-label={`Phase ${i + 1} of ${PHASES.length}: ${phase.title}`}
                  aria-current={i === currentPhase ? 'step' : undefined}
                  onClick={() => w.jumpToPhase(i)}
                >
                  <span className="sy-walk__dot" aria-hidden="true" />
                  <span className="sy-walk__dot-label" aria-hidden="true">{phase.title}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {w.finished ? (
          <div className="sy-walk__final">
            <GuideAvatar
              narration={FINAL_NARRATION}
              pose="celebrating"
              resetKey="final"
              reduced={reduced}
            />
            <div className="sy-walk__final-actions">
              {onGoStart ? (
                <Button variant="primary" onClick={onGoStart} data-autofocus="true">
                  Go to Start an intent alignment
                </Button>
              ) : null}
              {onGoConnect ? (
                <Button variant="secondary" onClick={onGoConnect}>
                  Connect AI
                </Button>
              ) : null}
              <Button variant="subtle" onClick={w.restart}>
                Replay the walkthrough
              </Button>
            </div>
          </div>
        ) : (
          <div className="sy-walk__body">
            <section className="sy-walk__guide" aria-label="Your guide">
              <p className="sy-walk__phase">{position.phaseTitle}</p>
              <h3 className="sy-walk__beat-title">{beat.title}</h3>
              <GuideAvatar
                narration={beat.text}
                pose={beat.avatar}
                resetKey={resetKey}
                paused={w.paused}
                reduced={reduced}
              />
            </section>
            <div className="sy-walk__stage">
              <DemoScene scene={beat.scene} highlight={beat.highlight} />
            </div>
          </div>
        )}

        <footer className="sy-walk__controls">
          <Button variant="secondary" onClick={w.back} disabled={w.isFirst && !w.finished}>
            Back
          </Button>
          {w.finished ? (
            <Button variant="primary" onClick={requestClose} data-autofocus={onGoStart ? undefined : 'true'}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="subtle" onClick={w.togglePause}>
                {w.paused ? 'Resume' : 'Pause'}
              </Button>
              <Button variant="subtle" onClick={w.replay}>
                Replay
              </Button>
              <Button variant="subtle" onClick={w.skipPhase}>
                Skip phase
              </Button>
              <Button variant="primary" onClick={w.next} data-autofocus="true">
                {w.isLast ? 'Finish' : 'Next'}
              </Button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
}
