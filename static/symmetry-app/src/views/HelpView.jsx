import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import Card from '../components/Card.jsx';
import Button from '../components/Button.jsx';
import PageHead from '../components/PageHead.jsx';
import WalkthroughHost from '../components/WalkthroughHost.jsx';
import { primeVoices } from '../hooks/useSpeech.js';
import { ROUTES } from '../lib/router.js';
import '../styles/HelpView.css';

// The steps of a round, from the first question to the check of the tests.
const ROUND_STEPS = [
  { title: 'Prepare', text: 'The PM starts an intent alignment on a Jira story and invites the team.' },
  { title: 'Answer', text: 'Each player answers a few short "what happens if..." questions. Nobody sees the others.' },
  { title: 'Reveal', text: 'When everyone is done or time runs out, all answers are shown side by side.' },
  { title: 'Agree', text: 'The team resolves each difference. Humans can override any AI verdict. The PM approves the agreed examples, and only then are they saved to the story.' },
  { title: 'Verify', text: 'Test Check matches reported tests against the agreed examples.' },
];

// Same documentation targets as the Settings page. They open through
// router.open (the Custom UI iframe cannot follow plain cross-origin anchors).
const DOC_LINKS = [
  { label: 'Forge Rovo MCP module reference', url: 'https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/' },
  {
    label: 'Configure tools for an external MCP server',
    url: 'https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/',
  },
];

/** A link-styled button that asks Jira to open an external page. */
function DocLink({ url, children }) {
  const open = useCallback(() => {
    try {
      // A rejected promise must not crash the page.
      Promise.resolve(router.open(url)).catch(() => {});
    } catch (error) {
      // Nothing useful to show; the link text stays on screen.
    }
  }, [url]);
  return (
    <button type="button" className="sy-help__link" onClick={open}>
      {children}
      <span className="sy-sr-only"> (opens in a new tab)</span>
    </button>
  );
}

/**
 * Help page. Static content, no resolver calls.
 * Props:
 *  - navigate: optional (name, params?) => void. When given, the
 *    "Where to find things" card shows buttons for Connections and Settings.
 */
export default function HelpView({ navigate }) {
  // The walkthrough is local state: it opens from the button below and uses
  // only made-up demo screens (R-GP-15.8). Nothing is saved or fetched.
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const startWrapRef = useRef(null);
  const wasOpen = useRef(false);

  // Preload browser speech voices as soon as Help opens so neural female voices
  // are ready immediately when the user launches the walkthrough.
  useEffect(() => {
    primeVoices();
  }, []);

  // After the dialog has closed, hand focus back to the button that opened it
  // (R-GP-15.13). Doing it in an effect means the dialog is already gone.
  useEffect(() => {
    if (wasOpen.current && !walkthroughOpen) {
      const button = startWrapRef.current && startWrapRef.current.querySelector('button');
      if (button) button.focus();
    }
    wasOpen.current = walkthroughOpen;
  }, [walkthroughOpen]);

  const closeWalkthrough = useCallback(() => setWalkthroughOpen(false), []);

  // The final screen can send the user to another page.
  const goTo = useCallback(
    (name) => {
      setWalkthroughOpen(false);
      if (navigate) navigate(name);
    },
    [navigate],
  );

  return (
    <section className="sy-help">
      <PageHead title="Help" subtitle="How an intent alignment works and where to find things." />

      <Card as="section" aria-labelledby="help-tour-title" className="sy-help__card">
        <h2 id="help-tour-title">Guided walkthrough</h2>
        <p>
          A friendly guide explains MindMerge phase by phase, using made-up demo screens. It shows none of your Jira
          data and changes nothing.
        </p>
        <div className="sy-help__actions">
          {/* Button has no ref prop, so this wrapper holds the ref and the
              focus code finds the real <button> inside it. */}
          <span ref={startWrapRef}>
            <Button
              variant="primary"
              onClick={() => setWalkthroughOpen(true)}
              data-tour="help-start"
            >
              Start the guided walkthrough
            </Button>
          </span>
        </div>
      </Card>

      {walkthroughOpen ? (
        <WalkthroughHost
          onClose={closeWalkthrough}
          onGoStart={navigate ? () => goTo(ROUTES.start) : undefined}
          onGoConnect={navigate ? () => goTo(ROUTES.connections) : undefined}
        />
      ) : null}

      <Card as="section" aria-labelledby="help-steps-title" className="sy-help__card" data-tour="round-phases">
        <h2 id="help-steps-title">How an intent alignment works</h2>
        <ol className="sy-help__steps">
          {ROUND_STEPS.map((step) => (
            <li key={step.title} className="sy-help__step">
              <span className="sy-help__step-title">{step.title}</span>
              <span className="sy-help__step-text">{step.text}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Card as="section" aria-labelledby="help-docs-title" className="sy-help__card">
        <h2 id="help-docs-title">Documentation</h2>
        <ul className="sy-help__links">
          {DOC_LINKS.map((link) => (
            <li key={link.url}>
              <DocLink url={link.url}>{link.label}</DocLink>
            </li>
          ))}
        </ul>
      </Card>

      <Card as="section" aria-labelledby="help-where-title" className="sy-help__card">
        <h2 id="help-where-title">Where to find things</h2>
        <p>
          Connect Rovo or an AI coding agent on the Connections page. App version and privacy rules are on the
          Settings page.
        </p>
        {navigate ? (
          <div className="sy-help__actions">
            <Button variant="secondary" onClick={() => navigate(ROUTES.connections)}>
              Go to Connections
            </Button>
            <Button variant="secondary" onClick={() => navigate(ROUTES.settings)}>
              Go to Settings
            </Button>
          </div>
        ) : null}
      </Card>
    </section>
  );
}
