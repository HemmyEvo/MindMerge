import '../styles/components.css';
// Named lucide-react imports only, so the bundler keeps just these icons.
import { Circle, CircleCheck, CircleDot, CircleX, Diamond, Info, Sparkles, TriangleAlert } from 'lucide-react';

// A leading icon per tone, so meaning is never carried by color alone
// (R-GP-4.10). The icon is decoration for sighted users; the text is the
// real content, so the icon is hidden from screen readers.
const DEFAULT_SYMBOLS = {
  neutral: Circle,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  discovery: Diamond,
  brand: CircleDot,
  ai: Sparkles,
  grey: Circle,
};

/**
 * Small status label: a symbol, then text.
 *
 * Props:
 *  - tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'discovery' | 'brand' | 'ai' | 'grey'
 *    (default 'neutral'; an unknown tone falls back to neutral)
 *  - symbol: string to replace the default lucide icon; pass '' to hide it
 *  - className: extra classes
 *  - children: the text (required for the chip to mean anything)
 */
export default function Chip({ tone = 'neutral', symbol, className = '', children }) {
  const safeTone = Object.prototype.hasOwnProperty.call(DEFAULT_SYMBOLS, tone) ? tone : 'neutral';
  // A string `symbol` overrides the icon; undefined uses the tone's lucide icon.
  const ToneIcon = symbol === undefined ? DEFAULT_SYMBOLS[safeTone] : null;
  const shown = ToneIcon ? <ToneIcon size={12} aria-hidden="true" focusable="false" /> : symbol;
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
