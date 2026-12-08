import Card from '../components/Card.jsx';
import PageHead from '../components/PageHead.jsx';
import '../styles/SettingsView.css';

// The build version is injected by Vite (`define` in vite.config.mjs). In a unit
// test or an unusual build it may not exist, so the read is guarded.
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

/**
 * Settings screen. Read-only: tagline, privacy rules and version.
 * Connection steps live in ConnectionsView and the round guide in HelpView.
 * No resolver calls, no toggles.
 */
export default function SettingsView() {
  return (
    <section className="sy-settings">
      <PageHead eyebrow="Settings" title="Settings" subtitle="About Mindmerge for Jira and how it protects your answers." />

      <Card
        as="section"
        id="settings-about"
        aria-labelledby="settings-about-title"
        className="sy-settings__card sy-settings__card--hero"
      >
        <h2 id="settings-about-title">About and privacy</h2>
        <p className="sy-settings__tagline">Build the right thing, the right way.</p>
        <ul className="sy-settings__rules">
          <li>Answers stay hidden from everyone else until the reveal.</li>
          <li>Only the PM can approve a write to a Jira story.</li>
          <li>Every AI verdict shows its evidence and can be overridden by a person.</li>
        </ul>
        <p className="sy-settings__version">Version {APP_VERSION || 'unknown'}</p>
      </Card>
    </section>
  );
}
