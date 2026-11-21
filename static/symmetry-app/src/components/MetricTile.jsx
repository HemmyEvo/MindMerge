import '../styles/Hero.css';

/**
 * A number with a label, for the "Team activity" row.
 * The value is always a real count passed in by the parent.
 *
 * Props: label, value (number or text), hint (optional),
 * icon (optional lucide-react component, decorative and hidden from screen readers)
 */
export default function MetricTile({ label, value, hint, icon: Icon }) {
  return (
    <div className="sy-metric">
      <span className="sy-metric__label">
        {Icon ? (
          <span className="sy-metric__icon" aria-hidden="true">
            <Icon size={16} aria-hidden="true" focusable="false" />
          </span>
        ) : null}
        {label}
      </span>
      <span className="sy-metric__value">{value}</span>
      {hint ? <span className="sy-metric__hint">{hint}</span> : null}
    </div>
  );
}
