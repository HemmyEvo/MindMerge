import { useCallback, useEffect, useRef, useState } from 'react';
import {
  findWordAtCharIndex,
  formatForSpeech,
  mapSpeechOffsetToDisplayEnd,
  mouthShapeForWord,
  pickBestFemaleVoice,
  splitIntoSentences,
} from '../lib/speechVoice';

const ESTIMATED_SPEECH_CPS = 15.5;
const SENTENCE_PAUSE_MS = 100;
const ONLINE_START_TIMEOUT_MS = 3500;
const VISEME_STEP_MS = 95;
// Small gap after speechSynthesis.cancel() so Chromium never drops the next speak().
const CANCEL_SETTLE_MS = 60;
// Brief wait on cold start if browser hasn't populated getVoices() yet.
const VOICES_WAIT_MS = 160;

function getSynth() {
  if (typeof window === 'undefined') return null;
  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') {
    return null;
  }
  return window.speechSynthesis;
}

/** Preloads browser voices early so neural/natural female voices are ready before speaking. */
export function primeVoices() {
  const synth = getSynth();
  if (!synth) return;
  try {
    synth.getVoices();
  } catch {
    // Ignore browser errors.
  }
}

/**
 * Zero-API browser Text-to-Speech hook (always on when supported) synchronized
 * tightly with text reveal and robot mouth visemes.
 */
export function useSpeech(text, { paused = false, reduced = false, resetKey = 0 } = {}) {
  const synth = getSynth();
  const supported = Boolean(synth);

  const [speaking, setSpeaking] = useState(false);
  const [mouthShape, setMouthShape] = useState('rest');
  const [revealedLength, setRevealedLength] = useState(() => (reduced ? (text ? text.length : 0) : 0));
  const [blocked, setBlocked] = useState(false);

  const voicesRef = useRef([]);
  const sentencesRef = useRef([]);
  const sentenceIdxRef = useRef(0);
  const revealedRef = useRef(0);
  const boundarySeenRef = useRef(false);
  const boundaryTargetRef = useRef(0);
  const activeWordRef = useRef('');
  const wordStartMsRef = useRef(0);
  const sentenceStartMsRef = useRef(0);
  const lastVisemeMsRef = useRef(0);
  const lastMouthRef = useRef('rest');
  const pauseTimerRef = useRef(null);
  const speakDelayTimerRef = useRef(null);
  const stallTimerRef = useRef(null);
  const rafRef = useRef(null);
  const runIdRef = useRef(0);
  const textRef = useRef(text);
  const reducedRef = useRef(reduced);
  textRef.current = text;
  reducedRef.current = reduced;

  const clearLoops = useCallback(() => {
    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (rafRef.current && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(
    ({ keepProgress = false } = {}) => {
      runIdRef.current += 1;
      clearLoops();
      let cancelledActive = false;
      if (synth) {
        try {
          if (synth.speaking || synth.pending) {
            synth.cancel();
            cancelledActive = true;
          }
        } catch {
          // Ignore browser-specific cancel errors on teardown.
        }
      }
      setSpeaking(false);
      lastMouthRef.current = 'rest';
      setMouthShape('rest');
      if (!keepProgress) {
        revealedRef.current = reducedRef.current ? (textRef.current ? textRef.current.length : 0) : 0;
        setRevealedLength(revealedRef.current);
      }
      return cancelledActive;
    },
    [synth, clearLoops],
  );

  // Keep the device voice list fresh (Chrome/Android load voices asynchronously).
  useEffect(() => {
    if (!synth) return undefined;
    const loadVoices = () => {
      try {
        const list = synth.getVoices();
        if (Array.isArray(list) && list.length > 0) voicesRef.current = list;
      } catch {
        // Ignore if browser blocks voice enumeration.
      }
    };
    loadVoices();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
      return () => synth.removeEventListener('voiceschanged', loadVoices);
    }
    synth.onvoiceschanged = loadVoices;
    return () => {
      if (synth.onvoiceschanged === loadVoices) synth.onvoiceschanged = null;
    };
  }, [synth]);

  const startSyncFrameLoop = useCallback((myRun, seg, speechSegment) => {
    if (rafRef.current && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
    }
    const step = () => {
      if (runIdRef.current !== myRun) return;
      const now = Date.now();

      let nextReveal = revealedRef.current;
      if (boundarySeenRef.current) {
        if (boundaryTargetRef.current > nextReveal) {
          const delta = boundaryTargetRef.current - nextReveal;
          nextReveal = delta <= 2 ? boundaryTargetRef.current : nextReveal + Math.ceil(delta * 0.45);
        }
      } else {
        const elapsedSec = Math.max(0, (now - sentenceStartMsRef.current) / 1000);
        const speechPos = Math.min(speechSegment.length, Math.floor(elapsedSec * ESTIMATED_SPEECH_CPS));
        const { word } = findWordAtCharIndex(speechSegment, speechPos);
        if (word) activeWordRef.current = word;
        const mappedEnd = seg.start + mapSpeechOffsetToDisplayEnd(seg.text, speechSegment, speechPos);
        if (mappedEnd > nextReveal) nextReveal = Math.min(seg.end, mappedEnd);
      }

      if (nextReveal !== revealedRef.current) {
        revealedRef.current = nextReveal;
        setRevealedLength(nextReveal);
      }

      if (!reducedRef.current && now - lastVisemeMsRef.current >= VISEME_STEP_MS) {
        lastVisemeMsRef.current = now;
        const word = activeWordRef.current;
        const progress = word ? ((now - wordStartMsRef.current) % 320) / 320 : 0;
        const shape = word ? mouthShapeForWord(word, progress) : 'closed';
        if (shape !== lastMouthRef.current) {
          lastMouthRef.current = shape;
          setMouthShape(shape);
        }
      }

      if (typeof requestAnimationFrame === 'function') {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      rafRef.current = requestAnimationFrame(step);
    }
  }, []);

  const speakSentenceAt = useCallback(
    (index, myRun, { forceLocal = false } = {}) => {
      if (!synth || runIdRef.current !== myRun) return;
      const segments = sentencesRef.current;
      if (index >= segments.length) {
        clearLoops();
        revealedRef.current = textRef.current ? textRef.current.length : 0;
        setRevealedLength(revealedRef.current);
        setSpeaking(false);
        lastMouthRef.current = 'rest';
        setMouthShape('rest');
        return;
      }

      sentenceIdxRef.current = index;
      const seg = segments[index];
      const speechSegment = formatForSpeech(seg.text);
      if (!speechSegment) {
        speakSentenceAt(index + 1, myRun, { forceLocal });
        return;
      }

      try {
        const list = synth.getVoices();
        if (Array.isArray(list) && list.length > 0) voicesRef.current = list;
      } catch {
        // Keep cached voices.
      }

      const selection = pickBestFemaleVoice(voicesRef.current, 'en');
      const chosenVoice = forceLocal && selection.localFallback ? selection.localFallback : selection.voice;

      const utterance = new window.SpeechSynthesisUtterance(speechSegment);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        if (chosenVoice.lang) utterance.lang = chosenVoice.lang;
      } else {
        utterance.lang = 'en-US';
      }
      utterance.pitch = selection.pitch;
      utterance.rate = selection.rate;
      utterance.volume = 1;

      boundarySeenRef.current = false;
      boundaryTargetRef.current = seg.start;
      activeWordRef.current = '';
      let started = false;

      utterance.onstart = () => {
        if (runIdRef.current !== myRun) return;
        started = true;
        if (stallTimerRef.current) {
          clearTimeout(stallTimerRef.current);
          stallTimerRef.current = null;
        }
        setBlocked(false);
        setSpeaking(true);
        sentenceStartMsRef.current = Date.now();
        wordStartMsRef.current = Date.now();
        lastVisemeMsRef.current = 0;
        startSyncFrameLoop(myRun, seg, speechSegment);
      };

      utterance.onboundary = (event) => {
        if (runIdRef.current !== myRun) return;
        if (typeof event.charIndex !== 'number') return;
        boundarySeenRef.current = true;
        const { word, end } = findWordAtCharIndex(speechSegment, event.charIndex);
        activeWordRef.current = word;
        wordStartMsRef.current = Date.now();
        const displayEnd = seg.start + mapSpeechOffsetToDisplayEnd(seg.text, speechSegment, end);
        if (displayEnd > boundaryTargetRef.current) {
          boundaryTargetRef.current = Math.min(seg.end, displayEnd);
        }
        if (boundaryTargetRef.current > revealedRef.current) {
          revealedRef.current = boundaryTargetRef.current;
          setRevealedLength(boundaryTargetRef.current);
        }
        if (!reducedRef.current && word) {
          const shape = mouthShapeForWord(word, 0.25);
          if (shape !== lastMouthRef.current) {
            lastMouthRef.current = shape;
            setMouthShape(shape);
          }
        }
      };

      utterance.onend = () => {
        if (runIdRef.current !== myRun) return;
        clearLoops();
        if (seg.end > revealedRef.current) {
          revealedRef.current = seg.end;
          setRevealedLength(seg.end);
        }
        lastMouthRef.current = 'closed';
        setMouthShape('closed');

        if (index + 1 >= segments.length) {
          revealedRef.current = textRef.current ? textRef.current.length : 0;
          setRevealedLength(revealedRef.current);
          setSpeaking(false);
          lastMouthRef.current = 'rest';
          setMouthShape('rest');
          return;
        }
        pauseTimerRef.current = setTimeout(() => {
          speakSentenceAt(index + 1, myRun, { forceLocal });
        }, SENTENCE_PAUSE_MS);
      };

      utterance.onerror = (event) => {
        if (runIdRef.current !== myRun) return;
        clearLoops();
        const err = event && event.error;
        if (err === 'not-allowed') {
          setSpeaking(false);
          lastMouthRef.current = 'rest';
          setMouthShape('rest');
          setBlocked(true);
        } else if (!started && !forceLocal && selection.localFallback && err !== 'canceled' && err !== 'interrupted') {
          speakSentenceAt(index, myRun, { forceLocal: true });
        } else {
          setSpeaking(false);
          lastMouthRef.current = 'rest';
          setMouthShape('rest');
        }
      };

      if (chosenVoice && chosenVoice.localService === false && selection.localFallback && !forceLocal) {
        stallTimerRef.current = setTimeout(() => {
          if (runIdRef.current === myRun && !started) {
            try {
              synth.cancel();
            } catch {
              // Ignore cancel errors.
            }
            speakDelayTimerRef.current = setTimeout(() => {
              speakSentenceAt(index, myRun, { forceLocal: true });
            }, CANCEL_SETTLE_MS);
          }
        }, ONLINE_START_TIMEOUT_MS);
      }

      synth.speak(utterance);
    },
    [synth, clearLoops, startSyncFrameLoop],
  );

  const startFromSentence = useCallback(
    (startIndex = 0) => {
      if (!synth || paused) return;
      const segments = splitIntoSentences(textRef.current);
      sentencesRef.current = segments;
      if (segments.length === 0) return;

      const didCancel = stopSpeech({ keepProgress: startIndex > 0 });
      const myRun = runIdRef.current;

      try {
        const list = synth.getVoices();
        if (Array.isArray(list) && list.length > 0) voicesRef.current = list;
      } catch {
        // Ignore.
      }

      // If we had to cancel an in-flight utterance, wait briefly so Chromium does
      // not cancel the new utterance too. Also wait briefly if voices haven't
      // loaded yet on cold start.
      const delayMs = didCancel ? CANCEL_SETTLE_MS : voicesRef.current.length === 0 ? VOICES_WAIT_MS : 0;
      if (delayMs > 0) {
        speakDelayTimerRef.current = setTimeout(() => {
          speakSentenceAt(startIndex, myRun);
        }, delayMs);
      } else {
        speakSentenceAt(startIndex, myRun);
      }
    },
    [synth, paused, stopSpeech, speakSentenceAt],
  );

  const wasPausedRef = useRef(paused);
  const lastKeyRef = useRef(null);

  useEffect(() => {
    const nextKey = `${resetKey}::${text}`;
    const keyChanged = lastKeyRef.current !== nextKey;
    lastKeyRef.current = nextKey;

    if (keyChanged) {
      sentenceIdxRef.current = 0;
      revealedRef.current = reducedRef.current ? (text ? text.length : 0) : 0;
      setRevealedLength(revealedRef.current);
      wasPausedRef.current = paused;
      if (!paused) {
        startFromSentence(0);
      } else {
        stopSpeech();
      }
      return;
    }

    if (paused && !wasPausedRef.current) {
      stopSpeech({ keepProgress: true });
    } else if (!paused && wasPausedRef.current) {
      startFromSentence(sentenceIdxRef.current);
    }
    wasPausedRef.current = paused;
  }, [text, resetKey, paused, startFromSentence, stopSpeech]);

  // If a strict mobile browser blocked autoplay on open, unlock on first tap/key anywhere.
  useEffect(() => {
    if (!blocked || typeof document === 'undefined') return undefined;
    const resumeOnGesture = () => {
      setBlocked(false);
      sentenceIdxRef.current = 0;
      revealedRef.current = reducedRef.current ? (textRef.current ? textRef.current.length : 0) : 0;
      setRevealedLength(revealedRef.current);
      startFromSentence(0);
    };
    document.addEventListener('pointerdown', resumeOnGesture, { once: true });
    document.addEventListener('keydown', resumeOnGesture, { once: true });
    return () => {
      document.removeEventListener('pointerdown', resumeOnGesture);
      document.removeEventListener('keydown', resumeOnGesture);
    };
  }, [blocked, startFromSentence]);

  useEffect(() => () => stopSpeech(), [stopSpeech]);

  const speakNow = useCallback(() => {
    setBlocked(false);
    sentenceIdxRef.current = 0;
    revealedRef.current = reducedRef.current ? (textRef.current ? textRef.current.length : 0) : 0;
    setRevealedLength(revealedRef.current);
    startFromSentence(0);
  }, [startFromSentence]);

  return {
    supported,
    speaking,
    mouthShape,
    revealedLength,
    blocked,
    speakNow,
    stop: stopSpeech,
  };
}

export default useSpeech;
