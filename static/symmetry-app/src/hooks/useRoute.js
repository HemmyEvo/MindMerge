import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { view } from '@forge/bridge';
import { buildPath, parsePath } from '../lib/router';

/**
 * Small in-memory history used when `view.createHistory()` is not available
 * (for example it rejects). The app still works; only the browser URL and the
 * back button are not kept in sync (R-GP-4.3).
 */
function createMemoryHistory(startPath) {
  let current = startPath;
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(current));
  return {
    getPath: () => current,
    push(path) {
      current = path;
      notify();
    },
    replace(path) {
      current = path;
      notify();
    },
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/**
 * Wraps the history object from Forge so the hook only deals with plain path
 * strings. Forge's history follows the `history` package: `location` holds
 * `pathname` and `search`, and `listen` returns an unsubscribe function.
 */
function wrapForgeHistory(history) {
  const readPath = () => {
    const loc = history.location || {};
    return `${loc.pathname || '/'}${loc.search || ''}`;
  };
  return {
    getPath: readPath,
    push: (path) => history.push(path),
    replace: (path) => history.replace(path),
    // The listener signature differs between `history` versions
    // ((location, action) or ({ location, action })), so ignore the
    // arguments and read the current path instead.
    listen: (fn) => history.listen(() => fn(readPath())),
  };
}

/**
 * Keeps the current route in sync with the Jira URL.
 *
 * Why `view.createHistory()`: the page runs inside an iframe, so Forge gives
 * it a history object that updates the real Jira address bar and back button.
 *
 * @returns {{
 *   ready: boolean,                                  // false until the first path is known
 *   route: { name: string, params: object },         // result of parsePath
 *   navigate: (name: string, params?: object) => void, // push a new entry
 *   replace: (name: string, params?: object) => void,  // swap the current entry
 * }}
 */
export function useRoute() {
  const historyRef = useRef(null);
  const [path, setPath] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let unlisten = null;

    const attach = (history) => {
      if (cancelled) return;
      historyRef.current = history;
      setPath(history.getPath());
      unlisten = history.listen((next) => {
        if (!cancelled) setPath(next);
      });
    };

    // Any failure (rejection, or a throw while wrapping) falls back to memory.
    Promise.resolve()
      .then(() => view.createHistory())
      .then((history) => attach(wrapForgeHistory(history)))
      .catch(() => attach(createMemoryHistory('/')));

    return () => {
      cancelled = true;
      if (typeof unlisten === 'function') unlisten();
    };
  }, []);

  const route = useMemo(() => parsePath(path === null ? '/' : path), [path]);

  const navigate = useCallback((name, params) => {
    if (historyRef.current) historyRef.current.push(buildPath(name, params));
  }, []);

  const replace = useCallback((name, params) => {
    if (historyRef.current) historyRef.current.replace(buildPath(name, params));
  }, []);

  return { ready: path !== null, route, navigate, replace };
}
