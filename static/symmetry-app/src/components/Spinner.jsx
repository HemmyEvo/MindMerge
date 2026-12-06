/**
 * Loading indicator with a visible label (never a bare icon).
 * The ring turns smoothly. Under prefers-reduced-motion it stops turning and
 * the label alone carries the state.
 *
 * Props:
 *  - label: text next to the ring (default 'Loading')
 *  - size: 'md' | 'sm' (default 'md')
 *  - className: extra classes
 */
export default function Spinner({ label = 'Loading', size = 'md', className = '' }) {
  const classes = [
    'sy-spinner',
    'inline-flex items-center gap-3 text-[color:var(--sy-text-subtle)] text-[length:var(--sy-text-sm)]',
    size === 'sm' ? 'sy-spinner--sm' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const ringSize = size === 'sm' ? 'size-4 border-2' : 'size-6 border-[3px]';
  return (
    <span className={classes} role="status">
      <span
        className={`flex-none animate-spin rounded-full border-[color:var(--sy-neutral-hover)] border-t-[color:var(--sy-brand)] motion-reduce:animate-none ${ringSize}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}
