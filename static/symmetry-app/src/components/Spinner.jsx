import '../styles/components.css';

/**
 * Loading indicator with a visible label (never a bare icon).
 * The ring turns smoothly. Under prefers-reduced-motion it stops turning and
 * the label alone carries the state (see components.css).
 *
 * Props:
 *  - label: text next to the ring (default 'Loading')
 *  - size: 'md' | 'sm' (default 'md')
 *  - className: extra classes
 */
export default function Spinner({ label = 'Loading', size = 'md', className = '' }) {
  const classes = ['sy-spinner', size === 'sm' ? 'sy-spinner--sm' : '', className].filter(Boolean).join(' ');
  return (
    <span className={classes} role="status">
      <span className="sy-spinner__ring" aria-hidden="true" />
      <span className="sy-spinner__label">{label}</span>
    </span>
  );
}
