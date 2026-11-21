import '../styles/ChoiceCard.css';

/**
 * A radio choice shown as a bordered card. The native radio input sits inside
 * a label, so the whole card is clickable, keyboard operable (arrow keys in a
 * group), and announced correctly. The highlight uses `:has(:checked)`, and a
 * visible focus ring uses `:focus-visible`; where `:has` is missing the native
 * radio is still visible and shows the state.
 *
 * Props:
 *  - name: radio group name (shared by the cards of one question)
 *  - value, checked, onChange: as for a controlled radio
 *  - label: main text
 *  - detail: smaller text under the label (optional)
 *  - disabled: boolean (the Judge Mode preview shows disabled cards)
 */
export default function ChoiceCard({ name, value, checked = false, onChange, label, detail, disabled = false }) {
  const controlled = typeof onChange === 'function';
  return (
    <label className={`sy-choice${disabled ? ' sy-choice--disabled' : ''}`}>
      <input
        type="radio"
        className="sy-choice__input"
        name={name}
        value={value}
        checked={Boolean(checked)}
        onChange={controlled ? onChange : undefined}
        readOnly={!controlled}
        disabled={disabled}
      />
      <span className="sy-choice__text">
        <span className="sy-choice__label">{label}</span>
        {detail ? <span className="sy-choice__detail">{detail}</span> : null}
      </span>
    </label>
  );
}
