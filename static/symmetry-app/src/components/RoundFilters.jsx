import Field from './Field';
import Button from './Button';
import { STATUS_GROUPS } from '../lib/roundList';
import '../styles/RoundFilters.css';

/** Role options. Values match what `filterRounds` expects. */
const ROLE_OPTIONS = [
  { value: 'ALL', label: 'All roles' },
  { value: 'PM', label: 'I am PM' },
  { value: 'PLAYER', label: 'I am a player' },
];

/** The "nothing filtered" state, also what "Clear filters" sends. */
export const EMPTY_FILTERS = { group: 'ALL', role: 'ALL', project: 'ALL', text: '' };

/**
 * Filter toolbar for the Home round list. Controlled: it keeps no state of
 * its own, so the parent owns the filters and passes them to `filterRounds`.
 *
 * Props:
 *  - filters: { group, role, project, text } (missing values count as "all")
 *  - projects: array of project keys, usually from `projectOptions(rounds)`
 *  - onChange: called with a NEW full filters object on every change
 */
export default function RoundFilters({ filters, projects, onChange }) {
  const current = { ...EMPTY_FILTERS, ...(filters || {}) };
  const projectList = Array.isArray(projects) ? projects : [];

  // Always send a complete object so the parent never merges partial state.
  function update(patch) {
    if (typeof onChange === 'function') onChange({ ...current, ...patch });
  }

  const isFiltered =
    current.group !== 'ALL' ||
    current.role !== 'ALL' ||
    current.project !== 'ALL' ||
    String(current.text).trim() !== '';

  return (
    <form
      className="sy-round-filters"
      role="search"
      aria-label="Filter alignments"
      onSubmit={(event) => event.preventDefault()}
    >
      <Field label="Status" className="sy-round-filters__field">
        <select value={current.group} onChange={(e) => update({ group: e.target.value })}>
          {STATUS_GROUPS.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Role" className="sy-round-filters__field">
        <select value={current.role} onChange={(e) => update({ role: e.target.value })}>
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Project" className="sy-round-filters__field">
        <select value={current.project} onChange={(e) => update({ project: e.target.value })}>
          <option value="ALL">All projects</option>
          {projectList.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Issue key" className="sy-round-filters__field sy-round-filters__field--text">
        <input
          type="search"
          value={current.text}
          placeholder="Search by key"
          autoComplete="off"
          onChange={(e) => update({ text: e.target.value })}
        />
      </Field>

      <div className="sy-round-filters__clear">
        <Button variant="secondary" disabled={!isFiltered} onClick={() => update(EMPTY_FILTERS)}>
          Clear filters
        </Button>
      </div>
    </form>
  );
}
