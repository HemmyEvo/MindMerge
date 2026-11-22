import { useCallback, useEffect, useRef, useState } from 'react';
import Card from '../components/Card.jsx';
import Chip from '../components/Chip.jsx';
import Button from '../components/Button.jsx';
import PageHead from '../components/PageHead.jsx';
import KiroGuide from '../components/KiroGuide.jsx';
import { useAnnounce } from '../hooks/useAnnounce.jsx';
import { useMcpStatus } from '../hooks/useMcpStatus.js';
import { buildMcpUrl, MCP_TOOLS } from '../lib/mcpInfo.js';
import '../styles/ConnectionsView.css';

// Build constants are injected by Vite (`define` in vite.config.mjs). They may
// be missing in a unit test, so the read is guarded.
const APP_ID = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : '';

// Shown when the app ID is missing or malformed.
const MCP_URL_PATTERN = 'https://mcp.atlassian.com/forge/<appId>';

/**
 * Connections page. Read-only apart from one status read (useMcpStatus).
 * Props:
 *  - section: optional 'rovo' | 'mcp' from the route. The matching card is
 *    scrolled into view and its heading receives focus.
 */
export default function ConnectionsView({ section }) {
  const announce = useAnnounce();
  const [copyState, setCopyState] = useState('idle'); // 'idle' | 'copied' | 'failed'
  const urlRef = useRef(null);
  // Whether this account has called the MCP tools yet (R-GP-8.9, 8.10).
  const { state: mcpState, lastCallAt, refresh } = useMcpStatus();
  // One heading ref per section, so focus can move to the requested one.
  const headings = useRef({});

  const mcpUrl = buildMcpUrl(APP_ID);

  // Deep link: bring the requested card into view and move focus to its heading
  // (tabIndex -1 lets a heading take focus without joining the tab order).
  // Re-runs when the route's section changes.
  useEffect(() => {
    if (!section) return;
    const card = document.getElementById(`connections-${section}`);
    const heading = headings.current[section];
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start' });
    if (heading) heading.focus({ preventScroll: true });
  }, [section]);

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

  // Ref callback factory for a section heading.
  const headingRef = (key) => (node) => {
    headings.current[key] = node;
  };

  return (
    <section className="sy-connections">
      <PageHead
        title="Connections"
        subtitle="Connect Rovo Chat and your AI coding agents to Symmetry."
      />

      <Card as="section" id="connections-rovo" aria-labelledby="connections-rovo-title" className="sy-connections__card">
        <h2 id="connections-rovo-title" tabIndex={-1} ref={headingRef('rovo')}>Rovo agent</h2>
        <p>
          In Rovo Chat, the agent <strong>Symmetry</strong> has two actions. <code>start_round</code> starts a round on
          a story. <code>get_round_result</code> shows where a round stands. Approval stays in Symmetry: only the PM
          can approve what is written back to Jira.
        </p>
      </Card>

      <Card as="section" id="connections-mcp" data-tour="connections-mcp" aria-labelledby="connections-mcp-title" className="sy-connections__card">
        <h2 id="connections-mcp-title" tabIndex={-1} ref={headingRef('mcp')}>Connect an AI coding agent (MCP)</h2>
        <p>
          Tools like Kiro and Claude Code can join a round as a player and read the agreed examples before they write
          code. Add this MCP server URL in your agent, then sign in with your Atlassian account.
        </p>

        {/* Status chip: the text carries the meaning, the tone only adds color. */}
        <div className="sy-connections__connection" role="status" aria-live="polite">
          {mcpState === 'connected' ? (
            <Chip tone="success">
              Connected
              {lastCallAt && !Number.isNaN(new Date(lastCallAt).getTime())
                ? `, last call ${new Date(lastCallAt).toLocaleString()}`
                : ''}
            </Chip>
          ) : mcpState === 'loading' ? (
            <Chip tone="neutral">Checking connection</Chip>
          ) : mcpState === 'error' ? (
            <Chip tone="warning">Could not check the connection</Chip>
          ) : (
            <Chip tone="neutral">Not connected yet</Chip>
          )}
          {mcpState === 'connected' ? null : (
            <Button variant="secondary" size="sm" onClick={refresh} disabled={mcpState === 'loading'}>
              Check again
            </Button>
          )}
        </div>

        <div className="sy-connections__url-row">
          <code ref={urlRef} className="sy-connections__url" id="sy-conn-mcp-url">
            {mcpUrl || MCP_URL_PATTERN}
          </code>
          {mcpUrl ? (
            <Button variant="secondary" onClick={copyUrl} aria-describedby="sy-conn-mcp-url">
              Copy URL
            </Button>
          ) : null}
        </div>
        <p className="sy-connections__status" role="status" aria-live="polite">
          {copyState === 'copied' ? 'Copied to the clipboard.' : null}
          {copyState === 'failed' ? 'Copy was blocked. The URL is selected, press Ctrl+C to copy it.' : null}
        </p>
        {!mcpUrl ? (
          <p className="sy-connections__hint">
            This build has no valid app ID. Replace <code>&lt;appId&gt;</code> with the app ID from{' '}
            <code>manifest.yml</code> (the ID at the end of the <code>app.id</code> value).
          </p>
        ) : null}

        <h3>Connect Kiro step by step</h3>
        <KiroGuide />

        <h3>Admin step</h3>
        <p>
          External access is <strong>off by default</strong>. A site or org admin must enable the Symmetry tools in
          Atlassian Administration under Apps, Sites, your site, then Connected apps. Select Symmetry, open its app
          details, and turn on the tools to share with external clients. The setting applies to each installation.
        </p>

        <h3>Tools</h3>
        <ul className="sy-connections__tools">
          {MCP_TOOLS.map((tool) => (
            <li key={tool.name} className="sy-connections__tool">
              <div className="sy-connections__tool-head">
                <code className="sy-connections__tool-name">{tool.name}</code>
                {tool.active ? null : <Chip tone="neutral">Not active yet</Chip>}
              </div>
              <p className="sy-connections__tool-purpose">{tool.purpose}</p>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
