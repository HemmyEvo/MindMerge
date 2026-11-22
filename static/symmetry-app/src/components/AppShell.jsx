import { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import '../styles/components.css';
// dialog.css is imported here because no other file loads it yet. Putting it in
// the shell means every screen that opens a ConfirmDialog is styled.
import '../styles/dialog.css';
import '../styles/AppShell.css';
// Named lucide-react imports only, so the bundler keeps just these nine icons.
import { Bug, CircleHelp, ClipboardCheck, FlaskConical, Gavel, House, ListChecks, Plug, Settings } from 'lucide-react';
import { AnnounceProvider } from '../hooks/useAnnounce';
import { CAPABILITIES } from '../lib/capabilities';
import { ROUTES, titleFor } from '../lib/router';
import Logo from './Logo';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

// Sidebar entries. `route` and `params` go straight to navigate(). `active`
// decides the highlight from the current route. `capability` marks placeholders
// that show a "Soon" tag while their flag in CAPABILITIES is off (R-GP-13.5).
// `icon` is a lucide-react component, rendered decoratively (the label carries the meaning).
const MAIN_ITEMS = [
  { id: 'home', label: 'Home', icon: House, route: ROUTES.home, active: (r) => r.name === ROUTES.home },
  {
    id: 'story',
    label: 'Story Check',
    icon: ClipboardCheck,
    route: ROUTES.start,
    // A round detail page belongs to Story Check, so it keeps this item lit.
    active: (r) => r.name === ROUTES.start || r.name === ROUTES.round,
  },
  {
    id: 'test',
    label: 'Test Check',
    icon: FlaskConical,
    route: ROUTES.testCheck,
    capability: 'testCheck',
    active: (r) => r.name === ROUTES.testCheck,
  },
  {
    id: 'bug',
    label: 'Bug Check',
    icon: Bug,
    route: ROUTES.bugCheck,
    capability: 'bugCheck',
    active: (r) => r.name === ROUTES.bugCheck,
  },
  {
    id: 'judge',
    label: 'Judge Mode',
    icon: Gavel,
    route: ROUTES.judge,
    capability: 'judgeMode',
    active: (r) => r.name === ROUTES.judge,
  },
  { id: 'rounds', label: 'Rounds', icon: ListChecks, route: ROUTES.rounds, active: (r) => r.name === ROUTES.rounds },
];

// One Connections page covers the Rovo agent and MCP tools cards (R-GP-26.7).
const CONNECTION_ITEMS = [
  {
    id: 'connections',
    label: 'Connections',
    icon: Plug,
    route: ROUTES.connections,
    active: (r) => r.name === ROUTES.connections,
  },
];

// Settings and Help are separate routes, so each lights only on its own page.
const BOTTOM_ITEMS = [
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    route: ROUTES.settings,
    active: (r) => r.name === ROUTES.settings,
  },
  {
    id: 'help',
    label: 'Help',
    icon: CircleHelp,
    route: ROUTES.help,
    active: (r) => r.name === ROUTES.help,
  },
];

/** Host name of the Jira site, or '' when it is not available. */
function hostFrom(siteUrl) {
  try {
    return new URL(siteUrl).host;
  } catch (error) {
    return '';
  }
}

/**
 * Page frame: skip link, dark sidebar, top bar, `<main id="content">`, footer.
 *
 * The hidden polite live region comes from AnnounceProvider, so none is added here.
 *
 * Props:
 *  - route: parsed route `{ name, params }`
 *  - navigate: (name, params?) => void
 *  - roundMode: optional. The open round's `mode`. The "Sandbox" tag shows only
 *    when it is 'JUDGE'. App.jsx passes it from the open round, because the
 *    shell makes no resolver call of its own.
 *  - children: the active screen. Each screen renders its own single <h1>.
 */
export default function AppShell({ route, navigate, roundMode, children }) {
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

  // Workspace label for the top bar. `siteUrl` is not confirmed in the Forge
  // context, so a missing value falls back to "Jira" (R-GP-25.7).
  const [workspace, setWorkspace] = useState('Jira');
  useEffect(() => {
    let cancelled = false;
    try {
      Promise.resolve(view.getContext())
        .then((context) => {
          const host = hostFrom(context && context.siteUrl);
          if (!cancelled && host) setWorkspace(host);
        })
        .catch(() => {});
    } catch (error) {
      // Keep the "Jira" fallback.
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // On /round/<KEY> the label also shows the project key (the part before "-").
  const issueKey = route && route.name === ROUTES.round && route.params ? route.params.issueKey : '';
  const projectKey = issueKey ? String(issueKey).split('-')[0] : '';
  const currentRoute = route || { name: ROUTES.unknown, params: {} };

  const renderItem = (item) => {
    const Icon = item.icon;
    const isActive = item.active(currentRoute);
    const isSoon = item.capability && CAPABILITIES[item.capability] !== true;
    const soonId = `sy-soon-${item.id}`;
    return (
      <li key={item.id}>
        {/* aria-label equals the visible label. The "Soon" tag is linked with
            aria-describedby so screen readers still hear it. */}
        <button
          type="button"
          className="sy-nav-link"
          aria-label={item.label}
          title={item.label}
          aria-current={isActive ? 'page' : undefined}
          aria-describedby={isSoon ? soonId : undefined}
          onClick={() => navigate(item.route, item.params)}
        >
          <span className="sy-nav-icon" aria-hidden="true">
            <Icon size={18} aria-hidden="true" focusable="false" />
          </span>
          <span className="sy-nav-label">{item.label}</span>
          {isSoon ? (
            <span className="sy-nav-soon" id={soonId}>
              Soon
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  return (
    <AnnounceProvider>
      <a className="sy-skip-link" href="#content">
        Skip to main content
      </a>
      <div className="sy-app">
        {/* data-tour lets the Help tour find the sidebar (R-GP-11.3) */}
        <aside className="sy-sidebar" data-tour="sidebar">
          <nav className="sy-nav" aria-label="Symmetry">
            <div className="sy-brand">
              <Logo size={30} />
              <span className="sy-brand__text">
                <span className="sy-brand__name">Symmetry</span>
                <span className="sy-brand__sub">for Jira</span>
              </span>
            </div>
            <ul className="sy-nav-list">{MAIN_ITEMS.map(renderItem)}</ul>
            <div className="sy-nav-group-label" id="sy-connections-label">
              CONNECTIONS
            </div>
            <ul className="sy-nav-list" aria-labelledby="sy-connections-label">
              {CONNECTION_ITEMS.map(renderItem)}
            </ul>
            <ul className="sy-nav-list sy-nav-list--bottom">{BOTTOM_ITEMS.map(renderItem)}</ul>
          </nav>
        </aside>
        <header className="sy-topbar">
          <div className="sy-topbar__left">
            <span className="sy-topbar__mark" aria-hidden="true">
              {'\u25C8'}
            </span>
            <span className="sy-topbar__workspace">
              {projectKey ? `${workspace} / ${projectKey}` : workspace}
            </span>
          </div>
          <div className="sy-topbar__right">
            {roundMode === 'JUDGE' ? <span className="sy-sandbox-tag">Sandbox</span> : null}
          </div>
        </header>
        {/* tabIndex -1 lets the skip link move focus here in every browser. */}
        <main id="content" className="sy-content" tabIndex={-1}>
          <div className="sy-page">{children}</div>
        </main>
        <footer className="sy-footer">
          {APP_VERSION ? `Symmetry for Jira \u00B7 ${APP_VERSION}` : 'Symmetry for Jira'}
        </footer>
      </div>
    </AnnounceProvider>
  );
}
