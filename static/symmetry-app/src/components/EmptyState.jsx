import '../styles/components.css';

/**
 * Friendly "nothing here" block.
 *
 * Props:
 *  - title: short heading text (required)
 *  - symbol: decorative character above the title (default a circle)
 *  - headingLevel: 2 or 3 (default 2). The page keeps a single h1 (R-GP-4.9).
 *  - children: one or two sentences of explanation
 *  - action: optional node, usually a <Button>
 *  - className: extra classes
 */
export default function EmptyState({ title, symbol = '\u25CB', headingLevel = 2, children, action, className = '' }) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <div className={['sy-empty', className].filter(Boolean).join(' ')}>
      <span className="sy-empty__symbol" aria-hidden="true">
        {symbol}
      </span>
      <Heading className="sy-empty__title">{title}</Heading>
      {children ? <div className="sy-empty__body">{children}</div> : null}
      {action ? <div className="sy-empty__action">{action}</div> : null}
    </div>
  );
}
