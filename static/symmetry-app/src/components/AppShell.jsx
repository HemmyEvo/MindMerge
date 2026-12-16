import { useEffect } from 'react';
import { view } from '@forge/bridge';

// dialog.css is imported here because no other file loads it yet. Putting it in
// the shell means every screen that opens a ConfirmDialog is styled.
import '../styles/dialog.css';
import '../styles/AppShell.css';
// Named lucide-react imports only, so the bundler keeps just these nine icons.
import {
  ArrowUpRight,
  Bug,
  CircleHelp,
  ClipboardCheck,
  FlaskConical,
  Gavel,
  House,
  ListChecks,
  Settings,
  Sparkles,
} from 'lucide-react';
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
  { id: 'rounds', label: 'Intent Alignments', icon: ListChecks, route: ROUTES.rounds, active: (r) => r.name === ROUTES.rounds },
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
    id: 'judge',
    label: 'MindMerge Challenge',
    icon: Gavel,
    route: ROUTES.judge,
    capability: 'judgeMode',
    active: (r) => r.name === ROUTES.judge,
  },
  {
    id: 'bug',
    label: 'Bug Check',
    icon: Bug,
    route: ROUTES.bugCheck,
    capability: 'bugCheck',
    active: (r) => r.name === ROUTES.bugCheck,
  },
];

// Connections section mirrors the v1 sidebar: Rovo agent and MCP tools deep-link
// into the two sections of ConnectionsView.
const CONNECTION_ITEMS = [
  {
    id: 'rovo',
    label: 'Rovo agent',
    icon: Sparkles,
    route: ROUTES.connections,
    params: { section: 'rovo' },
    active: (r) => r.name === ROUTES.connections && r.params?.section !== 'mcp',
  },
  {
    id: 'mcp',
    label: 'MCP tools',
    icon: ArrowUpRight,
    route: ROUTES.connections,
    params: { section: 'mcp' },
    active: (r) => r.name === ROUTES.connections && r.params?.section === 'mcp',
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

/**
 * Page frame: skip link, Jira sidebar, `<main id="content">`, footer.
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
  useEffect(() => {
    try {
      const pending = view.changeWindowTitle(title);
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (error) {
      // Ignore: the title is cosmetic.
    }
  }, [title]);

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
          <nav className="sy-nav" aria-label="MindMerge">
            <div className="mb-[var(--sy-space-4)] flex items-center gap-[var(--sy-space-3)] border-b border-[var(--sy-sidebar-border)] px-[var(--sy-space-3)] pb-[var(--sy-space-3)] pt-[var(--sy-space-1)] max-[900px]:hidden">
              <Logo size={60} />
              <span className="flex min-w-0 flex-col leading-[1.2]">
                <span className="text-[1.25rem] font-bold tracking-tight text-[color:var(--sy-sidebar-active-fg)]">
                  Mind<span className="text-[var(--sy-merge-word)]">Merge</span>
                </span>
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
        {/* tabIndex -1 lets the skip link move focus here in every browser. */}
        <main id="content" className="sy-content" tabIndex={-1}>
          {roundMode === 'JUDGE' ? (
            <div className="sy-sandbox-strip">
              <span className="sy-sandbox-tag">Sandbox</span>
            </div>
          ) : null}
          <div className="sy-page">{children}</div>
        </main>
        <footer className="sy-footer">
          {APP_VERSION ? `MindMerge for Jira \u00B7 ${APP_VERSION}` : 'MindMerge for Jira'}
        </footer>
      </div>
    </AnnounceProvider>
  );
}
