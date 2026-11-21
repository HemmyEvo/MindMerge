import { useCallback } from 'react';
import { router } from '@forge/bridge';
import Card from '../components/Card.jsx';
import Button from '../components/Button.jsx';
import PageHead from '../components/PageHead.jsx';
import { ROUTES } from '../lib/router.js';
import '../styles/HelpView.css';

// The steps of a round, from the first question to the check of the tests.
const ROUND_STEPS = [
  { title: 'Prepare', text: 'The PM starts a round on a Jira story and invites the team.' },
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
  return (
    <section className="sy-help">
      <PageHead title="Help" subtitle="How a round works and where to find things." />

      <Card as="section" aria-labelledby="help-steps-title" className="sy-help__card">
        <h2 id="help-steps-title">How a round works</h2>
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
