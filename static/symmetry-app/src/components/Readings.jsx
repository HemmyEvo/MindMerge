import '../styles/Readings.css';
import ReadingCard from './ReadingCard';

/**
 * A row of reading cards with a "vs" separator between them. Below 720 px the
 * cards stack (CSS only). Build `readings` with `buildReadings` from
 * lib/readings.js.
 *
 * Props:
 *  - readings: [{ label, headline, detail, who, tone }]
 */
export default function Readings({ readings = [] }) {
  const list = Array.isArray(readings) ? readings : [];
  if (list.length === 0) return null;
  return (
    <div className="sy-readings">
      {list.map((reading, index) => (
        <div key={`${reading.label}-${index}`} className="sy-readings__cell">
          {index > 0 ? (
            <span className="sy-readings__vs" aria-hidden="true">
              vs
            </span>
          ) : null}
          <ReadingCard
            label={reading.label}
            headline={reading.headline}
            detail={reading.detail}
            who={reading.who}
            tone={reading.tone}
          />
        </div>
      ))}
    </div>
  );
}
