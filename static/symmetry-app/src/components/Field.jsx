import { cloneElement, isValidElement, useId } from 'react';
import '../styles/components.css';

/**
 * Labelled form field. It owns the label, the hint, and the error text, and
 * links them to the control with ids so screen readers read them together.
 *
 * Props:
 *  - label: visible label text (required)
 *  - hint: optional help text under the label
 *  - error: optional error text. Marks the control invalid.
 *  - required: boolean. Adds a "(required)" marker and aria-required.
 *  - id: optional id for the control (default generated)
 *  - className: extra classes
 *  - children: ONE of
 *      a) an element such as <input /> or <textarea />, which gets id,
 *         aria-describedby, aria-invalid and aria-required added, or
 *      b) a function (controlProps) => element, for full control.
 *
 * Example:  <Field label="Issue key" error={msg}><input value={v} onChange={f} /></Field>
 */
export default function Field({ label, hint, error, required = false, id, className = '', children }) {
  const generated = useId();
  const controlId = id || `sy-field-${generated}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const controlProps = {
    id: controlId,
    'aria-describedby': describedBy,
    'aria-invalid': error ? 'true' : undefined,
    'aria-required': required ? 'true' : undefined,
  };

  let control = null;
  if (typeof children === 'function') {
    control = children(controlProps);
  } else if (isValidElement(children)) {
    control = cloneElement(children, controlProps);
  }

  const classes = ['sy-field', error ? 'sy-field--invalid' : '', className].filter(Boolean).join(' ');

  return (
    <div className={classes}>
      <label className="sy-field__label" htmlFor={controlId}>
        {label}
        {required ? <span className="sy-field__required"> (required)</span> : null}
      </label>
      {hint ? (
        <p className="sy-field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      <div className="sy-field__control">{control}</div>
      {error ? (
        <p className="sy-field__error" id={errorId}>
          <span aria-hidden="true">{'\u2715 '}</span>
          {error}
        </p>
      ) : null}
    </div>
  );
}
