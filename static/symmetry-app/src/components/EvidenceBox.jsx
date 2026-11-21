import '../styles/Readings.css';

/**
 * Evidence box: a short block with a colored left border, used to show why the
 * AI judge decided as it did. The title is visible text.
 *
 * Props: title, children
 */
export default function EvidenceBox({ title, children }) {
  return (
    <aside className="sy-evidence">
      {title ? <h4 className="sy-evidence__title">{title}</h4> : null}
      <div className="sy-evidence__body">{children}</div>
    </aside>
  );
}
