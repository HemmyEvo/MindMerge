import '../styles/components.css';

// A leading symbol per tone, so meaning is never carried by color alone
// (R-GP-4.10). The symbol is decoration for sighted users; the text is the
// real content, so the symbol is hidden from screen readers.
const DEFAULT_SYMBOLS = {
  neutral: '\u25CB', // ○
  info: '\u2139', // ℹ
  success: '\u2713', // ✓
  warning: '\u26A0', // ⚠
  danger: '\u2715', // ✕
  discovery: '\u25C6', // ◆
  brand: '\u25CF', // ●
};

/**
 * Small status label: a symbol, then text.
 *
 * Props:
 *  - tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'discovery' | 'brand'
 *    (default 'neutral'; an unknown tone falls back to neutral)
 *  - symbol: string to replace the default symbol; pass '' to hide it
 *  - className: extra classes
 *  - children: the text (required for the chip to mean anything)
 */
export default function Chip({ tone = 'neutral', symbol, className = '', children }) {
  const safeTone = Object.prototype.hasOwnProperty.call(DEFAULT_SYMBOLS, tone) ? tone : 'neutral';
  const shown = symbol === undefined ? DEFAULT_SYMBOLS[safeTone] : symbol;
  const classes = ['sy-chip', `sy-chip--${safeTone}`, className].filter(Boolean).join(' ');

  return (
    <span className={classes}>
      {shown ? (
        <span className="sy-chip__symbol" aria-hidden="true">
          {shown}
        </span>
      ) : null}
      <span className="sy-chip__text">{children}</span>
    </span>
  );
}
