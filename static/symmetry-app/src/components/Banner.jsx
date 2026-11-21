import '../styles/components.css';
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
  const classes = ['sy-banner', `sy-banner--${safeTone}`, className].filter(Boolean).join(' ');
  return (
    <div className={classes} role={safeTone === 'error' || safeTone === 'danger' ? 'alert' : 'status'}>
      <span className="sy-banner__symbol" aria-hidden="true">
        <ToneIcon size={16} aria-hidden="true" focusable="false" />
      </span>
      <div className="sy-banner__content">
        <span className="sy-sr-only">{TONE_WORDS[safeTone]}: </span>
        {title ? <p className="sy-banner__title">{title}</p> : null}
        {children ? <div className="sy-banner__body">{children}</div> : null}
      </div>
      {action ? <div className="sy-banner__action">{action}</div> : null}
    </div>
  );
}
