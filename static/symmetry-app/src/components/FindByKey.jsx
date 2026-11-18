import { useState } from 'react';
import '../styles/components.css';
import '../styles/FindByKey.css';
import { isValidIssueKey } from '../shared/helpers';
import Button from './Button';
import Field from './Field';

/**
 * Open-by-key box. The user types an issue key, presses Enter or "Open", and
 * `onOpen(key)` is called with the trimmed, uppercased key. An invalid key shows
 * an inline error and `onOpen` is NOT called (R-GP-6.1), so no resolver runs
 * for bad input.
 *
 * Props:
 *  - onOpen: (key: string) => void, called only with a valid key (required)
 *  - label: visible label (default "Issue key")
 *  - hint: optional help text under the label
 *
 * Used on Home (R-GP-5.9) and the Start view.
 */
export default function FindByKey({ onOpen, label = 'Issue key', hint }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function handleSubmit(event) {
    // Stop the browser from reloading the page on form submit.
    event.preventDefault();
    const key = value.trim().toUpperCase();
    if (!isValidIssueKey(key)) {
      setError('Enter an issue key such as PROJ-123.');
      return;
    }
    setError('');
    setValue(key);
    onOpen(key);
  }

  function handleChange(event) {
    setValue(event.target.value);
    // Clear the error as soon as the user edits, so it never lingers on new input.
    if (error) setError('');
  }

  return (
    // A <form> makes Enter submit natively; the submit button is the only trigger.
    <form className="sy-find-key" onSubmit={handleSubmit} noValidate>
      <Field label={label} hint={hint} error={error}>
        <input
          type="text"
          value={value}
          onChange={handleChange}
          placeholder="PROJ-123"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </Field>
      <Button type="submit" variant="primary">
        Open
      </Button>
    </form>
  );
}
