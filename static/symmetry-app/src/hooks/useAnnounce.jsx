import { createContext, useCallback, useContext, useMemo, useState } from 'react';

// Default when a component renders outside the provider: do nothing.
const AnnounceContext = createContext(() => {});

/**
 * Owns one visually hidden `aria-live="polite"` region so screen readers hear
 * status changes (for example "Round started"). Wrap the app once; any child
 * can call `useAnnounce()`.
 */
export function AnnounceProvider({ children }) {
  const [entry, setEntry] = useState({ id: 0, text: '' });

  const announce = useCallback((message) => {
    // A new id re-creates the text node, so the same message can be read twice.
    setEntry((prev) => ({ id: prev.id + 1, text: String(message || '') }));
  }, []);

  const value = useMemo(() => announce, [announce]);

  return (
    <AnnounceContext.Provider value={value}>
      {children}
      <div className="sy-sr-only" aria-live="polite" aria-atomic="true" role="status">
        <span key={entry.id}>{entry.text}</span>
      </div>
    </AnnounceContext.Provider>
  );
}

/** @returns {(message: string) => void} announce */
export function useAnnounce() {
  return useContext(AnnounceContext);
}
