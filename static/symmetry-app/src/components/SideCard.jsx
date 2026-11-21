import { useId } from 'react';
import '../styles/SideCard.css';

/**
 * A card for the 310 px side column ("Why this needs a round", "Alignment score").
 * The title labels the section for screen readers.
 *
 * Props:
 *  - title: heading text
 *  - tone: 'default' | 'ai' | 'info' (tints the card; text still carries the meaning)
 *  - children: card content
 */
const TONES = ['default', 'ai', 'info'];

export default function SideCard({ title, tone = 'default', children }) {
  const titleId = useId();
  const safeTone = TONES.includes(tone) ? tone : 'default';
  return (
    <section className={`sy-side sy-side--${safeTone}`} aria-labelledby={titleId}>
      <h3 id={titleId} className="sy-side__title">
        {title}
      </h3>
      <div className="sy-side__body">{children}</div>
    </section>
  );
}
