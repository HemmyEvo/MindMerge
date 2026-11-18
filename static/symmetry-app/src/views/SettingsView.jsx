import { useCallback, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import Card from '../components/Card.jsx';
import Chip from '../components/Chip.jsx';
import Button from '../components/Button.jsx';
import { useAnnounce } from '../hooks/useAnnounce.jsx';
import { buildMcpUrl, MCP_TOOLS } from '../lib/mcpInfo.js';
import '../styles/SettingsView.css';

// Build constants are injected by Vite (`define` in vite.config.mjs). In a unit
// test or an unusual build they may not exist, so every read is guarded
// (R-GP-17.3, R-GP-17.9).
const APP_ID = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : '';
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

// Shown when the app ID is missing or malformed.
const MCP_URL_PATTERN = 'https://mcp.atlassian.com/forge/<appId>';

// The five steps of a round (R-GP-17.1).
const ROUND_STEPS = [
  { title: 'Start', text: 'The PM starts a round on a Jira story and invites the team.' },
  { title: 'Answer privately', text: 'Each player answers a few short "what happens if..." questions. Nobody sees the others.' },
  { title: 'Reveal', text: 'When everyone is done or time runs out, all answers are shown side by side.' },
  { title: 'Resolve', text: 'The team looks at each difference and decides what is right. Humans can override any AI verdict.' },
  { title: 'Approve', text: 'The PM approves the agreed examples. Only then are they saved to the story.' },
];

// Documentation links. Only hosts on the compliance allow-list are used, and
// they open through router.open (R-GP-17.8).
const DOC_LINKS = [
  { label: 'Forge Rovo MCP module reference', url: 'https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/' },
  {
    label: 'Configure tools for an external MCP server',
    url: 'https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/',
  },
];

/**
 * A link that opens an external page with router.open.
 * The Custom UI runs in a sandboxed iframe, so a plain anchor to another
 * origin would not behave; router.open asks Jira to open it instead.
 */
function DocLink({ url, children }) {
  const open = useCallback(() => {
    try {
      // router.open returns a promise; a rejection must not crash the page.
      Promise.resolve(router.open(url)).catch(() => {});
    } catch (error) {
      // Nothing useful to show; the link text stays on screen.
    }
  }, [url]);
  return (
    <button type="button" className="sy-settings__link" onClick={open}>
      {children}
      <span className="sy-sr-only"> (opens in a new tab)</span>
    </button>
  );
}

/** Settings and About screen. Takes no props. Read-only: no resolver calls. */
export default function SettingsView() {
  const announce = useAnnounce();
  const [copyState, setCopyState] = useState('idle'); // 'idle' | 'copied' | 'failed'
  const urlRef = useRef(null);

  const mcpUrl = buildMcpUrl(APP_ID);

  const copyUrl = useCallback(async () => {
    if (!mcpUrl) return;
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopyState('copied');
      announce('MCP URL copied to the clipboard.');
    } catch (error) {
      // The clipboard can be blocked inside an iframe. Select the text so the
      // user can press Ctrl+C or Cmd+C themselves.
      setCopyState('failed');
      announce('Copy was blocked. The URL is selected, press Ctrl+C to copy it.');
      if (urlRef.current && window.getSelection) {
        const range = document.createRange();
        range.selectNodeContents(urlRef.current);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  }, [mcpUrl, announce]);

  return (
    <section className="sy-settings">
      <header className="sy-page-header">
        <h1>Settings</h1>
        <p className="sy-settings__lead">About Symmetry for Jira and how to connect your AI coding agent.</p>
      </header>

      <Card as="section" aria-labelledby="sy-set-about" className="sy-settings__card sy-settings__card--hero">
        <h2 id="sy-set-about">Symmetry for Jira</h2>
        <p className="sy-settings__tagline">Build the right thing, the right way.</p>
        <p>
          Teams often think they agree on a story when each person has filled the gaps with a quiet assumption.
          Symmetry checks the people and AI agents themselves, and holds tests and bug reports to what the team agreed.
        </p>
        <h3>How a round works</h3>
        <ol className="sy-settings__steps">
          {ROUND_STEPS.map((step) => (
            <li key={step.title} className="sy-settings__step">
              <span className="sy-settings__step-title">{step.title}</span>
              <span className="sy-settings__step-text">{step.text}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Card as="section" aria-labelledby="sy-set-mcp" className="sy-settings__card">
        <h2 id="sy-set-mcp">Connect an AI coding agent (MCP)</h2>
        <p>
          Tools like Kiro and Claude Code can join a round as a player and read the agreed examples before they write
          code. Add this MCP server URL in your agent, then sign in with your Atlassian account.
        </p>

        <div className="sy-settings__url-row">
          <code ref={urlRef} className="sy-settings__url" id="sy-set-mcp-url">
            {mcpUrl || MCP_URL_PATTERN}
          </code>
          {mcpUrl ? (
            <Button variant="secondary" onClick={copyUrl} aria-describedby="sy-set-mcp-url">
              Copy URL
            </Button>
          ) : null}
        </div>
        <p className="sy-settings__status" role="status" aria-live="polite">
          {copyState === 'copied' ? 'Copied to the clipboard.' : null}
          {copyState === 'failed' ? 'Copy was blocked. The URL is selected, press Ctrl+C to copy it.' : null}
        </p>
        {!mcpUrl ? (
          <p className="sy-settings__hint">
            This build has no valid app ID. Replace <code>&lt;appId&gt;</code> with the app ID from{' '}
            <code>manifest.yml</code> (the ID at the end of the <code>app.id</code> value).
          </p>
        ) : null}

        <h3>Admin step</h3>
        <p>
          External access is <strong>off by default</strong>. A site or org admin must enable the Symmetry tools in
          Atlassian Administration under Apps, Sites, your site, then Connected apps. Select Symmetry, open its app
          details, and turn on the tools to share with external clients. The setting applies to each installation.
        </p>

        <h3>Tools</h3>
        <ul className="sy-settings__tools">
          {MCP_TOOLS.map((tool) => (
            <li key={tool.name} className="sy-settings__tool">
              <div className="sy-settings__tool-head">
                <code className="sy-settings__tool-name">{tool.name}</code>
                {tool.active ? null : <Chip tone="neutral">Not active yet</Chip>}
              </div>
              <p className="sy-settings__tool-purpose">{tool.purpose}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card as="section" aria-labelledby="sy-set-rovo" className="sy-settings__card">
        <h2 id="sy-set-rovo">Rovo agent</h2>
        <p>
          In Rovo Chat, the agent <strong>Symmetry</strong> has two actions. <code>start_round</code> starts a round on
          a story. <code>get_round_result</code> shows where a round stands. Approval stays in Symmetry: only the PM
          can approve what is written back to Jira.
        </p>
      </Card>

      <Card as="section" aria-labelledby="sy-set-privacy" className="sy-settings__card">
        <h2 id="sy-set-privacy">Privacy and control</h2>
        <ul className="sy-settings__rules">
          <li>Answers stay hidden from everyone else until the reveal.</li>
          <li>Only the PM can approve a write to a Jira story.</li>
          <li>Every AI verdict shows its evidence and can be overridden by a person.</li>
        </ul>
      </Card>

      <Card as="section" aria-labelledby="sy-set-docs" className="sy-settings__card">
        <h2 id="sy-set-docs">Documentation</h2>
        <ul className="sy-settings__links">
          {DOC_LINKS.map((link) => (
            <li key={link.url}>
              <DocLink url={link.url}>{link.label}</DocLink>
            </li>
          ))}
        </ul>
        <p className="sy-settings__version">Version {APP_VERSION || 'unknown'}</p>
      </Card>
    </section>
  );
}
