import { useId } from 'react';
import Chip from './Chip';
import '../styles/ComingSoon.css';

/**
 * Page skeleton shared by the placeholder screens (Test Check, Bug Check,
 * Judge Mode). The connected version of each screen keeps the same heading and
 * layout (R-GP-13.4), so only the contents of the slots change later.
 * It makes no resolver call.
 *
 * Props:
 *  - title: string, required. The single h1 of the page (kept after go-live).
 *  - summary: node, optional. One or two sentences that say what the screen will do.
 *  - bullets: string[], optional. Short list of what the screen will offer.
 *  - whatItNeeds: node, optional. "What it needs" note (the missing backend).
 *  - note: node, optional. Extra information box, for example the MCP tool names.
 *  - exampleLabel: string, optional. Caption of the example block.
 *    Default "Example, not real data".
 *  - example: node, optional. Static sample built with the final layout.
 *    Wrapped in a labelled region.
 *  - formTitle: string, optional. Heading of the disabled form block.
 *    Rendered only when `form` is given.
 *  - form: node, optional. Disabled controls, built from <DisabledField>.
 *  - children: node, optional. Anything else, rendered last.
 *
 * Named exports:
 *  - DisabledField: one disabled input or textarea (props below).
 */
export default function ComingSoon({
  title,
  summary,
  bullets,
  whatItNeeds,
  note,
  exampleLabel = 'Example, not real data',
  example,
  formTitle = 'Form (not available yet)',
  form,
  children,
}) {
  const exampleId = useId();
  const formId = useId();
  const hasBullets = Array.isArray(bullets) && bullets.length > 0;

  return (
    <section className="sy-soon">
      <header className="sy-page-header sy-soon__header">
        <h1>{title}</h1>
        <Chip tone="discovery" symbol="">
          Coming soon
        </Chip>
      </header>

      <div className="sy-soon__intro">
        {summary ? <p className="sy-soon__summary">{summary}</p> : null}
        {hasBullets ? (
          <ul className="sy-soon__bullets">
            {bullets.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {whatItNeeds ? (
          <p className="sy-soon__needs">
            <strong>What it needs: </strong>
            {whatItNeeds}
          </p>
        ) : null}
      </div>

      {example ? (
        <section className="sy-soon__block" aria-labelledby={exampleId}>
          <h2 id={exampleId} className="sy-soon__block-title">
            <Chip tone="neutral" symbol="">
              {exampleLabel}
            </Chip>
          </h2>
          <div className="sy-soon__example">{example}</div>
        </section>
      ) : null}

      {form ? (
        <section className="sy-soon__block" aria-labelledby={formId}>
          <h2 id={formId} className="sy-soon__block-title">
            {formTitle}
          </h2>
          <div className="sy-soon__form">{form}</div>
        </section>
      ) : null}

      {note ? <div className="sy-soon__note">{note}</div> : null}
      {children}
    </section>
  );
}

/**
 * A disabled form field that is announced as unavailable but never takes focus
 * (aria-disabled, tabIndex -1, read only; described by the "unavailable" text).
 *
 * Props:
 *  - label: string, required.
 *  - multiline: boolean, default false. Renders a textarea instead of an input.
 *  - unavailableText: string, default "Not available yet." Read out with the label.
 */
export function DisabledField({ label, multiline = false, unavailableText = 'Not available yet.' }) {
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const shared = {
    id: fieldId,
    readOnly: true,
    tabIndex: -1,
    'aria-disabled': 'true',
    'aria-describedby': hintId,
    className: 'sy-soon__input',
  };

  return (
    <div className="sy-soon__field">
      <label htmlFor={fieldId} className="sy-soon__label">
        {label}
      </label>
      {multiline ? <textarea rows={3} {...shared} /> : <input type="text" {...shared} />}
      <span id={hintId} className="sy-soon__hint">
        {unavailableText}
      </span>
    </div>
  );
}
