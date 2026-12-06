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
    <div className={['sy-progress flex flex-col gap-1', className].filter(Boolean).join(' ')}>
      <div className="sy-progress__header flex justify-between gap-3 text-[length:var(--sy-text-sm)]">
        <span className="font-medium">{label}</span>
        {showCount ? (
          <span className="text-[color:var(--sy-text-subtle)] tabular-nums">
            {safeValue} of {safeMax}
          </span>
        ) : null}
      </div>
      <progress
        className="h-2 w-full accent-[var(--sy-brand)]"
        value={safeValue}
        max={safeMax}
        aria-label={label}
      >
        {safeValue} of {safeMax}
      </progress>
    </div>
  );
}
