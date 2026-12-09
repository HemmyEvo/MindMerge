const VARIANT_CLASSES = {
  primary:
    'text-[color:var(--sy-on-brand)] bg-[var(--sy-brand)] [background-image:var(--sy-btn-primary)] shadow-[var(--sy-shadow-primary)] enabled:hover:brightness-110 enabled:hover:shadow-[var(--sy-shadow-overlay)] enabled:active:brightness-95 enabled:active:shadow-none',
  secondary:
    'text-[color:var(--sy-text)] bg-[var(--sy-surface-raised)] border-[color:var(--sy-border-strong)] enabled:hover:bg-[var(--sy-subtle-hover)] enabled:active:bg-[var(--sy-neutral-hover)]',
  danger:
    'text-[color:var(--sy-danger-text)] bg-[var(--sy-danger-bg)] border-[color:var(--sy-danger-border)] enabled:hover:bg-[var(--sy-danger-border)] enabled:hover:text-[color:var(--sy-text)] enabled:active:bg-[var(--sy-danger-text)] enabled:active:text-[color:var(--sy-surface)]',
  subtle:
    'text-[color:var(--sy-text-subtle)] bg-transparent enabled:hover:text-[color:var(--sy-text)] enabled:hover:bg-[var(--sy-subtle-hover)] enabled:active:bg-[var(--sy-neutral-hover)]',
};

const BASE_CLASSES =
  'relative inline-flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--sy-radius)] border border-transparent px-4 py-2 font-[inherit] text-[length:var(--sy-text-sm)] font-medium leading-[1.2] no-underline transition-[background-color,border-color,box-shadow,transform,color] duration-[var(--sy-duration)] [transition-timing-function:var(--sy-ease)] select-none cursor-pointer enabled:active:translate-y-px focus-visible:rounded-[var(--sy-radius-btn)] focus-visible:outline-2 focus-visible:outline-[var(--sy-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-[0.55] disabled:shadow-none';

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
    BASE_CLASSES,
    VARIANT_CLASSES[variant],
    size === 'sm' ? 'min-h-7 px-3 py-1 text-[length:var(--sy-text-xs)]' : '',
    fullWidth ? 'flex w-full' : '',
    loading ? 'disabled:cursor-progress disabled:opacity-100' : '',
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
      {loading ? (
        <span
          className="size-[0.9rem] flex-none animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : null}
      <span className="sy-btn__content min-w-0">{children}</span>
    </button>
  );
}
