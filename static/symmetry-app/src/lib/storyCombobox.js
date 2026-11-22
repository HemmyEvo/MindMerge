// Pure logic for the story combobox (no React, no Forge imports).

// Move the story whose issue key equals the typed text to the top.
// Matching ignores case and surrounding spaces. Returns a new array with the
// same stories; the input is not changed.
export function promoteExactKey(stories, text) {
  const list = Array.isArray(stories) ? stories.slice() : [];
  if (typeof text !== 'string') return list;
  const typed = text.trim().toLowerCase();
  if (!typed) return list;
  const index = list.findIndex(
    (story) => story && typeof story.issueKey === 'string' && story.issueKey.toLowerCase() === typed
  );
  if (index <= 0) return list;
  const [match] = list.splice(index, 1);
  return [match, ...list];
}

// `optionCount` counts every row in the list, including the "Load more" row.
// `selectedIndex` is set by Enter on an active option and is null otherwise.
// The component reads it and selects that row.
export const initialComboboxState = Object.freeze({
  open: false,
  activeIndex: -1,
  optionCount: 0,
  selectedIndex: null,
});

// Keep an index inside [-1, optionCount - 1].
function clampIndex(index, optionCount) {
  if (!Number.isInteger(index) || optionCount <= 0) return -1;
  return Math.max(-1, Math.min(index, optionCount - 1));
}

function normalizeCount(count) {
  return Number.isInteger(count) && count > 0 ? count : 0;
}

// Actions:
//   { type: 'OPEN' }, { type: 'CLOSE' }
//   { type: 'SET_COUNT', optionCount }  (the list changed; the active row resets)
//   { type: 'KEY', key }                (ArrowDown, ArrowUp, Home, End, Enter, Escape, Tab)
// selectedIndex is reset to null by every action, so it only reports the Enter that just happened.
export function comboboxReducer(state, action) {
  const current = { ...initialComboboxState, ...(state || {}), selectedIndex: null };
  const count = normalizeCount(current.optionCount);
  const base = { ...current, optionCount: count, activeIndex: clampIndex(current.activeIndex, count) };
  if (!action || typeof action.type !== 'string') return base;

  switch (action.type) {
    case 'OPEN':
      return { ...base, open: true };
    case 'CLOSE':
      return { ...base, open: false, activeIndex: -1 };
    case 'SET_COUNT':
      // New results: forget the old highlight, because the rows are different.
      return { ...base, optionCount: normalizeCount(action.optionCount), activeIndex: -1 };
    case 'KEY':
      break;
    default:
      return base;
  }

  switch (action.key) {
    case 'ArrowDown':
      if (count === 0) return { ...base, open: true };
      // Opening with the arrow lands on the first row. Moving stops at the last row.
      return { ...base, open: true, activeIndex: base.open ? Math.min(base.activeIndex + 1, count - 1) : 0 };
    case 'ArrowUp':
      if (count === 0) return { ...base, open: true };
      // From "no active row" go to the last row. Moving stops at the first row.
      return {
        ...base,
        open: true,
        activeIndex: base.activeIndex < 0 ? count - 1 : Math.max(base.activeIndex - 1, 0),
      };
    case 'Home':
      return base.open && count > 0 ? { ...base, activeIndex: 0 } : base;
    case 'End':
      return base.open && count > 0 ? { ...base, activeIndex: count - 1 } : base;
    case 'Enter':
      if (base.open && base.activeIndex >= 0 && base.activeIndex < count) {
        return { ...base, open: false, selectedIndex: base.activeIndex, activeIndex: -1 };
      }
      return base;
    case 'Escape':
    case 'Tab':
      return { ...base, open: false, activeIndex: -1 };
    default:
      return base;
  }
}
