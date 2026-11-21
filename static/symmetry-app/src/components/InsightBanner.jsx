import '../styles/Readings.css';

/**
 * Orange insight banner with a "!" tile, used for the first DIFFERENT question.
 * The "!" is decoration; the title text carries the meaning.
 *
 * Props: title, children
 */
export default function InsightBanner({ title, children }) {
  return (
    <section className="sy-insight">
      <span className="sy-insight__tile" aria-hidden="true">
        !
      </span>
      <div className="sy-insight__body">
        <h3 className="sy-insight__title">{title}</h3>
        {children ? <div className="sy-insight__text">{children}</div> : null}
      </div>
    </section>
  );
}
