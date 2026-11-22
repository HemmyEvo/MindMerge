/**
 * Walkthrough progress codec and store (R-GP-10.6, 10.8, 10.9, 10.10).
 *
 * Progress lives only in the browser's localStorage. No resolver call, no
 * account id, no site and no URL are stored. Nothing here throws to the screen.
 */

/** Storage key used by the MCP walkthrough. */
export const MCP_PROGRESS_KEY = 'symmetry.tour.mcp.v1';

/** Key used for the availability probe write. */
export const PROBE_KEY = 'symmetry.tour.__probe';

const DEFAULT_PROGRESS = Object.freeze({ step: 0, completed: false });

/** Turn { step, completed } into the stored text. */
export function encodeProgress({ step, completed }) {
  return JSON.stringify({ v: 1, step, completed: completed === true });
}

/**
 * Read stored text. Never throws and always returns a valid result:
 * anything unusable gives { step: 0, completed: false }.
 */
export function decodeProgress(raw, stepCount) {
  if (typeof raw !== 'string') return { ...DEFAULT_PROGRESS };
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return { ...DEFAULT_PROGRESS };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ...DEFAULT_PROGRESS };
  }
  if (data.v !== 1) return { ...DEFAULT_PROGRESS };
  const step = data.step;
  if (
    !Number.isInteger(step) ||
    !Number.isInteger(stepCount) ||
    step < 0 ||
    step > stepCount - 1
  ) {
    return { ...DEFAULT_PROGRESS };
  }
  return { step, completed: data.completed === true };
}

/**
 * Guarded wrapper around localStorage.
 *
 * `getStorage` is a function so that reading `window.localStorage` happens
 * inside a try (a sandboxed iframe can throw SecurityError there). A probe
 * write decides once whether storage works; if not, the store is a no-op and
 * `persistent` is false. Each call also has its own try/catch because a quota
 * error can appear later.
 */
export function createProgressStore(getStorage, key = MCP_PROGRESS_KEY) {
  let storage = null;
  try {
    const candidate = getStorage();
    if (candidate) {
      candidate.setItem(PROBE_KEY, '1');
      candidate.removeItem(PROBE_KEY);
      storage = candidate;
    }
  } catch (e) {
    storage = null;
  }

  return {
    persistent: storage !== null,

    load(stepCount) {
      if (!storage) return { ...DEFAULT_PROGRESS };
      try {
        return decodeProgress(storage.getItem(key), stepCount);
      } catch (e) {
        return { ...DEFAULT_PROGRESS };
      }
    },

    save(progress) {
      if (!storage) return;
      try {
        storage.setItem(key, encodeProgress(progress));
      } catch (e) {
        // Ignore: saving is optional and must never break the screen.
      }
    },

    clear() {
      if (!storage) return;
      try {
        storage.removeItem(key);
      } catch (e) {
        // Ignore for the same reason.
      }
    },
  };
}
