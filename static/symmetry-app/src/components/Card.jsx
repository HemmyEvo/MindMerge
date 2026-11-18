import '../styles/components.css';

/**
 * Raised surface. `.sy-card` itself is defined in base.css; components.css adds
 * the layout helpers (header, body, footer).
 *
 * Props:
 *  - as: element to render, e.g. 'div' (default), 'section', 'article', 'li'
 *  - interactive: boolean. Adds a hover lift (use when the whole card is a target).
 *  - className: extra classes
 *  - children
 *  - any other prop (id, aria-labelledby, ...) is passed to the element.
 */
export default function Card({ as: Tag = 'div', interactive = false, className = '', children, ...rest }) {
  const classes = ['sy-card', interactive ? 'sy-card--interactive' : '', className].filter(Boolean).join(' ');
  return (
    <Tag {...rest} className={classes}>
      {children}
    </Tag>
  );
}
