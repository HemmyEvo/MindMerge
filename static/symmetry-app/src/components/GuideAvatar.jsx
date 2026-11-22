import { useTyping } from '../hooks/useTyping';
import Button from './Button';
import '../styles/Walkthrough.css';

/**
 * The guide: a small robot face drawn as inline SVG (no image file, no URL),
 * with a speech bubble that "types" the narration (R-GP-15.9, 15.10, 15.11).
 *
 * Props:
 *  - narration: the full text the guide says
 *  - pose: 'idle' | 'pointing' | 'thinking' | 'celebrating' (the pose when not talking)
 *  - resetKey: changes for each new step and for Replay, which restarts the typing
 *  - paused: boolean, freezes the typing
 *  - reduced: boolean, prefers-reduced-motion. Shows all the text at once
 *
 * While text is typing the robot is in the "talking" state. CSS moves the
 * mouth and bobs the robot only when the user has not asked for less motion.
 *
 * Screen readers: the visible bubble text is hidden from them (it changes every
 * 30 ms). A separate polite live region holds the whole narration and changes
 * once per step, so it is announced once, not letter by letter.
 */
export default function GuideAvatar({ narration, pose = 'idle', resetKey, paused = false, reduced = false }) {
  const { shown, done, skip } = useTyping(narration, { reduced, paused, resetKey });
  const state = !done && !paused ? 'talking' : pose;

  return (
    <div className="sy-guide">
      <svg
        className="sy-avatar"
        data-state={state}
        viewBox="0 0 120 150"
        role="img"
        aria-label="Symmetry guide robot"
        focusable="false"
      >
        <g className="sy-avatar__bob">
          <line className="sy-avatar__stem" x1="60" y1="14" x2="60" y2="28" />
          <circle className="sy-avatar__bulb" cx="60" cy="10" r="5" />
          <rect className="sy-avatar__head" x="22" y="26" width="76" height="62" rx="22" />
          <rect className="sy-avatar__face" x="30" y="36" width="60" height="42" rx="14" />
          <g className="sy-avatar__eyes">
            <circle className="sy-avatar__eye" cx="47" cy="55" r="5" />
            <circle className="sy-avatar__eye" cx="73" cy="55" r="5" />
          </g>
          <circle className="sy-avatar__cheek" cx="38" cy="67" r="4" />
          <circle className="sy-avatar__cheek" cx="82" cy="67" r="4" />
          <path className="sy-avatar__smile" d="M50 67 Q60 76 70 67" />
          <ellipse className="sy-avatar__mouth" cx="60" cy="69" rx="7" ry="5" />
          <rect className="sy-avatar__torso" x="34" y="92" width="52" height="40" rx="16" />
          <circle className="sy-avatar__chest" cx="60" cy="112" r="6" />
          <g className="sy-avatar__arm sy-avatar__arm--left">
            <line x1="34" y1="102" x2="20" y2="120" />
          </g>
          <g className="sy-avatar__arm sy-avatar__arm--right">
            <line x1="86" y1="102" x2="100" y2="120" />
          </g>
        </g>
        <g className="sy-avatar__thought">
          <circle cx="92" cy="22" r="2.5" />
          <circle cx="101" cy="14" r="3.5" />
          <circle cx="111" cy="6" r="4.5" />
        </g>
        <g className="sy-avatar__sparks">
          <path d="M12 34 l3 6 l6 3 l-6 3 l-3 6 l-3 -6 l-6 -3 l6 -3 z" />
          <path d="M106 44 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2 z" />
        </g>
      </svg>

      {/* A click anywhere on the bubble finishes the typing (a mouse shortcut).
          Keyboard users have the "Skip typing" button. */}
      <div className="sy-bubble" onClick={done ? undefined : skip}>
        {/* The ghost has the full text but is invisible. It reserves the final
            height, so the bubble does not grow while the text is typed. */}
        <p className="sy-bubble__ghost" aria-hidden="true">{narration}</p>
        <p className="sy-bubble__text" aria-hidden="true">
          {shown}
          {done ? null : <span className="sy-bubble__caret" />}
        </p>
      </div>
      <div className="sy-guide__actions">
        <Button size="sm" variant="subtle" onClick={skip} disabled={done}>
          Skip typing
        </Button>
      </div>

      {/* One announcement per step: the text only changes when the step changes. */}
      <p className="sy-sr-only" role="status" aria-live="polite">
        {narration}
      </p>
    </div>
  );
}
