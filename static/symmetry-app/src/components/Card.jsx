/**
 * Raised surface.
 *
 * Props:
 *  - as: element to render, e.g. 'div' (default), 'section', 'article', 'li'
 *  - interactive: boolean. Adds a hover lift (use when the whole card is a target).
 *  - className: extra classes
 *  - children
 *  - any other prop (id, aria-labelledby, ...) is passed to the element.
 */
export default function Card({ as: Tag = 'div', interactive = false, className = '', children, ...rest }) {
  const classes = [
    'sy-card',
    'rounded-[var(--sy-radius-card)] border border-[color:var(--sy-border)] bg-[var(--sy-surface-raised)] p-4 shadow-[var(--sy-shadow-card)] transition-[box-shadow,border-color] duration-[var(--sy-duration)] [&>*:last-child]:mb-0',
    '[&_p]:text-[color:var(--sy-text-subtle)]',
    interactive
      ? 'sy-card--interactive hover:border-[color:var(--sy-border-strong)] hover:shadow-[var(--sy-shadow-overlay)]'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const focusClasses = 'focus-visible:outline-2 focus-visible:outline-[var(--sy-border-focus)] focus-visible:outline-offset-2';
  return (
    <Tag {...rest} className={`${classes} ${focusClasses}`}>
      {children}
    </Tag>
  );
}
