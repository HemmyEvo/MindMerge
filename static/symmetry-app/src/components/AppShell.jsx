import { useEffect, useRef, useState } from 'react';
import { view } from '@forge/bridge';
import '../styles/components.css';
// dialog.css is imported here because no other file loads it yet. Putting it in
// the shell means every screen that opens a ConfirmDialog is styled.
import '../styles/dialog.css';
import { AnnounceProvider } from '../hooks/useAnnounce';
import { CAPABILITIES } from '../lib/capabilities';
import { MENU_EVENTS, nextMenuState } from '../lib/menuState';
import { ROUTES, titleFor } from '../lib/router';
import Chip from './Chip';

// Nav entries. `capability` marks the placeholders that show a "Soon" chip while
// their flag in CAPABILITIES is off (R-GP-13.5). The chip disappears by itself
// when the flag is switched on.
const NAV_ITEMS = [
  { route: ROUTES.home, label: 'Home' },
  { route: ROUTES.start, label: 'Start a round' },
  { route: ROUTES.testCheck, label: 'Test Check', capability: 'testCheck' },
  { route: ROUTES.bugCheck, label: 'Bug Check', capability: 'bugCheck' },
  { route: ROUTES.judge, label: 'Judge Mode', capability: 'judgeMode' },
  { route: ROUTES.settings, label: 'Settings' },
];

/**
 * Page frame: skip link, navigation, and the <main id="content"> area.
 *
 * Layout note: when the manifest layout is "native", the Jira host page already
 * shows its own "Symmetry" title above this iframe, so the brand header below
 * can look duplicated. If that looks odd, switch the module's `layout` to
 * "blank" in manifest.yml (a manual change, not made here).
 *
 * The hidden live region comes from AnnounceProvider, so none is added here.
 *
 * Props:
 *  - route: parsed route `{ name, params }`
 *  - navigate: (name, params?) => void
 *  - children: the active screen. Each screen renders its own single <h1>.
 */
export default function AppShell({ route, navigate, children }) {
  const title = titleFor(route);

  // Keep the browser tab / Jira page title in step with the screen.
  // The call can fail outside Jira (for example in a plain browser), and a
  // title is not worth breaking the page for, so errors are ignored.
  useEffect(() => {
    try {
      const pending = view.changeWindowTitle(title);
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (error) {
      // Ignore: the title is cosmetic.
    }
  }, [title]);

  // Compact-width menu state (R-GP-24.3 to 24.5). Only changed through nextMenuState.
  const [menuOpen, setMenuOpen] = useState(false);
  // Kept so Escape can hand focus back to the Menu button.
  const buttonRef = useRef(null);

  // Close the menu whenever the route changes.
  const routeKey = route ? `${route.name}:${JSON.stringify(route.params || {})}` : '';
  useEffect(() => {
    setMenuOpen((open) => nextMenuState(open, MENU_EVENTS.routeChange));
  }, [routeKey]);

  // Escape closes an open menu and returns focus to the Menu button.
  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenuOpen((open) => nextMenuState(open, MENU_EVENTS.escape));
      if (buttonRef.current) buttonRef.current.focus();
    }
  };

  // Go to the screen, then close the menu.
  const handleSelect = (name) => {
    navigate(name);
    setMenuOpen((open) => nextMenuState(open, MENU_EVENTS.select));
  };

  // A round detail page is not in the nav, so nothing is highlighted there.
  const activeName = route && route.name;

  return (
    <AnnounceProvider>
      <a className="sy-skip-link" href="#content">
        Skip to main content
      </a>
      <div className="sy-app">
        <div className="sy-shell-nav" onKeyDown={handleKeyDown}>
        {/* Compact top bar: CSS shows it below 900 px only. */}
        <div className="sy-topbar">
          <span className="sy-topbar__brand">Symmetry</span>
          <button
            type="button"
            ref={buttonRef}
            className="sy-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="symmetry-nav"
            onClick={() => setMenuOpen((open) => nextMenuState(open, MENU_EVENTS.toggle))}
          >
            Menu
          </button>
        </div>
        <nav className="sy-nav" aria-label="Symmetry" data-open={menuOpen ? 'true' : 'false'}>
          <div className="sy-nav-brand">
            <span className="sy-nav-brand__name">Symmetry</span>
            <span className="sy-nav-brand__tagline">Build the right thing, the right way.</span>
          </div>
          <ul className="sy-nav-list" id="symmetry-nav">
            {NAV_ITEMS.map((item) => {
              const isActive = activeName === item.route;
              const isSoon = item.capability && CAPABILITIES[item.capability] !== true;
              return (
                <li key={item.route}>
                  <button
                    type="button"
                    className="sy-nav-link"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(item.route)}
                  >
                    <span>{item.label}</span>
                    {isSoon ? <Chip symbol="">Soon</Chip> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        </div>
        {/* tabIndex -1 lets the skip link move focus here in every browser. */}
        <main id="content" className="sy-main" tabIndex={-1}>
          <div className="sy-page">{children}</div>
        </main>
      </div>
    </AnnounceProvider>
  );
}
