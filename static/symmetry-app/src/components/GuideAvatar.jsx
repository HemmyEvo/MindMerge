import { useSpeech } from '../hooks/useSpeech';
import { useTyping } from '../hooks/useTyping';
import { findWordAtCharIndex, mouthShapeForWord } from '../lib/speechVoice';
import Button from './Button';
import '../styles/Walkthrough.css';

/**
 * The guide: an expressive inline SVG robot face with a speech bubble that
 * always speaks aloud using the browser's built-in natural female voice and
 * reveals text in exact sync with the spoken words and robot mouth visemes
 * (R-GP-15.9, 15.10, 15.11).
 */
export default function GuideAvatar({
  narration,
  pose = 'idle',
  resetKey,
  paused = false,
  reduced = false,
}) {
  const speech = useSpeech(narration, {
    paused,
    reduced,
    resetKey,
  });

  const useVoiceSync = speech.supported && !speech.blocked && !reduced;

  const { shown: typedShown, done: typingDone, skip } = useTyping(narration, {
    reduced,
    paused: paused || useVoiceSync,
    resetKey,
  });

  const shown = typingDone
    ? narration
    : useVoiceSync
      ? narration.slice(0, Math.min(narration.length, speech.revealedLength))
      : typedShown;
  const done = typingDone || shown.length >= narration.length;

  const isTalking = !paused && (speech.speaking || (!done && !useVoiceSync));
  const state = isTalking ? 'talking' : pose;

  let mouthShape = 'rest';
  if (isTalking && !reduced) {
    if (speech.speaking) {
      mouthShape = speech.mouthShape;
    } else if (!done) {
      const { word, start, end } = findWordAtCharIndex(narration, Math.max(0, shown.length - 1));
      const progress = end > start ? (shown.length - start) / (end - start) : 0;
      mouthShape = mouthShapeForWord(word, progress);
    }
  }

  return (
    <div className="sy-guide">
      <div className="sy-guide__top">
        <svg
          className="sy-avatar"
          data-state={state}
          data-mouth={mouthShape}
          viewBox="0 0 120 150"
          role="img"
          aria-label={speech.speaking ? 'Mindmerge guide robot talking' : 'Mindmerge guide robot'}
          focusable="false"
        >
          <g className="sy-avatar__bob">
            <line className="sy-avatar__stem" x1="60" y1="14" x2="60" y2="28" />
            <circle className="sy-avatar__bulb" cx="60" cy="10" r="5" />
            <rect className="sy-avatar__head" x="22" y="26" width="76" height="62" rx="22" />
            <rect className="sy-avatar__face" x="30" y="36" width="60" height="42" rx="14" />
            <g className="sy-avatar__eyes">
              <circle className="sy-avatar__eye" cx="47" cy="54" r="5" />
              <circle className="sy-avatar__eye" cx="73" cy="54" r="5" />
            </g>
            <circle className="sy-avatar__cheek" cx="38" cy="65" r="4" />
            <circle className="sy-avatar__cheek" cx="82" cy="65" r="4" />
            <path className="sy-avatar__smile" d="M50 67 Q60 76 70 67" />
            <g className="sy-avatar__mouth-group">
              <ellipse className="sy-avatar__mouth" cx="60" cy="69" rx="8" ry="5.5" />
              <ellipse className="sy-avatar__tongue" cx="60" cy="71.5" rx="4.5" ry="2.2" />
            </g>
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

        {speech.supported && speech.blocked ? (
          <div className="sy-guide__voice">
            <Button size="sm" variant="secondary" onClick={speech.speakNow}>
              Tap to hear voice
            </Button>
          </div>
        ) : null}
      </div>

      {/* A click anywhere on the bubble reveals all text at once. */}
      <div className="sy-bubble" onClick={done ? undefined : skip}>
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

      <p className="sy-sr-only" role="status" aria-live="polite">
        {narration}
      </p>
    </div>
  );
}
