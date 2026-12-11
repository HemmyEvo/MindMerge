import { useCallback, useEffect, useRef, useState } from 'react';
import Card from '../components/Card.jsx';
import Chip from '../components/Chip.jsx';
import Button from '../components/Button.jsx';
import PageHead from '../components/PageHead.jsx';
import KiroGuide from '../components/KiroGuide.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { useAnnounce } from '../hooks/useAnnounce.jsx';
import { useMcpStatus } from '../hooks/useMcpStatus.js';
import { buildMcpUrl, MCP_TOOLS } from '../lib/mcpInfo.js';
import { getAgentInstructions, MCP_AGENTS } from '../lib/mcpAgents.js';
import { copyToClipboard } from '../lib/clipboard.js';
import { Check, Copy } from 'lucide-react';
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
  const [selectedAgent, setSelectedAgent] = useState('kiro');
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [copiedStep, setCopiedStep] = useState('');
  const urlRef = useRef(null);
  // Connection status is detected automatically when an MCP client calls any tool.
  const { state: mcpState, lastCallAt, refresh } = useMcpStatus();
  // One heading ref per section, so focus can move to the requested one.
  const headings = useRef({});

  const mcpUrl = buildMcpUrl(APP_ID);
  const selectedAgentInfo = MCP_AGENTS.find((agent) => agent.id === selectedAgent) || MCP_AGENTS[0];
  const agentInstructions = getAgentInstructions(selectedAgent, mcpUrl);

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
    const copied = await copyToClipboard(mcpUrl);
    if (copied) {
      setCopyState('copied');
      announce('MCP URL copied to the clipboard.');
      return;
    }

    setCopyState('failed');
    announce('Copy was blocked. The URL is selected, press Ctrl+C or Cmd+C to copy it.');
    if (urlRef.current && window.getSelection) {
      const range = document.createRange();
      range.selectNodeContents(urlRef.current);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }, [mcpUrl, announce]);

  const copyStep = useCallback(
    async (text, stepKey) => {
      const copied = await copyToClipboard(text);
      setCopiedStep(copied ? stepKey : '');
      announce(copied ? 'Instructions copied.' : 'Copy was blocked. Select the text and copy it manually.');
    },
    [announce],
  );

  const renderStepCopyButton = (text, stepKey, label) => (
    <Button
      variant="secondary"
      size="sm"
      className="min-w-24 shrink-0 justify-center self-start"
      onClick={() => copyStep(text, stepKey)}
      aria-label={copiedStep === stepKey ? `${label} copied` : `Copy ${label}`}
    >
      <span className="inline-flex items-center gap-2">
        {copiedStep === stepKey ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {copiedStep === stepKey ? 'Copied' : 'Copy'}
      </span>
    </Button>
  );

  // Ref callback factory for a section heading.
  const headingRef = (key) => (node) => {
    headings.current[key] = node;
  };

  const showRovo = !section || section === 'rovo';
  const showMcp = !section || section === 'mcp';

  const pageEyebrow = section ? 'Connections' : undefined;
  const pageTitle = section === 'rovo' ? 'Rovo agent' : section === 'mcp' ? 'MCP tools' : 'Connections';
  const pageSubtitle =
    section === 'rovo'
      ? 'Use the built-in MindMerge agent inside Atlassian Rovo Chat.'
      : section === 'mcp'
        ? 'Connect Kiro, Claude, Codex, VS Code Copilot, or another MCP client to MindMerge.'
        : 'Connect Rovo Chat and your AI coding agents to Mindmerge.';

  return (
    <section className="sy-connections">
      <PageHead eyebrow={pageEyebrow} title={pageTitle} subtitle={pageSubtitle} />

      {showRovo ? (
        <Card as="section" id="connections-rovo" aria-labelledby="connections-rovo-title" className="sy-connections__card">
          <div className="sy-connections__tool-head">
            <h2 id="connections-rovo-title" tabIndex={-1} ref={headingRef('rovo')}>Rovo agent</h2>
            <Chip tone="success" symbol="">Built into Jira</Chip>
          </div>
          <p>
            Unlike external MCP clients, the <strong>Mindmerge</strong> Rovo agent runs natively inside Atlassian Rovo
            Chat as part of this Forge app—it does not use an MCP server URL or local client config to connect or
            disconnect.
          </p>
          <h3>What Rovo can do</h3>
          <ul className="sy-connections__tools">
            <li className="sy-connections__tool">
              <div className="sy-connections__tool-head">
                <code className="sy-connections__tool-name">start_round</code>
                <Chip tone="neutral" symbol="">Action</Chip>
              </div>
              <p className="sy-connections__tool-purpose">
                Starts an alignment round on a Jira story directly from Rovo Chat.
              </p>
            </li>
            <li className="sy-connections__tool">
              <div className="sy-connections__tool-head">
                <code className="sy-connections__tool-name">get_round_result</code>
                <Chip tone="neutral" symbol="">Action</Chip>
              </div>
              <p className="sy-connections__tool-purpose">
                Shows the current status, reveal summary, or agreed intent of a story round.
              </p>
            </li>
          </ul>
          <p className="text-[color:var(--sy-text-subtle)] text-[length:var(--sy-text-sm)]">
            Approval stays in MindMerge: Rovo cannot approve decisions or write changes to Jira stories. Only the PM
            can approve what is written back to Jira.
          </p>
        </Card>
      ) : null}

      {showMcp ? (
        <Card as="section" id="connections-mcp" data-tour="connections-mcp" aria-labelledby="connections-mcp-title" className="sy-connections__card">
        <h2 id="connections-mcp-title" tabIndex={-1} ref={headingRef('mcp')}>Connect an AI coding agent (MCP)</h2>
        <p>
          Connect Kiro, Claude, Codex, VS Code Copilot, or another MCP client to let an AI agent read agreed examples
          and contribute to a round. Choose your client below for setup and removal instructions.
        </p>

        <div className="sy-connections__connection" role="status" aria-live="polite">
          {mcpState === 'connected' ? (
            <Chip tone="success">
              MCP activity detected
              {lastCallAt && !Number.isNaN(new Date(lastCallAt).getTime())
                ? `, last call ${new Date(lastCallAt).toLocaleString()}`
                : ''}
            </Chip>
          ) : mcpState === 'loading' ? (
            <Chip tone="neutral">Checking MCP activity</Chip>
          ) : mcpState === 'error' ? (
            <Chip tone="warning">Could not check MCP activity</Chip>
          ) : (
            <Chip tone="neutral">No MCP activity recorded</Chip>
          )}
          <Button variant="secondary" size="sm" onClick={refresh} disabled={mcpState === 'loading'}>
            Refresh activity
          </Button>
        </div>
        <p className="text-[color:var(--sy-text-subtle)] text-[length:var(--sy-text-sm)]">
          Activity is account-wide history. Mindmerge cannot see which client currently has this server configured or
          remove a client’s local configuration.
        </p>

        <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row">
          <code
            ref={urlRef}
            className="w-full min-w-0 rounded-[var(--sy-radius)] border border-[color:var(--sy-border)] bg-[var(--sy-surface-sunken)] px-4 py-3 wrap-anywhere select-all sm:flex-1"
            id="sy-conn-mcp-url"
          >
            {mcpUrl || MCP_URL_PATTERN}
          </code>
          {mcpUrl ? (
            <Button
              variant="secondary"
              onClick={copyUrl}
              className="min-h-10 w-full shrink-0 justify-center sm:min-w-28 sm:w-auto"
              aria-describedby="sy-conn-mcp-url"
              aria-label={copyState === 'copied' ? 'MCP URL copied' : 'Copy MCP URL'}
            >
              <span className="inline-flex items-center gap-2">
                {copyState === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copyState === 'copied' ? 'Copied' : 'Copy URL'}
              </span>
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

        <div className="sy-connections__agents-box">
          <div className="sy-connections__agents-head">
            <h3>AI coding agents</h3>
            <Chip tone={mcpState === 'connected' ? 'success' : 'neutral'} symbol="">
              {mcpState === 'connected' ? 'MCP connected' : 'Not connected yet'}
            </Chip>
          </div>
          <p className="text-[color:var(--sy-text-subtle)] text-[length:var(--sy-text-sm)]">
            Connection is detected automatically when any AI coding agent calls MindMerge MCP. Click an agent below
            to view its setup steps.
          </p>
          <ul className="sy-connections__agent-list">
            {MCP_AGENTS.map((agent) => {
              const isSelected = selectedAgent === agent.id;
              return (
                <li
                  key={agent.id}
                  className={`sy-connections__agent-item${isSelected ? ' sy-connections__agent-item--selected' : ''}`}
                >
                  <button
                    type="button"
                    className="sy-connections__agent-name"
                    onClick={() => {
                      setSelectedAgent(agent.id);
                      setCopiedStep('');
                    }}
                  >
                    {agent.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="mcp-agent-select" className="font-semibold">
            Setup guide for agent
          </label>
          <select
            id="mcp-agent-select"
            className="min-h-10 w-full max-w-sm rounded-[var(--sy-radius)] border border-[color:var(--sy-border-strong)] bg-[var(--sy-input)] px-3 py-2 text-[color:var(--sy-text)] focus-visible:outline-2 focus-visible:outline-[var(--sy-border-focus)]"
            value={selectedAgent}
            onChange={(event) => {
              setSelectedAgent(event.target.value);
              setCopiedStep('');
            }}
          >
            {MCP_AGENTS.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setDisconnectOpen(true)}>
            Disconnect from {selectedAgentInfo.name}
          </Button>
        </div>

        <h3>Connect {selectedAgentInfo.name} step by step</h3>
        {selectedAgent === 'kiro' ? (
          <KiroGuide appId={APP_ID} />
        ) : agentInstructions ? (
          <ol className="grid list-decimal gap-3 pl-6">
            {agentInstructions.connect.map((step, index) => (
              <li key={`${selectedAgent}-connect-${index}`} className="pl-1">
                {step.code ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded border border-[color:var(--sy-border-soft)] bg-[var(--sy-surface-sunken)] p-3 font-mono text-sm">
                      {step.text}
                    </code>
                    {renderStepCopyButton(step.text, `connect-${index}`, 'setup instructions')}
                  </div>
                ) : (
                  <span>{step.text}</span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p>Enter the app ID and check the connection configuration.</p>
        )}
        <p>
          <a href={selectedAgentInfo.docsUrl} target="_blank" rel="noreferrer">
            Official {selectedAgentInfo.name} MCP documentation
          </a>
        </p>

        <ConfirmDialog
          open={disconnectOpen}
          title={`Disconnect ${selectedAgentInfo.name}`}
          confirmLabel="Close"
          cancelLabel="Back"
          onConfirm={() => setDisconnectOpen(false)}
          onCancel={() => setDisconnectOpen(false)}
        >
          <p>
            This removes Mindmerge from the selected client; the app cannot change that client’s settings remotely.
            Follow these steps in {selectedAgentInfo.name}:
          </p>
          <ol className="grid list-decimal gap-2 pl-6">
            {agentInstructions?.disconnect.map((step, index) => (
              <li key={`${selectedAgent}-disconnect-${index}`} className="pl-1">
                {step.code ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded border border-[color:var(--sy-border-soft)] bg-[var(--sy-surface-sunken)] p-3 font-mono text-sm">
                      {step.text}
                    </code>
                    {renderStepCopyButton(step.text, `disconnect-${index}`, 'disconnect command')}
                  </div>
                ) : (
                  <span>{step.text}</span>
                )}
              </li>
            ))}
          </ol>
          <p>
            Removing the client configuration does not uninstall Mindmerge from Jira or necessarily revoke previously
            granted Atlassian access.
          </p>
        </ConfirmDialog>

        <h3>Admin step</h3>
        <p>
          External access is <strong>off by default</strong>. A site or org admin must enable the Mindmerge tools in
          Atlassian Administration under Apps, Sites, your site, then Connected apps. Select Mindmerge, open its app
          details, and turn on the tools to share with external clients. The setting applies to each installation.
        </p>

        <h3>Tools</h3>
        <ul className="sy-connections__tools">
          {MCP_TOOLS.map((tool) => (
            <li key={tool.name} className="sy-connections__tool">
              <div className="sy-connections__tool-head">
                <code className="sy-connections__tool-name">{tool.name}</code>
                {!tool.active ? (
                  <Chip tone="neutral">Not active yet</Chip>
                ) : mcpState === 'connected' ? (
                  <Chip tone="success" symbol="">Ready</Chip>
                ) : (
                  <Chip tone="neutral" symbol="">Waiting for MCP client</Chip>
                )}
              </div>
              <p className="sy-connections__tool-purpose">{tool.purpose}</p>
            </li>
          ))}
        </ul>
        </Card>
      ) : null}
    </section>
  );
}
