import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/components.css';
import '../styles/StoryPicker.css';
import { searchStories } from '../api/resolvers';
import { useAnnounce } from '../hooks/useAnnounce';
import {
  DEBOUNCE_MS,
  MAX_TEXT_LENGTH,
  isStaleResponse,
  mergePages,
  normalizeSearchText,
  projectOptionsFromStories,
} from '../lib/storyPicker';
import Button from './Button';
import Chip from './Chip';
import EmptyState from './EmptyState';
import ErrorPanel from './ErrorPanel';
import Field from './Field';
import Spinner from './Spinner';

// Pick a chip tone from the status name. The status text is always shown, so
// the tone is only a hint (never the only signal).
function statusTone(status) {
  const s = typeof status === 'string' ? status.toLowerCase() : '';
  if (s.includes('done') || s.includes('closed') || s.includes('resolved')) return 'success';
  if (s.includes('progress') || s.includes('review')) return 'info';
  return 'neutral';
}

function countText(n) {
  return n === 1 ? '1 story found' : `${n} stories found`;
}

/**
 * Searchable list of Jira stories. The user picks one and the parent decides
 * what to do with it (for example fill the Start screen's key box).
 *
 * Props:
 *  - onSelect: (issueKey: string, story: object) => void, called when a row is
 *    pressed (required)
 *  - selectedKey: issue key of the highlighted row (optional). The row gets
 *    aria-pressed="true".
 *
 * Behaviour:
 *  - Loads the first page on mount (empty text = recent stories), then searches
 *    300 ms after the last change to the text or the project filter.
 *  - The project filter shows only when 2 or more projects have been seen.
 *  - "Load more" appends the next page, dropping duplicates.
 *  - Responses to older requests are ignored (request counter).
 *  - All Jira text is rendered as React text children, never as HTML.
 */
export default function StoryPicker({ onSelect, selectedKey }) {
  const announce = useAnnounce();

  const [text, setText] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [stories, setStories] = useState([]);
  const [nextPageToken, setNextPageToken] = useState('');
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [error, setError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(null);
  // Every story ever seen. The project list is built from this so picking one
  // project does not make the other projects vanish from the select.
  const [seenStories, setSeenStories] = useState([]);
  // Bumped by the retry button to re-run the search effect.
  const [reloadTick, setReloadTick] = useState(0);

  // Request counter: each request takes the next number; a response whose number
  // is no longer the latest is dropped (isStaleResponse).
  const latestRequestRef = useRef(0);

  // First page: runs when the text, project or retry counter changes. The
  // cleanup clears the timer, so only the last change starts a search.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const requestId = ++latestRequestRef.current;
      setStatus('loading');
      setError(null);
      setMoreError(null);
      setLoadingMore(false);

      const response = await searchStories({ text: normalizeSearchText(text), projectKey });
      if (cancelled || isStaleResponse(requestId, latestRequestRef.current)) return;

      if (response && response.ok && response.result) {
        const list = Array.isArray(response.result.stories) ? response.result.stories : [];
        setStories(mergePages([], list));
        setNextPageToken(response.result.nextPageToken || '');
        setSeenStories((prev) => mergePages(prev, list));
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
    // `announce` is stable (memoized in the provider).
  }, [text, projectKey, reloadTick, announce]);

  const loadMore = useCallback(async () => {
    if (!nextPageToken || loadingMore) return;
    const requestId = ++latestRequestRef.current;
    setLoadingMore(true);
    setMoreError(null);

    const response = await searchStories({
      text: normalizeSearchText(text),
      projectKey,
      cursor: nextPageToken,
    });
    if (isStaleResponse(requestId, latestRequestRef.current)) return;

    setLoadingMore(false);
    if (response && response.ok && response.result) {
      const list = Array.isArray(response.result.stories) ? response.result.stories : [];
      setStories((prev) => mergePages(prev, list));
      setNextPageToken(response.result.nextPageToken || '');
      setSeenStories((prev) => mergePages(prev, list));
      announce(`${list.length} more loaded`);
    } else {
      setMoreError(response);
    }
  }, [nextPageToken, loadingMore, text, projectKey, announce]);

  const projectOptions = projectOptionsFromStories(seenStories);
  const showProjectFilter = projectOptions.length >= 2;

  return (
    <section className="sy-story-picker" aria-label="Find a story">
      <div className="sy-story-picker__filters">
        <Field label="Search stories" className="sy-story-picker__search">
          <input
            type="search"
            value={text}
            maxLength={MAX_TEXT_LENGTH}
            onChange={(event) => setText(event.target.value)}
            placeholder="Type words from the summary"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        {showProjectFilter ? (
          <Field label="Project" className="sy-story-picker__project">
            <select value={projectKey} onChange={(event) => setProjectKey(event.target.value)}>
              <option value="">All projects</option>
              {projectOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      {status === 'loading' ? (
        <div className="sy-story-picker__state">
          <Spinner label="Searching stories" size="sm" />
        </div>
      ) : null}

      {status === 'error' ? (
        <ErrorPanel error={error} onRetry={() => setReloadTick((n) => n + 1)} />
      ) : null}

      {status === 'ready' && stories.length === 0 ? (
        <EmptyState title="No stories found" headingLevel={3}>
          Try different words, or type the issue key below.
        </EmptyState>
      ) : null}

      {status === 'ready' && stories.length > 0 ? (
        <ul className="sy-story-picker__list">
          {stories.map((story) => {
            const isSelected = story.issueKey === selectedKey;
            return (
              <li key={story.issueKey} className="sy-story-picker__item">
                <button
                  type="button"
                  className="sy-story-picker__row"
                  aria-pressed={isSelected ? 'true' : 'false'}
                  onClick={() => onSelect(story.issueKey, story)}
                >
                  <span className="sy-story-picker__key">{story.issueKey}</span>
                  <span className="sy-story-picker__summary">{story.summary}</span>
                  <span className="sy-story-picker__chips">
                    {story.issueType ? (
                      <Chip tone="neutral" symbol="">
                        {story.issueType}
                      </Chip>
                    ) : null}
                    {story.status ? (
                      <Chip tone={statusTone(story.status)} symbol="">
                        {story.status}
                      </Chip>
                    ) : null}
                    {story.hasActiveRound ? <Chip tone="brand">Round running</Chip> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {status === 'ready' && moreError ? <ErrorPanel error={moreError} onRetry={loadMore} /> : null}

      {status === 'ready' && nextPageToken ? (
        <div className="sy-story-picker__more">
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={loadMore}>
            Load more
          </Button>
        </div>
      ) : null}
    </section>
  );
}
