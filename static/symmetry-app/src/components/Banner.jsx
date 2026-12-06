// Named lucide-react imports only, so the bundler keeps just these icons.
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react';

// Leading icon per tone, so the tone is never color only (R-GP-4.10).
const SYMBOLS = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleX,
  danger: CircleX, // v4 name for the error tone
};

// Visible word for the tone, read by screen readers too.
const TONE_WORDS = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
  danger: 'Error',
};

const TONE_CLASSES = {
  info: {
    banner: 'border-[color:var(--sy-info-border)] bg-[var(--sy-info-bg)]',
    symbol: 'text-[color:var(--sy-info-text)]',
  },
  success: {
    banner: 'border-[color:var(--sy-success-border)] bg-[var(--sy-success-bg)]',
    symbol: 'text-[color:var(--sy-success-text)]',
  },
  warning: {
    banner: 'border-[color:var(--sy-warning-border)] bg-[var(--sy-warning-bg)]',
    symbol: 'text-[color:var(--sy-warning-text)]',
  },
  error: {
    banner: 'border-[color:var(--sy-danger-border)] bg-[var(--sy-danger-bg)]',
    symbol: 'text-[color:var(--sy-danger-text)]',
  },
  danger: {
    banner: 'border-[color:var(--sy-danger-border)] bg-[var(--sy-danger-bg)]',
    symbol: 'text-[color:var(--sy-danger-text)]',
  },
};

/**
 * Inline message strip.
 *
 * Props:
 *  - tone: 'info' | 'success' | 'warning' | 'error' | 'danger' (default 'info';
 *    'danger' is the same look as 'error')
 *  - title: optional bold first line
 *  - children: message text
 *  - action: optional node (for example a <Button size="sm">)
 *  - className: extra classes
 *
 * An error banner uses role="alert" so assistive tech announces it at once.
 * Other tones use role="status" (a polite announcement).
 */
export default function Banner({ tone = 'info', title, children, action, className = '' }) {
  const safeTone = Object.prototype.hasOwnProperty.call(SYMBOLS, tone) ? tone : 'info';
  const ToneIcon = SYMBOLS[safeTone];
  const classes = [
    'sy-banner',
    `sy-banner--${safeTone}`,
    'flex items-start gap-3 rounded-[var(--sy-radius)] border border-l-4 px-4 py-3 text-[color:var(--sy-text)] text-[length:var(--sy-text-sm)] max-[599px]:flex-wrap',
    TONE_CLASSES[safeTone].banner,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} role={safeTone === 'error' || safeTone === 'danger' ? 'alert' : 'status'}>
      <span
        className={`grid size-6 flex-none place-items-center rounded-full bg-[var(--sy-surface-raised)] text-[length:var(--sy-text-sm)] font-bold leading-none ${TONE_CLASSES[safeTone].symbol}`}
        aria-hidden="true"
      >
        <ToneIcon size={16} aria-hidden="true" focusable="false" />
      </span>
      <div className="min-w-0 flex-1 [&>*:last-child]:mb-0">
        <span className="sr-only">{TONE_WORDS[safeTone]}: </span>
        {title ? <p className="mb-1 font-bold">{title}</p> : null}
        {children ? <div className="[&>*:last-child]:mb-0">{children}</div> : null}
      </div>
      {action ? (
        <div className="flex-none self-center max-[599px]:ml-[calc(1.5rem+var(--sy-space-3))]">
          {action}
        </div>
      ) : null}
    </div>
  );
}
