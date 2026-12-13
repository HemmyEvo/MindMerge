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

const TONE_CLASSES = {
  neutral:
    'border-[color:var(--sy-neutral-border)] bg-[var(--sy-neutral-bg)] text-[color:var(--sy-neutral-text)]',
  info: 'border-[color:var(--sy-info-border)] bg-[var(--sy-info-bg)] text-[color:var(--sy-info-text)]',
  success:
    'border-[color:var(--sy-success-border)] bg-[var(--sy-success-bg)] text-[color:var(--sy-success-text)]',
  warning:
    'border-[color:var(--sy-warning-border)] bg-[var(--sy-warning-bg)] text-[color:var(--sy-warning-text)]',
  danger:
    'border-[color:var(--sy-danger-border)] bg-[var(--sy-danger-bg)] text-[color:var(--sy-danger-text)]',
  discovery:
    'border-[color:var(--sy-discovery-border)] bg-[var(--sy-discovery-bg)] text-[color:var(--sy-discovery-text)]',
  brand: 'border-[color:var(--sy-brand)] bg-[var(--sy-brand)] text-[color:var(--sy-on-brand)]',
  ai: 'border-[color:var(--sy-discovery-border)] bg-[var(--sy-tag-ai-bg)] text-[color:var(--sy-tag-ai-fg)]',
  grey: 'border-[color:var(--sy-neutral-border)] bg-[var(--sy-tag-grey-bg)] text-[color:var(--sy-tag-grey-fg)]',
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
  // A chip with no text means nothing, so render nothing at all instead of an
  // empty colored pill. Callers can hide a chip by passing an empty label.
  if (children === null || children === undefined || children === '') return null;
  const safeTone = Object.prototype.hasOwnProperty.call(DEFAULT_SYMBOLS, tone) ? tone : 'neutral';
  // A string `symbol` overrides the icon; undefined uses the tone's lucide icon.
  const ToneIcon = symbol === undefined ? DEFAULT_SYMBOLS[safeTone] : null;
  const shown = ToneIcon ? <ToneIcon size={12} aria-hidden="true" focusable="false" /> : symbol;
  const classes = [
    'sy-chip',
    `sy-chip--${safeTone}`,
    'inline-flex h-[var(--sy-chip-height)] max-w-full items-center gap-1 whitespace-nowrap rounded-[var(--sy-radius-tag)] border px-2 text-[length:var(--sy-text-xs)] font-medium leading-none tracking-[0.01em]',
    TONE_CLASSES[safeTone],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes}>
      {shown ? (
        <span className="inline-flex flex-none items-center text-[0.85em] leading-none" aria-hidden="true">
          {shown}
        </span>
      ) : null}
      <span className="min-w-0 overflow-hidden text-ellipsis">{children}</span>
    </span>
  );
}
