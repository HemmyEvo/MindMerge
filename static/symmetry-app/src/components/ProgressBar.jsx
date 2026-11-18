import '../styles/components.css';

/**
 * Progress with a text label. Uses the native <progress> element, so the width
 * needs no inline style and screen readers get the value for free.
 *
 * Props:
 *  - value: current number (clamped to 0..max)
 *  - max: total (default 100; must be above 0)
 *  - label: text shown above the bar (required, for example "Answers saved")
 *  - showCount: boolean, show "value of max" next to the label (default true)
 *  - className: extra classes
 */
export default function ProgressBar({ value = 0, max = 100, label, showCount = true, className = '' }) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const safeValue = Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), safeMax);

  return (
    <div className={['sy-progress', className].filter(Boolean).join(' ')}>
      <div className="sy-progress__header">
        <span className="sy-progress__label">{label}</span>
        {showCount ? (
          <span className="sy-progress__count">
            {safeValue} of {safeMax}
          </span>
        ) : null}
      </div>
      <progress className="sy-progress__bar" value={safeValue} max={safeMax} aria-label={label}>
        {safeValue} of {safeMax}
      </progress>
    </div>
  );
}
