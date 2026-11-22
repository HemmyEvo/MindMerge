import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTourEngine } from '../hooks/useTourEngine';
import { nextFocusIndex, pickDock } from '../lib/tourEngine';
import Button from './Button';
import TourCard from './TourCard';
import '../styles/TourEngine.css';

// How long the overlay waits for a target to appear after a route change.
const TARGET_WAIT_MS = 1500;
// How often it looks again while waiting.
const POLL_MS = 50;
// After navigating, give the new screen a moment to replace the old one, so a
// target name that exists on both screens (such as "page-head") is not matched
// on the screen we are leaving.
const AFTER_NAVIGATE_MS = 150;
// Controls the focus trap may land on inside the card.
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** True when the user asked the system for less motion (R-GP-11.12). */
function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {
    return false;
  }
}

/** First visible element whose data-tour value matches, or null. */
function findTarget(name) {
  const all = document.querySelectorAll('[data-tour]');
  for (const el of all) {
    if (el.getAttribute('data-tour') === name && el.getClientRects().length > 0) {
      return el;
    }
  }
  return null;
}

/** Remove every attribute the overlay set, so no page element stays marked. */
function clearTourMarks() {
  document
    .querySelectorAll('[data-tour-active], [data-tour-lift]')
    .forEach((el) => {
      el.removeAttribute('data-tour-active');
      el.removeAttribute('data-tour-lift');
    });
}

/**
 * Tour_Engine component (R-GP-10, 11; design D9).
 *
 * One engine, two looks:
 *  - mode="inline":  a card inside the page (the MCP walkthrough).
 *  - mode="overlay": a dimmed page, a highlighted target and a docked card
 *    (the Help tour).
 *
 * The engine knows nothing about Kiro or the app screens. The caller supplies
 * the steps and `renderBody(step)`.
 *
 * Props:
 *  - steps: array of steps (see lib/tourEngine validateSteps)
 *  - renderBody(step): node shown under the title; defaults to `step.text`
 *  - mode: 'inline' (default) | 'overlay'
 *  - progressKey: optional; saves and restores the step in the browser
 *  - navigate(path): overlay only; called with `step.route` when a step
 *    belongs to another screen
 *  - currentRoute: optional path the page is on now; avoids a needless navigate
 *  - onFinish(): the last step was finished
 *  - onClose(): the tour was skipped (Skip button or Escape)
 *  - dialogOpen: true while a child dialog owns the Escape key (inline mode)
 *  - finishedText, closedText: messages for the closed inline panel
 */
export default function TourEngine({
  steps,
  renderBody,
  mode = 'inline',
  progressKey,
  navigate,
  currentRoute,
  onFinish,
  onClose,
  dialogOpen = false,
  finishedText = 'You have finished this walkthrough.',
  closedText = 'This walkthrough is closed.',
}) {
  const isOverlay = mode === 'overlay';
  const headingId = useId();
  const cardRef = useRef(null);

  const { state, step, label, controls, dispatch, restart, onKeyDown } = useTourEngine({
    steps,
    mode,
    progressKey,
    onFinish,
    onClose,
    dialogOpen,
  });

  // Overlay only. null means "no target: show the card centered".
  const [dock, setDock] = useState(null);

  // The path the tour last asked the page to show. Starts as the page's path.
  const lastRoute = useRef(currentRoute);
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  // Move the card to the half of the screen that does not hold the target.
  const updateDock = useCallback((target) => {
    const rect = target.getBoundingClientRect();
    const picked = pickDock(rect, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const next = `${picked.vertical}-${picked.horizontal}`;
    setDock((prev) => (prev === next ? prev : next));
  }, []);

  // ---- Overlay: go to the screen, find the target, highlight it ----
  useEffect(() => {
    if (!isOverlay || !state.open || !step) return undefined;

    let cancelled = false;
    let timer = null;
    let watchdog = null;
    let detach = null;

    // Always start clean and centered; the target is added below.
    clearTourMarks();
    setDock(null);

    let delay = 0;
    if (step.route && step.route !== lastRoute.current) {
      lastRoute.current = step.route;
      if (typeof navigateRef.current === 'function') {
        navigateRef.current(step.route);
        delay = AFTER_NAVIGATE_MS;
      }
    }

    // Look for the target until it shows up or the wait is over.
    function seek(waitedMs) {
      if (cancelled) return;
      const target = findTarget(step.target);
      if (target) {
        reveal(target);
        return;
      }
      if (waitedMs >= TARGET_WAIT_MS) return; // stay centered, no highlight (R-GP-11.13)
      timer = setTimeout(() => seek(waitedMs + POLL_MS), POLL_MS);
    }

    function reveal(target) {
      // Scroll first, then highlight (R-GP-11.16). No smooth scroll when the
      // user asked for reduced motion.
      target.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });

      // A static element ignores z-index, so ask CSS to make it positioned.
      const isStatic = window.getComputedStyle(target).position === 'static';
      target.setAttribute('data-tour-active', isStatic ? 'static' : 'true');

      // The sidebar and top bar have their own stacking order, so lift the
      // whole bar above the dimming layer instead of only the target.
      const bar = target.closest('.sy-sidebar, .sy-topbar');
      if (bar) bar.setAttribute('data-tour-lift', 'true');

      updateDock(target);
      const onMove = () => updateDock(target);
      window.addEventListener('resize', onMove);
      window.addEventListener('scroll', onMove, true);
      detach = () => {
        window.removeEventListener('resize', onMove);
        window.removeEventListener('scroll', onMove, true);
      };

      // If the screen swaps the target out (a slow route change), look again.
      watchdog = setInterval(() => {
        if (!target.isConnected) {
          clearInterval(watchdog);
          watchdog = null;
          if (detach) detach();
          detach = null;
          clearTourMarks();
          setDock(null);
          seek(0);
        }
      }, 200);
    }

    timer = setTimeout(() => seek(0), delay);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (watchdog) clearInterval(watchdog);
      if (detach) detach();
      clearTourMarks(); // every step change and on close (R-GP-11.x, design D9)
    };
  }, [isOverlay, state.open, state.index, step, updateDock]);

  // ---- Overlay: focus handling (R-GP-11.10) ----
  // Focus the card when the tour opens and give focus back when it closes.
  useEffect(() => {
    if (!isOverlay || !state.open) return undefined;
    const opener = document.activeElement;
    if (cardRef.current) cardRef.current.focus();
    return () => {
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        opener.focus();
      }
    };
  }, [isOverlay, state.open]);

  // If the focused button disappears or becomes disabled (for example Back on
  // step 1), focus would fall to the page. Pull it back onto the card.
  useEffect(() => {
    if (!isOverlay || !state.open) return;
    const card = cardRef.current;
    if (card && !card.contains(document.activeElement)) card.focus();
  }, [isOverlay, state.open, state.index]);

  // Keep Tab and Shift+Tab inside the card while the overlay is open.
  useEffect(() => {
    if (!isOverlay || !state.open) return undefined;
    function trap(event) {
      if (event.key !== 'Tab') return;
      const card = cardRef.current;
      if (!card) return;
      const items = Array.from(card.querySelectorAll(FOCUSABLE));
      if (items.length === 0) {
        event.preventDefault();
        card.focus();
        return;
      }
      const backward = event.shiftKey;
      const at = items.indexOf(document.activeElement);
      if (at === -1) {
        // Focus escaped (or sits on the card itself): bring it back in.
        event.preventDefault();
        items[backward ? items.length - 1 : 0].focus();
        return;
      }
      const atEdge = backward ? at === 0 : at === items.length - 1;
      if (atEdge) {
        event.preventDefault();
        items[nextFocusIndex(items.length, at, backward ? 'backward' : 'forward')].focus();
      }
    }
    document.addEventListener('keydown', trap);
    return () => document.removeEventListener('keydown', trap);
  }, [isOverlay, state.open]);

  // Nothing to show for an empty step list.
  if (!Array.isArray(steps) || steps.length === 0) return null;

  // ---- Closed ----
  if (!state.open) {
    // The overlay simply disappears; the caller shows its own message.
    if (isOverlay) return null;
    return (
      <div className="sy-tour sy-tour--inline sy-tour--closed">
        <p className="sy-tour__closed-text">{state.finished ? finishedText : closedText}</p>
        <Button size="sm" variant="secondary" onClick={restart}>
          Restart
        </Button>
      </div>
    );
  }

  if (!step) return null;

  const body = typeof renderBody === 'function' ? renderBody(step) : step.text;
  const cardProps = {
    title: step.title,
    label,
    headingId,
    controls,
    onBack: () => dispatch('BACK'),
    onNext: () => dispatch('NEXT'),
    onSkip: () => dispatch('SKIP'),
    cardRef,
    children: body,
  };

  if (!isOverlay) {
    // Inline: arrow keys work only while focus is inside the card.
    return (
      <div className="sy-tour sy-tour--inline">
        <TourCard {...cardProps} onKeyDown={onKeyDown} onRestart={state.index > 0 ? restart : undefined} />
      </div>
    );
  }

  // Overlay: the dim layer blocks clicks on the page; the card is docked.
  const dockClass = dock ? `sy-tour-card--dock-${dock}` : 'sy-tour-card--center';
  return (
    <div className="sy-tour sy-tour--overlay" data-tour-mode="overlay">
      <div className="sy-tour__dim" aria-hidden="true" />
      <TourCard {...cardProps} role="dialog" className={`sy-tour-card--overlay ${dockClass}`} />
    </div>
  );
}
