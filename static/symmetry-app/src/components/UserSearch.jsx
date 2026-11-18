import { useEffect, useId, useRef, useState } from 'react';
import '../styles/components.css';
import '../styles/InviteForm.css';
import { searchUsers } from '../api/resolvers';
import Button from './Button';
import Field from './Field';
import Spinner from './Spinner';

// Wait this long after the last keystroke before searching, so we do not call
// Jira on every letter.
const DEBOUNCE_MS = 300;
// The server rejects shorter queries, so do not even ask.
const MIN_QUERY_LENGTH = 2;

/**
 * Person search for the invite form (R-GP-6.8, R-GP-18.8).
 *
 * Props:
 *  - value: the picked person `{ accountId, displayName }` or null (controlled)
 *  - onChange: (person | null) => void. In fallback mode the person is
 *    `{ accountId: <typed text>, displayName: '' }`, or null while empty.
 *  - label: field label (default 'Person')
 *  - disabled: boolean
 *
 * Behaviour:
 *  - A combobox: type 2+ characters, results load after a short pause, arrow
 *    keys move, Enter picks, Escape closes.
 *  - Only the account ID and display name come back from the server. All text
 *    is rendered as React text, never as HTML.
 *  - If the search fails for any reason (for example the user-read scope is not
 *    granted yet), the field turns into a plain "Account ID" input with a
 *    one-line notice, so the PM can still invite someone.
 */
export default function UserSearch({ value, onChange, label = 'Person', disabled = false }) {
  const baseId = useId();
  const listId = `${baseId}-list`;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [fallback, setFallback] = useState(false);
  const [fallbackText, setFallbackText] = useState('');

  // Request counter: a slow older response must not overwrite a newer one.
  const latestRequestRef = useRef(0);

  // Debounced search. The cleanup clears the timer, so only the last change
  // in a burst of typing starts a request.
  useEffect(() => {
    if (fallback || value) return undefined;
    const text = query.trim();
    if (text.length < MIN_QUERY_LENGTH) {
      latestRequestRef.current += 1; // drop anything still in flight
      setResults([]);
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const requestId = ++latestRequestRef.current;
      setLoading(true);
      const response = await searchUsers(text);
      if (cancelled || requestId !== latestRequestRef.current) return;
      setLoading(false);

      if (response && response.ok && response.result && Array.isArray(response.result.users)) {
        // Inactive accounts cannot answer, so they are not offered.
        const users = response.result.users.filter((u) => u && u.accountId && u.active !== false);
        setResults(users);
        setActiveIndex(users.length > 0 ? 0 : -1);
        setOpen(true);
      } else {
        // Any failure: switch to the manual Account ID input (R-GP-18.8).
        setResults([]);
        setOpen(false);
        setFallback(true);
        setFallbackText('');
      }
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, fallback, value]);

  const pick = (user) => {
    setOpen(false);
    setResults([]);
    setQuery('');
    onChange({ accountId: user.accountId, displayName: user.displayName || '' });
  };

  const clear = () => {
    setQuery('');
    setFallbackText('');
    onChange(null);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open && results.length > 0) setOpen(true);
      setActiveIndex((i) => (results.length === 0 ? -1 : (i + 1) % results.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => (results.length === 0 ? -1 : i <= 0 ? results.length - 1 : i - 1));
    } else if (event.key === 'Enter') {
      // Enter picks the highlighted person and must not submit a surrounding form.
      if (open && results[activeIndex]) {
        event.preventDefault();
        pick(results[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
      }
    }
  };

  // --- A person is already picked: show them with a "Change" button. ---
  if (value) {
    const name = value.displayName || value.accountId;
    return (
      <div className="sy-user-search">
        <span className="sy-user-search__label">{label}</span>
        <div className="sy-user-search__picked">
          <span className="sy-user-search__avatar" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="sy-user-search__picked-name">{name}</span>
          <Button
            variant="subtle"
            size="sm"
            disabled={disabled}
            onClick={clear}
            aria-label={`Change person, now ${name}`}
          >
            Change
          </Button>
        </div>
      </div>
    );
  }

  // --- Fallback: search is not available, so ask for the raw account ID. ---
  if (fallback) {
    return (
      <div className="sy-user-search">
        <p className="sy-user-search__notice">
          People search is not available right now. Paste the person&apos;s Atlassian account ID instead.
        </p>
        <Field label="Account ID">
          <input
            type="text"
            value={fallbackText}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            maxLength={128}
            onChange={(event) => {
              const text = event.target.value;
              setFallbackText(text);
              const id = text.trim();
              onChange(id ? { accountId: id, displayName: '' } : null);
            }}
          />
        </Field>
      </div>
    );
  }

  // --- Normal mode: combobox with a listbox of results. ---
  const showEmpty = open && !loading && results.length === 0 && query.trim().length >= MIN_QUERY_LENGTH;
  const activeId = open && activeIndex >= 0 ? `${baseId}-opt-${activeIndex}` : undefined;

  return (
    <div className="sy-user-search">
      <Field label={label} hint="Type at least 2 letters of a name or email.">
        {(controlProps) => (
          <div className="sy-user-search__box">
            <input
              {...controlProps}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open ? 'true' : 'false'}
              aria-controls={listId}
              aria-activedescendant={activeId}
              value={query}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              placeholder="Search for a person"
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(false);
              }}
              onKeyDown={onKeyDown}
              onBlur={() => setOpen(false)}
            />
            {loading ? (
              <span className="sy-user-search__spinner">
                <Spinner label="Searching people" size="sm" />
              </span>
            ) : null}
            <ul
              id={listId}
              role="listbox"
              aria-label={`${label} results`}
              className="sy-user-search__list"
              hidden={!open || results.length === 0}
            >
              {results.map((user, index) => (
                <li
                  key={user.accountId}
                  id={`${baseId}-opt-${index}`}
                  role="option"
                  aria-selected={index === activeIndex ? 'true' : 'false'}
                  className="sy-user-search__option"
                  // mousedown (not click) runs before the input's blur closes the list.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    pick(user);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <span className="sy-user-search__avatar" aria-hidden="true">
                    {(user.displayName || '?').charAt(0).toUpperCase()}
                  </span>
                  <span className="sy-user-search__option-name">{user.displayName || user.accountId}</span>
                </li>
              ))}
            </ul>
            {showEmpty ? <p className="sy-user-search__empty">No people found.</p> : null}
          </div>
        )}
      </Field>
    </div>
  );
}
