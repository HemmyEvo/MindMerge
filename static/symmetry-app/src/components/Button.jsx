import '../styles/components.css';

/**
 * Button with four looks and a loading state.
 *
 * Props:
 *  - variant: 'primary' | 'secondary' | 'danger' | 'subtle' (default 'secondary')
 *  - size: 'md' | 'sm' (default 'md')
 *  - type: 'button' | 'submit' | 'reset' (default 'button', so a button inside a
 *    form never submits by accident)
 *  - loading: boolean. Shows a spinner, sets aria-busy, and blocks clicks.
 *  - disabled: boolean
 *  - fullWidth: boolean
 *  - onClick: click handler
 *  - className: extra classes
 *  - children: label (React text, always escaped)
 *  - any other prop (aria-label, aria-expanded, id, ...) is passed to <button>.
 */
export default function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  fullWidth = false,
  onClick,
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'sy-btn',
    `sy-btn--${variant}`,
    size === 'sm' ? 'sy-btn--sm' : '',
    fullWidth ? 'sy-btn--full' : '',
    loading ? 'sy-btn--loading' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  // The native `disabled` attribute also stops a second click while loading.
  const isBlocked = disabled || loading;

  return (
    <button
      {...rest}
      type={type}
      className={classes}
      disabled={isBlocked}
      aria-busy={loading ? 'true' : undefined}
      onClick={isBlocked ? undefined : onClick}
    >
      {loading ? <span className="sy-btn__spinner" aria-hidden="true" /> : null}
      <span className="sy-btn__label">{children}</span>
    </button>
  );
}
