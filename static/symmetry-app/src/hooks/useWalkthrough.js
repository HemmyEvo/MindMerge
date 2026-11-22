import { useCallback, useReducer, useState } from 'react';
import { INITIAL_TOUR_STATE, keyToAction, tourReducer } from '../lib/tourEngine';
import { BEATS, firstBeatOfNextPhase, firstBeatOfPhase, positionOf } from '../lib/walkthroughPhases';

const LAST = BEATS.length - 1;

/**
 * State of the demo walkthrough (R-GP-15.3, 15.12, 15.14).
 *
 * It reuses the same step state machine as the other guides (`tourReducer`
 * and `keyToAction` from lib/tourEngine.js), run over the flat list of beats.
 * "finished" means the user went past the last beat, so the host shows the
 * final screen.
 *
 * Everything is kept in memory. It calls no resolver and saves nothing.
 *
 * Returns the current beat, its position label, and the actions the buttons use.
 */
export function useWalkthrough() {
  const [state, dispatch] = useReducer(
    (current, action) => tourReducer(current, action, BEATS.length),
    { ...INITIAL_TOUR_STATE, open: true },
  );
  // Replay changes this number, which restarts the typing of the same text.
  const [replayCount, setReplayCount] = useState(0);
  const [paused, setPaused] = useState(false);

  // Leaving the final screen to go to a step means "start again", then jump.
  const goTo = useCallback(
    (index) => {
      dispatch({ type: 'START' });
      dispatch({ type: 'GOTO', index });
      setPaused(false);
    },
    [],
  );

  const next = useCallback(() => {
    dispatch({ type: 'NEXT' });
    setPaused(false);
  }, []);

  const back = useCallback(() => {
    if (state.finished) {
      goTo(LAST);
      return;
    }
    dispatch({ type: 'BACK' });
    setPaused(false);
  }, [state.finished, goTo]);

  // "Skip phase": go to the first beat of the next phase, or to the end.
  const skipPhase = useCallback(() => {
    const target = firstBeatOfNextPhase(state.index);
    if (target === null) {
      dispatch({ type: 'GOTO', index: LAST });
      dispatch({ type: 'FINISH' });
    } else {
      dispatch({ type: 'GOTO', index: target });
    }
    setPaused(false);
  }, [state.index]);

  const jumpToPhase = useCallback((phaseIndex) => goTo(firstBeatOfPhase(phaseIndex)), [goTo]);
  const restart = useCallback(() => goTo(0), [goTo]);

  const replay = useCallback(() => {
    setReplayCount((n) => n + 1);
    setPaused(false);
  }, []);

  const togglePause = useCallback(() => setPaused((p) => !p), []);

  // Arrow keys move one beat. Escape is left to the dialog (it closes natively).
  const onKeyDown = useCallback(
    (event) => {
      const type = keyToAction(event);
      if (type === 'NEXT') {
        event.preventDefault();
        next();
      } else if (type === 'BACK') {
        event.preventDefault();
        back();
      }
    },
    [next, back],
  );

  const index = Math.min(state.index, LAST);
  return {
    finished: state.finished,
    index,
    beat: BEATS[index],
    position: positionOf(index),
    replayCount,
    paused,
    isFirst: index === 0,
    isLast: index === LAST,
    next,
    back,
    skipPhase,
    jumpToPhase,
    restart,
    replay,
    togglePause,
    onKeyDown,
  };
}

export default useWalkthrough;
