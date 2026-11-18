import { useId, useRef, useState } from 'react';

/**
 * Accessible tabs (WAI-ARIA tabs pattern, R-GP-4.7, R-GP-4.9).
 *
 * - Only the selected tab is in the Tab order (roving tabindex); the arrow
 *   keys, Home, and End move between tabs. Selection follows focus.
 * - Only the selected panel is rendered.
 *
 * Props:
 *  tabs          [{ id, label, content }]   `content` is the panel body
 *  label         string    accessible name for the tab list
 *  value         string    selected tab id (controlled; optional)
 *  defaultValue  string    initial tab id when uncontrolled (default: first)
 *  onChange      (id) => void   called when the selection changes
 */
export default function Tabs({ tabs, label, value, defaultValue, onChange }) {
  const baseId = useId();
  const [inner, setInner] = useState(defaultValue ?? tabs[0]?.id);
  const tabRefs = useRef({});

  const controlled = value !== undefined;
  const current = controlled ? value : inner;
  // Fall back to the first tab if the selected id no longer exists.
  const selected = tabs.some((t) => t.id === current) ? current : tabs[0]?.id;

  function select(id) {
    if (!controlled) setInner(id);
    if (onChange && id !== selected) onChange(id);
  }

  function handleKeyDown(event) {
    const index = tabs.findIndex((t) => t.id === selected);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;

    event.preventDefault();
    const id = tabs[next].id;
    select(id);
    tabRefs.current[id]?.focus();
  }

  if (!tabs.length) return null;

  return (
    <div className="sy-tabs">
      <div
        role="tablist"
        aria-label={label}
        className="sy-tabs__list"
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab) => {
          const isSelected = tab.id === selected;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              className="sy-tabs__tab"
              onClick={() => select(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) =>
        tab.id === selected ? (
          <div
            key={tab.id}
            role="tabpanel"
            id={`${baseId}-panel-${tab.id}`}
            aria-labelledby={`${baseId}-tab-${tab.id}`}
            tabIndex={0}
            className="sy-tabs__panel"
          >
            {tab.content}
          </div>
        ) : null,
      )}
    </div>
  );
}
