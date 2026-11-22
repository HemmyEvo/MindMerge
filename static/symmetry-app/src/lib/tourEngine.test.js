/**
 * Example tests for the Tour_Engine logic and the progress store.
 */
import {
  tourReducer,
  controlsFor,
  progressLabel,
  keyToAction,
  validateSteps,
  nextFocusIndex,
  pickDock,
} from './tourEngine';
import {
  encodeProgress,
  decodeProgress,
  createProgressStore,
} from './tourProgress';

const run = (state, type, n, extra = {}) =>
  tourReducer(state, { type, ...extra }, n);

describe('tourReducer', () => {
  const closed = { open: false, index: 0, finished: false };

  test('START opens at step 0', () => {
    expect(run({ open: false, index: 2, finished: true }, 'START', 5)).toEqual({
      open: true,
      index: 0,
      finished: false,
    });
  });

  test('NEXT moves by one and FINISH only acts on the last step', () => {
    const s = run(run(closed, 'START', 3), 'NEXT', 3);
    expect(s.index).toBe(1);
    expect(run(s, 'FINISH', 3)).toBe(s);
  });

  test('NEXT on the last step finishes', () => {
    const last = { open: true, index: 2, finished: false };
    expect(run(last, 'NEXT', 3)).toEqual({
      open: false,
      index: 2,
      finished: true,
    });
    expect(run(last, 'NEXT', 3)).toEqual(run(last, 'FINISH', 3));
  });

  test('BACK on the first step is unchanged', () => {
    const first = { open: true, index: 0, finished: false };
    expect(run(first, 'BACK', 3)).toBe(first);
  });

  test('SKIP closes, keeps index, is not finished', () => {
    expect(run({ open: true, index: 1, finished: false }, 'SKIP', 3)).toEqual({
      open: false,
      index: 1,
      finished: false,
    });
  });

  test('GOTO clamps to the valid range', () => {
    const s = { open: true, index: 0, finished: false };
    expect(run(s, 'GOTO', 4, { index: 99 }).index).toBe(3);
    expect(run(s, 'GOTO', 4, { index: -5 }).index).toBe(0);
  });
});

describe('controlsFor and progressLabel', () => {
  test('first, middle and last step', () => {
    expect(controlsFor({ index: 0 }, 3)).toEqual({
      canBack: false,
      showNext: true,
      showFinish: false,
      showSkip: true,
    });
    expect(controlsFor({ index: 2 }, 3)).toMatchObject({
      canBack: true,
      showNext: false,
      showFinish: true,
    });
  });

  test('label text', () => {
    expect(progressLabel(0, 7)).toBe('Step 1 of 7');
    expect(progressLabel(6, 7)).toBe('Step 7 of 7');
  });
});

describe('keyToAction', () => {
  const key = (k, extra = {}) => ({ key: k, target: { tagName: 'BUTTON' }, ...extra });

  test('maps arrows and Escape', () => {
    expect(keyToAction(key('ArrowRight'), {})).toBe('NEXT');
    expect(keyToAction(key('ArrowLeft'), {})).toBe('BACK');
    expect(keyToAction(key('Escape'), {})).toBe('SKIP');
    expect(keyToAction(key('Enter'), {})).toBeNull();
  });

  test('ignores modifiers, text fields and an open dialog', () => {
    expect(keyToAction(key('ArrowRight', { ctrlKey: true }), {})).toBeNull();
    expect(keyToAction(key('ArrowRight', { shiftKey: true }), {})).toBeNull();
    expect(
      keyToAction({ key: 'ArrowRight', target: { tagName: 'INPUT' } }, {})
    ).toBeNull();
    expect(keyToAction(key('Escape'), { dialogOpen: true })).toBeNull();
  });
});

describe('validateSteps', () => {
  const good = [
    { id: 'a', kind: 'highlight', title: 'A', text: 't', route: '/', target: 'x' },
    { id: 'b', kind: 'card', title: 'B', text: 't', instructions: ['do it'], copy: [{ id: 'url', label: 'Copy URL' }] },
  ];

  test('accepts valid steps', () => {
    expect(validateSteps(good)).toEqual([]);
  });

  test('reports duplicates, bad kinds, missing fields and bad copy ids', () => {
    expect(validateSteps([good[0], { ...good[0] }]).length).toBeGreaterThan(0);
    expect(validateSteps([{ id: 'z', kind: 'weird' }]).length).toBeGreaterThan(0);
    expect(validateSteps([{ id: 'h', kind: 'highlight' }]).length).toBe(2);
    expect(validateSteps([{ id: 'c', kind: 'card', instructions: [] }]).length).toBe(1);
    expect(
      validateSteps([{ ...good[1], copy: [{ id: 'nope' }] }]).length
    ).toBe(1);
    expect(validateSteps([]).length).toBe(1);
  });
});

describe('nextFocusIndex', () => {
  test('wraps in both directions', () => {
    expect(nextFocusIndex(3, 2, 'forward')).toBe(0);
    expect(nextFocusIndex(3, 0, 'backward')).toBe(2);
    expect(nextFocusIndex(1, 0, 'forward')).toBe(0);
  });
});

describe('pickDock', () => {
  const vp = { width: 360, height: 640 };
  const contains = (r, x, y) =>
    x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;

  test('target in the upper half puts the card at the bottom', () => {
    const rect = { left: 10, top: 20, width: 100, height: 40 };
    const dock = pickDock(rect, vp);
    expect(dock.vertical).toBe('bottom');
    expect(contains(dock.region, 60, 40)).toBe(false);
    expect(dock.region.x + dock.region.width).toBeLessThanOrEqual(vp.width);
    expect(dock.region.y + dock.region.height).toBeLessThanOrEqual(vp.height);
  });

  test('target in the lower half puts the card on top', () => {
    const dock = pickDock({ left: 0, top: 500, width: 100, height: 40 }, vp);
    expect(dock.vertical).toBe('top');
    expect(dock.region.y).toBe(0);
  });

  test('no target still gives a dock inside the viewport', () => {
    const dock = pickDock(null, { width: 1200, height: 800 });
    expect(dock.region.y + dock.region.height).toBeLessThanOrEqual(800);
    expect(dock.horizontal).not.toBe('full');
  });
});

describe('progress codec', () => {
  test('round trip', () => {
    const raw = encodeProgress({ step: 3, completed: true });
    expect(decodeProgress(raw, 7)).toEqual({ step: 3, completed: true });
  });

  test('bad input gives the default', () => {
    const def = { step: 0, completed: false };
    expect(decodeProgress(null, 7)).toEqual(def);
    expect(decodeProgress('not json', 7)).toEqual(def);
    expect(decodeProgress('[1]', 7)).toEqual(def);
    expect(decodeProgress('{"v":2,"step":1}', 7)).toEqual(def);
    expect(decodeProgress('{"v":1,"step":7}', 7)).toEqual(def);
    expect(decodeProgress('{"v":1,"step":1.5}', 7)).toEqual(def);
    expect(decodeProgress('{"v":1,"step":2,"completed":"yes"}', 7)).toEqual({
      step: 2,
      completed: false,
    });
  });
});

describe('createProgressStore', () => {
  const memory = () => {
    const data = {};
    return {
      data,
      setItem: (k, v) => { data[k] = String(v); },
      getItem: (k) => (k in data ? data[k] : null),
      removeItem: (k) => { delete data[k]; },
    };
  };

  test('saves, loads and clears, and leaves no probe key', () => {
    const mem = memory();
    const store = createProgressStore(() => mem);
    expect(store.persistent).toBe(true);
    store.save({ step: 4, completed: false });
    expect(store.load(7)).toEqual({ step: 4, completed: false });
    store.clear();
    expect(store.load(7)).toEqual({ step: 0, completed: false });
    expect(Object.keys(mem.data)).toEqual([]);
  });

  test('is a no-op when storage access throws', () => {
    const store = createProgressStore(() => {
      throw new Error('SecurityError');
    });
    expect(store.persistent).toBe(false);
    expect(() => store.save({ step: 1, completed: false })).not.toThrow();
    expect(store.load(7)).toEqual({ step: 0, completed: false });
    expect(() => store.clear()).not.toThrow();
  });

  test('is a no-op when the probe write fails', () => {
    const bad = { ...memory(), setItem: () => { throw new Error('quota'); } };
    expect(createProgressStore(() => bad).persistent).toBe(false);
  });

  test('a later quota error does not reach the caller', () => {
    const mem = memory();
    const store = createProgressStore(() => mem);
    mem.setItem = () => { throw new Error('quota'); };
    expect(() => store.save({ step: 1, completed: false })).not.toThrow();
  });
});
