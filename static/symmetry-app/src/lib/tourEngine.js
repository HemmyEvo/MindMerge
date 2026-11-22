/**
 * Tour_Engine logic (R-GP-10.2, 10.3, 10.5, 10.6, 11.2, 11.6-11.10, 11.15, 11.17).
 *
 * Pure functions only: no React, no DOM access, no timers. One state machine
 * runs both the Help tour (overlay mode) and the MCP walkthrough (inline mode),
 * so the buttons, the keyboard and the step counter text can never disagree.
 *
 * State shape: { open: boolean, index: number, finished: boolean }
 */

/** The state of a tour that has never been opened. */
export const INITIAL_TOUR_STATE = Object.freeze({
  open: false,
  index: 0,
  finished: false,
});

/** Keep an index inside [0, stepCount - 1]. Non-numbers become 0. */
function clampIndex(value, stepCount) {
  const last = Math.max(0, stepCount - 1);
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(last, Math.max(0, n));
}

/**
 * Step state machine.
 *
 * Actions are objects like `{ type: 'NEXT' }`. `GOTO` carries `index`.
 * An unknown action, or a stepCount below 1, returns the state unchanged.
 * Returning the same object (not a copy) lets React skip a re-render.
 */
export function tourReducer(state, action, stepCount) {
  if (!Number.isInteger(stepCount) || stepCount < 1) return state;
  const last = stepCount - 1;
  const type = action && action.type;

  switch (type) {
    case 'START':
      // Also used for "Restart tour" and "Restart".
      return { open: true, index: 0, finished: false };

    case 'GOTO': {
      // Used when saved progress is restored. Any integer is limited to range.
      const index = clampIndex(action.index, stepCount);
      return index === state.index ? state : { ...state, index };
    }

    case 'NEXT':
      // On the last step Next behaves as Finish (R-GP-11.6).
      if (state.index >= last) {
        return tourReducer(state, { type: 'FINISH' }, stepCount);
      }
      return { ...state, index: clampIndex(state.index + 1, stepCount) };

    case 'BACK':
      // Back on the first step stays on the first step (R-GP-11.8).
      if (state.index <= 0) return state;
      return { ...state, index: clampIndex(state.index - 1, stepCount) };

    case 'FINISH':
      // Only acts on the last step.
      if (state.index !== last) return state;
      return { open: false, index: state.index, finished: true };

    case 'SKIP':
      // Closes without marking the tour as finished; index is kept.
      return { open: false, index: state.index, finished: false };

    default:
      return state;
  }
}

/**
 * Which controls to show. The buttons read this, so they follow the reducer.
 * Finish and Next are never both shown.
 */
export function controlsFor(state, stepCount) {
  const last = stepCount - 1;
  return {
    canBack: state.index > 0,
    showNext: state.index < last,
    showFinish: state.index === last,
    showSkip: true,
  };
}

/** "Step N of M". The only place this text is built (R-GP-10.3, 11.4). */
export function progressLabel(index, count) {
  return `Step ${index + 1} of ${count}`;
}

/**
 * Turn a keyboard event into a tour action, or null.
 * Tab and Enter are not handled: native buttons already do the right thing.
 */
export function keyToAction(event, { dialogOpen = false } = {}) {
  if (!event || dialogOpen) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return null;
  }
  const tag = event.target && event.target.tagName;
  if (typeof tag === 'string') {
    const t = tag.toLowerCase();
    if (t === 'input' || t === 'textarea' || t === 'select') return null;
  }
  switch (event.key) {
    case 'ArrowRight':
      return 'NEXT';
    case 'ArrowLeft':
      return 'BACK';
    case 'Escape':
      return 'SKIP';
    default:
      return null;
  }
}

const CARD_KINDS = ['highlight', 'card'];
const COPY_IDS = ['url', 'config'];

/**
 * Check a step list. Returns an array of problem strings (empty when valid).
 */
export function validateSteps(steps) {
  const problems = [];
  if (!Array.isArray(steps) || steps.length === 0) {
    return ['steps must be a non-empty array'];
  }
  const seen = new Set();
  steps.forEach((step, i) => {
    const where = `step ${i + 1}`;
    if (!step || typeof step !== 'object') {
      problems.push(`${where}: must be an object`);
      return;
    }
    if (typeof step.id !== 'string' || step.id.trim() === '') {
      problems.push(`${where}: id must be a non-empty string`);
    } else if (seen.has(step.id)) {
      problems.push(`${where}: duplicate id "${step.id}"`);
    } else {
      seen.add(step.id);
    }
    if (!CARD_KINDS.includes(step.kind)) {
      problems.push(`${where}: unknown kind "${step.kind}"`);
      return;
    }
    if (step.kind === 'highlight') {
      if (typeof step.route !== 'string' || step.route === '') {
        problems.push(`${where}: highlight step needs a route`);
      }
      if (typeof step.target !== 'string' || step.target === '') {
        problems.push(`${where}: highlight step needs a target`);
      }
    } else if (
      !Array.isArray(step.instructions) ||
      step.instructions.length === 0
    ) {
      problems.push(`${where}: card step needs at least one instruction`);
    }
    if (step.copy !== undefined) {
      if (!Array.isArray(step.copy)) {
        problems.push(`${where}: copy must be an array`);
      } else {
        step.copy.forEach((c) => {
          if (!c || !COPY_IDS.includes(c.id)) {
            problems.push(
              `${where}: copy id must be one of ${COPY_IDS.join(', ')}`
            );
          }
        });
      }
    }
  });
  return problems;
}

/**
 * Focus trap helper. Returns the next focus index, wrapping around.
 * `direction` is 'forward' / 1 or 'backward' / -1.
 */
export function nextFocusIndex(count, current, direction) {
  if (!Number.isInteger(count) || count < 1) return 0;
  const step = direction === 'backward' || direction === -1 ? -1 : 1;
  const from = Number.isInteger(current) ? current : 0;
  return (((from + step) % count) + count) % count;
}

/** Card size rules shared with the CSS dock classes. */
const NARROW_VIEWPORT_PX = 720;
const CARD_MAX_WIDTH = 360;
const CARD_MAX_HEIGHT = 240;
const CARD_MARGIN = 16;
const CARD_HEIGHT_RATIO = 0.45;

/**
 * Choose where the tour card sits so it never covers the target.
 *
 * `targetRect` is a `getBoundingClientRect()` result (or null when there is no
 * target); `viewport` is `{ width, height }`.
 *
 * Returns `{ vertical, horizontal, region }`:
 * - vertical: 'top' or 'bottom', the half that does NOT hold the target center.
 * - horizontal: 'left' or 'right' on wide screens, 'full' below 720 px.
 * - region: the card box `{ x, y, width, height }` inside the viewport.
 *
 * The card is at most 45% of the viewport height, so it stays entirely in the
 * half that does not contain the target center.
 */
export function pickDock(targetRect, viewport) {
  const vw = viewport.width;
  const vh = viewport.height;
  const narrow = vw < NARROW_VIEWPORT_PX;

  const hasTarget =
    targetRect &&
    Number.isFinite(targetRect.left) &&
    Number.isFinite(targetRect.top) &&
    Number.isFinite(targetRect.width) &&
    Number.isFinite(targetRect.height);
  const cx = hasTarget ? targetRect.left + targetRect.width / 2 : vw / 2;
  const cy = hasTarget ? targetRect.top + targetRect.height / 2 : vh / 2;

  // Target in the upper half -> card at the bottom, otherwise at the top.
  const vertical = cy < vh / 2 ? 'bottom' : 'top';
  // Target in the left half -> card on the right, otherwise on the left.
  const horizontal = narrow ? 'full' : cx < vw / 2 ? 'right' : 'left';

  const height = Math.floor(Math.min(CARD_MAX_HEIGHT, vh * CARD_HEIGHT_RATIO));
  const width = narrow ? vw : Math.min(CARD_MAX_WIDTH, vw - CARD_MARGIN * 2);
  const y = vertical === 'top' ? 0 : vh - height;
  const x = horizontal === 'right' ? vw - width : 0;

  return { vertical, horizontal, region: { x, y, width, height } };
}
