import '../styles/components.css';

// Leading symbol per tone, so the tone is never color only (R-GP-4.10).
const SYMBOLS = {
  info: '\u2139', // ℹ
  success: '\u2713', // ✓
  warning: '\u26A0', // ⚠
  error: '\u2715', // ✕
};

// Visible word for the tone, read by screen readers too.
const TONE_WORDS = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

/**
 * Inline message strip.
 *
 * Props:
 *  - tone: 'info' | 'success' | 'warning' | 'error' (default 'info')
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
  const classes = ['sy-banner', `sy-banner--${safeTone}`, className].filter(Boolean).join(' ');
  return (
    <div className={classes} role={safeTone === 'error' ? 'alert' : 'status'}>
      <span className="sy-banner__symbol" aria-hidden="true">
        {SYMBOLS[safeTone]}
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
