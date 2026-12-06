import { cloneElement, isValidElement, useId } from 'react';

const CONTROL_CLASSES =
  'block min-h-10 w-full rounded-[var(--sy-radius)] border border-[color:var(--sy-border-strong)] bg-[var(--sy-input)] px-3 py-2 text-[color:var(--sy-text)] text-[length:var(--sy-text-sm)] font-[inherit] transition-[border-color,box-shadow,background-color] duration-[var(--sy-duration)] placeholder:text-[color:var(--sy-text-subtlest)] enabled:hover:border-[color:var(--sy-text-subtle)] focus-visible:border-[color:var(--sy-border-focus)] focus-visible:outline-2 focus-visible:outline-transparent focus-visible:shadow-[0_0_0_2px_var(--sy-border-focus)] disabled:cursor-not-allowed disabled:bg-[var(--sy-neutral)] disabled:text-[color:var(--sy-text-subtlest)] aria-[invalid=true]:border-[color:var(--sy-danger-text)] aria-[invalid=true]:shadow-[0_0_0_1px_var(--sy-danger-text)]';

function withClasses(existing, added) {
  return [existing, added].filter(Boolean).join(' ');
}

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
    className: CONTROL_CLASSES,
  };

  let control = null;
  if (typeof children === 'function') {
    control = children(controlProps);
  } else if (isValidElement(children)) {
    const textareaClasses =
      children.type === 'textarea' ? 'min-h-24 resize-y leading-[var(--sy-leading-normal)]' : '';
    control = cloneElement(children, {
      ...controlProps,
      className: withClasses(children.props.className, withClasses(CONTROL_CLASSES, textareaClasses)),
    });
  }

  const classes = ['sy-field mb-4 flex flex-col gap-1', error ? 'sy-field--invalid' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <label
        className="text-[color:var(--sy-text)] text-[length:var(--sy-text-sm)] font-bold"
        htmlFor={controlId}
      >
        {label}
        {required ? (
          <span className="font-normal text-[color:var(--sy-text-subtlest)]"> (required)</span>
        ) : null}
      </label>
      {hint ? (
        <p
          className="m-0 text-[color:var(--sy-text-subtle)] text-[length:var(--sy-text-xs)]"
          id={hintId}
        >
          {hint}
        </p>
      ) : null}
      <div>{control}</div>
      {error ? (
        <p
          className="m-0 text-[color:var(--sy-danger-text)] text-[length:var(--sy-text-xs)] font-medium"
          id={errorId}
        >
          <span aria-hidden="true">{'\u2715 '}</span>
          {error}
        </p>
      ) : null}
    </div>
  );
}
