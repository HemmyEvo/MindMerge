import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  INITIAL_TOUR_STATE,
  controlsFor,
  keyToAction,
  progressLabel,
  tourReducer,
} from '../lib/tourEngine';
import { createProgressStore } from '../lib/tourProgress';
import { useAnnounce } from './useAnnounce';

// Reads the browser storage lazily. The access itself can throw inside a
// sandboxed iframe, and createProgressStore wraps this call in a try.
// (This file lives in hooks/, so the components/ compliance scan is not
// affected, and only callers that pass a progressKey ever reach it.)
function getBrowserStorage() {
  return window.localStorage;
}

/**
 * Connects the pure Tour_Engine pieces to React (R-GP-10.5-10.10, 11.11, 11.17).
 *
 * It owns:
 *  - the step state machine (tourReducer),
 *  - the optional progress store (only when `progressKey` is given),
 *  - the screen reader announcement for each step,
 *  - the keyboard rules (keyToAction),
 *  - the onFinish / onClose callbacks.
 *
 * It makes no resolver call and writes nothing outside the browser.
 *
 * @param {object}   options
 * @param {Array}    options.steps       validated step list
 * @param {'inline'|'overlay'} [options.mode='inline']
 * @param {string}   [options.progressKey]  localStorage key; omit to save nothing
 * @param {Function} [options.onFinish]  called once when the last step is finished
 * @param {Function} [options.onClose]   called once when the tour is skipped
 * @param {boolean}  [options.dialogOpen] true while a child dialog owns Escape
 * @returns {{
 *   state: {open: boolean, index: number, finished: boolean},
 *   step: object|undefined, label: string, controls: object,
 *   dispatch: Function, restart: Function, onKeyDown: Function,
 *   persistent: boolean
 * }}
 */
export function useTourEngine({
  steps,
  mode = 'inline',
  progressKey,
  onFinish,
  onClose,
  dialogOpen = false,
}) {
  const announce = useAnnounce();
  const stepCount = Array.isArray(steps) ? steps.length : 0;

  // One store per key. It is built once, so the probe write happens once.
  const store = useMemo(
    () => (progressKey ? createProgressStore(getBrowserStorage, progressKey) : null),
    [progressKey],
  );

  // The reducer needs the step count, so wrap it. The first state is either
  // the saved step (inline walkthrough) or step 1.
  const [state, rawDispatch] = useReducer(
    (current, action) => tourReducer(current, action, stepCount),
    null,
    () => {
      const open = { ...INITIAL_TOUR_STATE, open: true };
      if (!store || stepCount < 1) return open;
      const saved = store.load(stepCount);
      return { open: true, index: saved.step, finished: false };
    },
  );

  // Keep the newest callbacks without re-running the effects below.
  const callbacks = useRef({ onFinish, onClose });
  callbacks.current = { onFinish, onClose };

  const dispatch = useCallback(
    (action) => rawDispatch(typeof action === 'string' ? { type: action } : action),
    [],
  );

  // "Restart": forget the saved step and open the first step (R-GP-10.9).
  const restart = useCallback(() => {
    if (store) store.clear();
    rawDispatch({ type: 'START' });
  }, [store]);

  // Save progress on a step change and when the tour is finished (R-GP-10.6).
  useEffect(() => {
    if (!store) return;
    if (state.index === 0 && !state.finished) {
      // Step 1 is the default, so remove the key instead of keeping a stale one.
      store.clear();
      return;
    }
    store.save({ step: state.index, completed: state.finished });
  }, [store, state.index, state.finished]);

  // Announce "Step N of M: title" when the step changes (R-GP-10.5, 11.11).
  // An inline card is already on the page at load, so it stays quiet the
  // first time; an overlay tour was opened on purpose, so it announces at once.
  const firstRender = useRef(true);
  const step = Array.isArray(steps) ? steps[state.index] : undefined;
  useEffect(() => {
    const isFirst = firstRender.current;
    firstRender.current = false;
    if (!state.open || !step) return;
    if (isFirst && mode === 'inline') return;
    announce(`${progressLabel(state.index, stepCount)}: ${step.title}`);
    // announce is stable; step identity follows state.index.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index, state.open]);

  // Tell the caller once when the tour closes. wasOpen avoids a call on mount.
  const wasOpen = useRef(state.open);
  useEffect(() => {
    if (wasOpen.current && !state.open) {
      const cb = state.finished ? callbacks.current.onFinish : callbacks.current.onClose;
      if (typeof cb === 'function') cb();
    }
    wasOpen.current = state.open;
  }, [state.open, state.finished]);

  const handleKey = useCallback(
    (event) => {
      const type = keyToAction(event, { dialogOpen });
      if (!type) return;
      event.preventDefault();
      rawDispatch({ type });
    },
    [dialogOpen],
  );

  // Overlay mode: the card does not own the whole page, so listen on document
  // while the tour is open. Inline mode uses the onKeyDown on the card instead,
  // so arrow keys outside the card are never taken.
  useEffect(() => {
    if (mode !== 'overlay' || !state.open) return undefined;
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [mode, state.open, handleKey]);

  return {
    state,
    step,
    label: stepCount > 0 ? progressLabel(state.index, stepCount) : '',
    controls: controlsFor(state, Math.max(stepCount, 1)),
    dispatch,
    restart,
    onKeyDown: handleKey,
    persistent: store ? store.persistent : false,
  };
}

export default useTourEngine;
