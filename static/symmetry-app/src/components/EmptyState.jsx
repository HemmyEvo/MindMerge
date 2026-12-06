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
    <div
      className={[
        'sy-empty',
        'flex flex-col items-center gap-2 rounded-[var(--sy-radius-card)] border border-dashed border-[color:var(--sy-border)] bg-[var(--sy-surface-sunken)] px-4 py-8 text-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        className="grid size-12 place-items-center rounded-full bg-[var(--sy-selected)] text-[color:var(--sy-text-selected)] text-[length:var(--sy-text-lg)]"
        aria-hidden="true"
      >
        {symbol}
      </span>
      <Heading className="m-0 mt-2 text-[length:var(--sy-text-md)]">{title}</Heading>
      {children ? (
        <div className="max-w-[34rem] text-[color:var(--sy-text-subtle)] [&>*:last-child]:mb-0">
          {children}
        </div>
      ) : null}
      {action ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
