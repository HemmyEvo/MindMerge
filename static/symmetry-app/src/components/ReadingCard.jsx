import '../styles/Readings.css';

// Tone names match the tag tones in tokens.css.
const TONES = ['blue', 'amber', 'ai', 'green', 'red', 'grey'];

/**
 * One reading of a question (A, B, C ...). The label is visible text, so the
 * card is identified by more than its color (R-GP-25.30).
 *
 * Props:
 *  - label: "A", "B", ...
 *  - headline: the outcome in one line
 *  - detail: supporting text (optional)
 *  - who: who gave this reading (optional)
 *  - tone: blue | amber | ai | green | red | grey (default blue)
 */
export default function ReadingCard({ label, headline, detail, who, tone = 'blue' }) {
  const safeTone = TONES.includes(tone) ? tone : 'blue';
  return (
    <article className={`sy-reading sy-reading--${safeTone}`}>
      <p className="sy-reading__label">
        <span className="sy-sr-only">Reading </span>
        {label}
      </p>
      <h4 className="sy-reading__headline">{headline}</h4>
      {detail ? <p className="sy-reading__detail">{detail}</p> : null}
      {who ? <p className="sy-reading__who">{who}</p> : null}
    </article>
  );
}
