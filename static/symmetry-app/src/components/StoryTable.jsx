import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import Button from './Button';
import Chip from './Chip';
import StoryDetailsDialog from './StoryDetailsDialog';
import { SPRINT_LABEL, statusTagOf } from '../lib/storyStatus';
import '../styles/StoryTable.css';

/** Rows per page the user can pick. */
export const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_PAGE_SIZE = 25;

/** Sort functions per sortable column. Ties fall back to the issue key. */
const SORTERS = {
  score: (a, b) => a.score - b.score || a.key.localeCompare(b.key, undefined, { numeric: true }),
  key: (a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }),
};

/**
 * Paginated, sortable, filterable table of scored stories (Rounds page).
 *
 * Why so few columns: everything that made the table scroll sideways (risk
 * reasons, skip reason, sprint) moved into a Details dialog, so the table
 * fits the page and each row stays one line to scan.
 *
 * Why paging happens in the browser: the server returns every scored story
 * (up to 200) already ranked by risk. Paging here keeps that ranking correct
 * across pages and makes Next/Previous instant.
 *
 * Props:
 *  - stories: story rows from listRiskyStories
 *  - filters: [{ value, label, test(story) }]; the first one is the default
 *  - filterValue / onFilterChange: optional, to control the filter from
 *    outside (the Sprint readiness summary cards); otherwise it is internal
 *  - groupOf: optional (story) => { label, tone }, shown as a DoR column
 *  - renderActions: optional (story, { compact, closeDetails }) => buttons.
 *    `compact` is true in the table row (main action only) and false in the
 *    Details dialog (every action). Without it there is no main action.
 *  - caption: accessible table caption (read by screen readers)
 *  - emptyText: shown when the current filter matches nothing
 */
export default function StoryTable({
  stories,
  filters,
  filterValue,
  onFilterChange,
  groupOf,
  renderActions,
  canDismiss = false,
  onDismissAiSuggestion,
  caption,
  emptyText,
}) {
  const [ownFilter, setOwnFilter] = useState(filters[0].value);
  const filter = filterValue !== undefined ? filterValue : ownFilter;
  const setFilter = onFilterChange || setOwnFilter;
  const [sort, setSort] = useState({ by: 'score', dir: 'desc' });
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(0);
  // Key of the story whose Details dialog is open ('' = closed).
  const [detailsKey, setDetailsKey] = useState('');

  const activeFilter = filters.find((f) => f.value === filter) || filters[0];

  // Count per filter, so each option says how many rows it would show.
  const counts = useMemo(() => {
    const out = {};
    for (const f of filters) out[f.value] = stories.filter(f.test).length;
    return out;
  }, [stories, filters]);

  const rows = useMemo(() => {
    const sorter = SORTERS[sort.by] || SORTERS.score;
    const list = stories.filter(activeFilter.test).slice().sort(sorter);
    return sort.dir === 'desc' ? list.reverse() : list;
  }, [stories, activeFilter, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  // Changing the filter, sort or page size starts again at page 1.
  useEffect(() => setPage(0), [filter, sort, pageSize]);
  // A reload can shrink the list; never stay on a page that no longer exists.
  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);

  const start = page * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  // Looked up from the latest data, so the dialog shows fresh values after a reload.
  const detailsStory = detailsKey ? stories.find((s) => s.key === detailsKey) || null : null;
  const closeDetails = () => setDetailsKey('');

  /** Click a sortable header: same column flips direction, a new one starts descending. */
  const toggleSort = (by) =>
    setSort((prev) => (prev.by === by ? { by, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { by, dir: 'desc' }));

  const sortHeader = (by, label) => {
    const active = sort.by === by;
    return (
      <th
        scope="col"
        aria-sort={active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}
        className="sy-story-table__th"
      >
        <button type="button" className="sy-story-table__sort" onClick={() => toggleSort(by)}>
          {label}
          {active ? (
            sort.dir === 'desc' ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />
          ) : null}
        </button>
      </th>
    );
  };

  const columnCount = 4 + (groupOf ? 1 : 0);

  return (
    <div className="sy-story-table">
      <div className="sy-story-table__toolbar">
        <label className="sy-story-table__control">
          <span>Show</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {filters.map((f) => (
              <option key={f.value} value={f.value}>
                {`${f.label} (${counts[f.value]})`}
              </option>
            ))}
          </select>
        </label>
        <label className="sy-story-table__control">
          <span>Rows per page</span>
          <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="sy-story-table__frame">
        <table className="sy-story-table__table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {sortHeader('key', 'Story')}
              {sortHeader('score', 'Score')}
              <th scope="col" className="sy-story-table__th">Status</th>
              {groupOf ? <th scope="col" className="sy-story-table__th">DoR</th> : null}
              <th scope="col" className="sy-story-table__th sy-story-table__th--actions">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td className="sy-story-table__empty" colSpan={columnCount}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              pageRows.map((s) => {
                const tag = statusTagOf(s);
                const group = groupOf ? groupOf(s) : null;
                return (
                  <tr key={s.key}>
                    <td className="sy-story-table__story">
                      <span className="sy-story-table__key">{s.key}</span>
                      <span className="sy-story-table__summary">{s.title}</span>
                      {/* Sprint is a short hint under the title instead of its own column. */}
                      {s.sprint ? <span className="sy-story-table__hint">{SPRINT_LABEL[s.sprint]}</span> : null}
                      {Array.isArray(s.aiSuggestions) && s.aiSuggestions.length > 0 ? (
                        <div className="sy-story-table__ai">
                          {s.score < s.threshold ? (
                            <span className="sy-story-table__ai-amber">
                              Rules didn&apos;t flag this story. AI found possible gaps.
                            </span>
                          ) : null}
                          {s.aiSuggestions.map((ai) => (
                            <span key={ai.index} className="sy-story-table__ai-line">
                              {`AI suggestion: ${ai.label}`}
                              {canDismiss && onDismissAiSuggestion ? (
                                <button
                                  type="button"
                                  className="sy-story-table__ai-dismiss"
                                  onClick={() => onDismissAiSuggestion(s.key, ai.index)}
                                >
                                  Dismiss
                                </button>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className={s.score >= s.threshold ? 'sy-rscore sy-rscore--hi' : 'sy-rscore'}>{s.score}</span>
                    </td>
                    <td>
                      <Chip tone={tag.tone} symbol="">
                        {tag.label}
                      </Chip>
                    </td>
                    {group ? (
                      <td>
                        <Chip tone={group.tone} symbol="">
                          {group.label}
                        </Chip>
                      </td>
                    ) : null}
                    <td className="sy-story-table__actions">
                      {renderActions ? renderActions(s, { compact: true, closeDetails }) : null}
                      <Button
                        size="sm"
                        variant="subtle"
                        aria-label={`View details of ${s.key}`}
                        onClick={() => setDetailsKey(s.key)}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <nav className="sy-story-table__pager" aria-label="Table pages">
        <span className="sy-story-table__range" aria-live="polite">
          {rows.length === 0
            ? 'No stories'
            : `Showing ${start + 1}–${Math.min(start + pageSize, rows.length)} of ${rows.length}`}
        </span>
        <div className="sy-story-table__pager-buttons">
          <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="sy-story-table__page">{`Page ${page + 1} of ${pageCount}`}</span>
          <Button size="sm" variant="secondary" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      </nav>

      <StoryDetailsDialog
        story={detailsStory}
        group={detailsStory && groupOf ? groupOf(detailsStory) : null}
        actions={detailsStory && renderActions ? renderActions(detailsStory, { compact: false, closeDetails }) : null}
        canDismiss={canDismiss}
        onDismissAiSuggestion={onDismissAiSuggestion}
        onClose={closeDetails}
      />
    </div>
  );
}
