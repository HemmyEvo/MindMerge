import { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react';
import '../styles/StoryCombobox.css';
import { searchStories } from '../api/resolvers';
import { useAnnounce } from '../hooks/useAnnounce';
import { comboboxReducer, initialComboboxState, promoteExactKey } from '../lib/storyCombobox';
import { DEBOUNCE_MS, MAX_TEXT_LENGTH, isStaleResponse, mergePages, normalizeSearchText } from '../lib/storyPicker';
import { isValidIssueKey } from '../shared/helpers';
import Chip from './Chip';
import ErrorPanel from './ErrorPanel';
import Field from './Field';
import Spinner from './Spinner';

function countText(n) {
  return n === 1 ? '1 story found' : `${n} stories found`;
}

// The chip says what the round is doing in words, so colour is never the only signal.
// `roundState` comes from the server; `hasActiveRound` is the older field.
function roundChip(story) {
  const state = story.roundState || (story.hasActiveRound ? 'ACTIVE' : null);
  if (state === 'ACTIVE') return <Chip tone="brand">Alignment running</Chip>;
  if (state === 'DONE') return <Chip tone="success">Alignment done</Chip>;
  return null;
}

/**
 * Searchable story dropdown (combobox + listbox). The parent only gets the
 * chosen issue key.
 *
 * Props:
 *  - label: visible label text
 *  - issueType: 'STORY' | 'BUG' filter passed to searchStories (optional)
 *  - selectedKey: the chosen issue key, shown as selected (optional). A valid
 *    key is shown at once; its summary is filled in by an exact-key search.
 *  - onSelect: (issueKey, story) => void
 *  - id: id for the input (optional)
 *
 * Jira text is always rendered as React text children, never as HTML.
 */
export default function StoryCombobox({ label = 'Story', issueType, selectedKey = '', onSelect, id }) {
  const announce = useAnnounce();
  const generatedId = useId();
  const inputId = id || `sy-combobox-${generatedId}`;
  const listId = `${inputId}-list`;
  const optionId = (index) => `${inputId}-opt-${index}`;

  // `query` is null until the user types. Then the input shows the selection.
  const [query, setQuery] = useState(null);
  const [stories, setStories] = useState([]);
  const [nextPageToken, setNextPageToken] = useState('');
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [error, setError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedStory, setSelectedStory] = useState(null);
  const [combo, dispatch] = useReducer(comboboxReducer, initialComboboxState);

  const rootRef = useRef(null);
  // Request counter: a response from an older request is dropped (isStaleResponse).
  const latestRequestRef = useRef(0);

  const searchText = normalizeSearchText(query === null ? '' : query);
  const options = promoteExactKey(stories, searchText);
  const optionCount = options.length + (nextPageToken ? 1 : 0);

  // First page: only while the list is open, 300 ms after the last change.
  useEffect(() => {
    if (!combo.open) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const requestId = ++latestRequestRef.current;
      setStatus('loading');
      setError(null);
      setMoreError(null);
      setLoadingMore(false);
      const response = await searchStories({ text: searchText, issueType });
      if (cancelled || isStaleResponse(requestId, latestRequestRef.current)) return;
      if (response && response.ok && response.result) {
        const list = Array.isArray(response.result.stories) ? response.result.stories : [];
        setStories(mergePages([], list));
        setNextPageToken(response.result.nextPageToken || '');
        setStatus('ready');
        announce(countText(list.length));
      } else {
        setError(response);
        setStatus('error');
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [combo.open, searchText, issueType, reloadTick, announce]);

  // The row count changed, so the highlighted row is reset.
  useEffect(() => {
    dispatch({ type: 'SET_COUNT', optionCount });
  }, [optionCount]);

  // Fill in the summary of the selected key from an exact-key search.
  useEffect(() => {
    if (!isValidIssueKey(selectedKey)) {
      setSelectedStory(null);
      return undefined;
    }
    if (selectedStory && selectedStory.issueKey === selectedKey) return undefined;
    let cancelled = false;
    (async () => {
      const response = await searchStories({ text: selectedKey, issueType });
      if (cancelled || !response || !response.ok || !response.result) return;
      const list = Array.isArray(response.result.stories) ? response.result.stories : [];
      const match = list.find((story) => story && story.issueKey === selectedKey);
      if (match) setSelectedStory(match);
    })();
    return () => {
      cancelled = true;
    };
    // selectedStory is read only to skip a repeat lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, issueType]);

  const loadMore = useCallback(async () => {
    if (!nextPageToken || loadingMore) return;
    const requestId = ++latestRequestRef.current;
    setLoadingMore(true);
    setMoreError(null);
    const response = await searchStories({ text: searchText, issueType, cursor: nextPageToken });
    if (isStaleResponse(requestId, latestRequestRef.current)) return;
    setLoadingMore(false);
    if (response && response.ok && response.result) {
      const list = Array.isArray(response.result.stories) ? response.result.stories : [];
      setStories((prev) => mergePages(prev, list));
      setNextPageToken(response.result.nextPageToken || '');
      announce(`${list.length} more loaded`);
    } else {
      setMoreError(response);
    }
  }, [nextPageToken, loadingMore, searchText, issueType, announce]);

  const choose = useCallback(
    (story) => {
      setQuery(null);
      setSelectedStory(story);
      dispatch({ type: 'CLOSE' });
      announce(`Selected ${story.issueKey}`);
      if (typeof onSelect === 'function') onSelect(story.issueKey, story);
    },
    [announce, onSelect]
  );

  // Row `index` is a story, or the "Load more" row when it equals options.length.
  const activate = useCallback(
    (index) => {
      if (index < options.length) {
        choose(options[index]);
      } else {
        loadMore();
        dispatch({ type: 'OPEN' }); // Load more keeps the list open
      }
    },
    [options, choose, loadMore]
  );

  function handleKeyDown(event) {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape', 'Tab'];
    if (!keys.includes(event.key)) return;
    // Run the reducer here as well, to learn whether Enter selected a row.
    const next = comboboxReducer(combo, { type: 'KEY', key: event.key });
    if (event.key !== 'Tab' && (combo.open || event.key !== 'Enter')) event.preventDefault();
    dispatch({ type: 'KEY', key: event.key });
    if (next.selectedIndex !== null) activate(next.selectedIndex);
  }

  function handleBlur(event) {
    if (rootRef.current && !rootRef.current.contains(event.relatedTarget)) {
      dispatch({ type: 'CLOSE' });
      setQuery(null);
    }
  }

  const selectedLabel = isValidIssueKey(selectedKey)
    ? selectedStory && selectedStory.issueKey === selectedKey
      ? `${selectedKey} ${selectedStory.summary || ''}`.trim()
      : selectedKey
    : '';
  const inputValue = query === null ? selectedLabel : query;
  const activeId = combo.open && combo.activeIndex >= 0 ? optionId(combo.activeIndex) : undefined;
  const showList = combo.open && status === 'ready' && options.length > 0;

  return (
    <div className="sy-combobox" data-tour="story-dropdown" ref={rootRef} onBlur={handleBlur}>
      <Field label={label} id={inputId}>
        {(controlProps) => (
          <input
            {...controlProps}
            type="text"
            role="combobox"
            className={`sy-combobox__input ${controlProps.className}`}
            aria-expanded={combo.open ? 'true' : 'false'}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            value={inputValue}
            maxLength={MAX_TEXT_LENGTH}
            placeholder="Search by key or summary"
            autoComplete="off"
            spellCheck={false}
            onFocus={() => dispatch({ type: 'OPEN' })}
            onClick={() => dispatch({ type: 'OPEN' })}
            onChange={(event) => {
              setQuery(event.target.value);
              dispatch({ type: 'OPEN' });
            }}
            onKeyDown={handleKeyDown}
          />
        )}
      </Field>

      {combo.open ? (
        <div className="sy-combobox__popup">
          {status === 'loading' ? (
            <div className="sy-combobox__state">
              <Spinner label="Searching stories" size="sm" />
            </div>
          ) : null}

          {status === 'error' ? (
            <ErrorPanel error={error} onRetry={() => setReloadTick((n) => n + 1)} retryLabel="Retry" />
          ) : null}

          {status === 'ready' && options.length === 0 ? (
            <p className="sy-combobox__empty">No stories found. Try different words or an issue key.</p>
          ) : null}

          {/* The listbox stays in the DOM while open so aria-controls always resolves. */}
          <ul id={listId} role="listbox" aria-label={label} className="sy-combobox__list" hidden={!showList}>
            {options.map((story, index) => (
              <li
                key={story.issueKey}
                id={optionId(index)}
                role="option"
                aria-selected={story.issueKey === selectedKey ? 'true' : 'false'}
                className={
                  index === combo.activeIndex ? 'sy-combobox__option sy-combobox__option--active' : 'sy-combobox__option'
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(story)}
              >
                <span className="sy-combobox__key">{story.issueKey}</span>
                {story.projectKey ? <span className="sy-combobox__project">{story.projectKey}</span> : null}
                <span className="sy-combobox__chips">{roundChip(story)}</span>
                <span className="sy-combobox__summary">{story.summary}</span>
              </li>
            ))}
            {nextPageToken ? (
              <li
                id={optionId(options.length)}
                role="option"
                aria-selected="false"
                data-action="load-more"
                className={
                  options.length === combo.activeIndex
                    ? 'sy-combobox__option sy-combobox__option--more sy-combobox__option--active'
                    : 'sy-combobox__option sy-combobox__option--more'
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => activate(options.length)}
              >
                {loadingMore ? 'Loading more...' : 'Load more'}
              </li>
            ) : null}
          </ul>

          {status === 'ready' && moreError ? <ErrorPanel error={moreError} onRetry={loadMore} retryLabel="Retry" /> : null}
        </div>
      ) : null}
    </div>
  );
}
