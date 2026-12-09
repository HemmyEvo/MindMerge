import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import Banner from '../components/Banner.jsx';
import Button from '../components/Button.jsx';
import Card from '../components/Card.jsx';
import Chip from '../components/Chip.jsx';
import ErrorPanel from '../components/ErrorPanel.jsx';
import PageHead from '../components/PageHead.jsx';
import Spinner from '../components/Spinner.jsx';
import { getSettings, testNotificationWebhook, updateSettings } from '../api/resolvers';
import { useResolverCall } from '../hooks/useResolverCall';
import '../styles/SettingsView.css';

// The build version is injected by Vite (`define` in vite.config.mjs). In a unit
// test or an unusual build it may not exist, so the read is guarded.
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

function SettingToggle({ checked, disabled = false, label, onChange }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'sy-setting-check',
        checked ? 'sy-setting-check--on' : 'sy-setting-check--off',
        disabled ? 'sy-setting-check--locked' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {checked ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
    </button>
  );
}

/**
 * Settings screen connected to KVS-backed settingsService resolvers
 * (`getSettings` / `updateSettings`), live MCP connection state, and
 * Jira permission checks.
 */
export default function SettingsView() {
  const loader = useResolverCall(getSettings);
  const saver = useResolverCall(updateSettings);
  const tester = useResolverCall(testNotificationWebhook);

  const [draft, setDraft] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testNotice, setTestNotice] = useState(false);

  useEffect(() => {
    loader.run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (loader.data && loader.data.settings) {
      setDraft(loader.data.settings);
    }
  }, [loader.data]);

  const data = loader.data;
  const canEdit = Boolean(data && data.permissions && data.permissions.canEdit);
  const busy = saver.status === 'loading';
  const testing = tester.status === 'loading';

  const isDirty = Boolean(
    data &&
      draft &&
      (draft.roundCloses !== data.settings.roundCloses ||
        draft.questionsPerRound !== data.settings.questionsPerRound ||
        draft.suggestOnRiskyStories !== data.settings.suggestOnRiskyStories ||
        draft.riskThreshold !== data.settings.riskThreshold ||
        (draft.notificationWebhookUrl || '') !== (data.settings.notificationWebhookUrl || '') ||
        JSON.stringify(draft.enabledSignals) !== JSON.stringify(data.settings.enabledSignals)),
  );

  async function handleSave() {
    if (!draft || !canEdit || busy) return;
    setSavedNotice(false);
    setTestNotice(false);
    const res = await saver.run({
      roundCloses: draft.roundCloses,
      questionsPerRound: draft.questionsPerRound,
      suggestOnRiskyStories: draft.suggestOnRiskyStories,
      riskThreshold: draft.riskThreshold,
      notificationWebhookUrl: draft.notificationWebhookUrl || '',
      enabledSignals: draft.enabledSignals,
    });
    if (res.ok && res.result) {
      // Sync local draft & loader view with persisted server response.
      setDraft(res.result.settings);
      setSavedNotice(true);
    }
  }

  async function handleTestWebhook() {
    if (!draft || !canEdit || testing) return;
    setTestNotice(false);
    const res = await tester.run(draft.notificationWebhookUrl || '');
    if (res.ok) {
      setTestNotice(true);
    }
  }

  function toggleSignal(code, nextVal) {
    if (!draft) return;
    setSavedNotice(false);
    setDraft({
      ...draft,
      enabledSignals: {
        ...draft.enabledSignals,
        [code]: nextVal,
      },
    });
  }

  const ruleCatalog = (data && data.ruleCatalog) || [];
  const closeOptions = (data && data.options && data.options.roundCloseOptions) || [];
  const countOptions = (data && data.options && data.options.questionCountOptions) || [];
  const connections = (data && data.connections) || {};
  const mcpConn = connections.mcp || { status: 'READY', connected: false };
  const rovoConn = connections.rovoAgent || { status: 'AVAILABLE' };
  const graphConn = connections.teamworkGraph || { status: 'OPTIONAL' };

  return (
    <section className="sy-settings">
      <PageHead
        eyebrow="Project settings"
        title="MindMerge settings"
        subtitle="Configure round defaults, risk signals, and review live backend connection status."
      >
        <Button
          variant="primary"
          loading={busy}
          disabled={!canEdit || !isDirty || busy}
          onClick={handleSave}
        >
          Save
        </Button>
      </PageHead>

      {savedNotice ? (
        <Banner tone="success">Settings saved and applied to story risk scoring.</Banner>
      ) : null}

      {saver.error ? <ErrorPanel error={saver.error} title="Could not save settings" /> : null}

      {loader.status === 'loading' && !data ? <Spinner label="Loading MindMerge settings" /> : null}

      {loader.error && !data ? (
        <ErrorPanel error={loader.error} title="Could not load MindMerge settings" onRetry={loader.retry} />
      ) : null}

      {data && draft ? (
        <div className="sy-settings__grid">
          <Card
            as="section"
            id="settings-rounds"
            aria-labelledby="settings-rounds-title"
            className="sy-settings__card"
          >
            <h2 id="settings-rounds-title">Rounds</h2>
            <div className="sy-settings__rows">
              <label className="sy-setting-row">
                <span>Round closes</span>
                <select
                  className="sy-setting-select"
                  value={draft.roundCloses}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    setSavedNotice(false);
                    setDraft({ ...draft, roundCloses: e.target.value });
                  }}
                >
                  {closeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sy-setting-row">
                <span>Questions per round</span>
                <select
                  className="sy-setting-select"
                  value={draft.questionsPerRound}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    setSavedNotice(false);
                    setDraft({ ...draft, questionsPerRound: Number(e.target.value) });
                  }}
                >
                  {countOptions.map((n) => (
                    <option key={n} value={n}>
                      {n === 3 ? '3 (default)' : String(n)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="sy-setting-row">
                <span>Suggest rounds on risky stories (score {draft.riskThreshold}+)</span>
                <SettingToggle
                  label="Suggest rounds on risky stories"
                  checked={draft.suggestOnRiskyStories}
                  disabled={!canEdit || busy}
                  onChange={(val) => {
                    setSavedNotice(false);
                    setDraft({ ...draft, suggestOnRiskyStories: val });
                  }}
                />
              </div>

              <div className="sy-setting-row">
                <span>PM approves every change to a story</span>
                <SettingToggle
                  label="PM approves every change to a story (enforced)"
                  checked={true}
                  disabled={true}
                  onChange={() => {}}
                />
              </div>
            </div>
          </Card>

          <Card
            as="section"
            id="settings-risk"
            aria-labelledby="settings-risk-title"
            className="sy-settings__card"
          >
            <h2 id="settings-risk-title">Risk signals</h2>
            <div className="sy-settings__rows">
              {ruleCatalog.map((rule) => (
                <div key={rule.code} className="sy-setting-row">
                  <span>{rule.label}</span>
                  <span className="sy-setting-row__right">
                    <strong className="sy-setting-points">+{rule.points}</strong>
                    <SettingToggle
                      label={`Enable ${rule.label}`}
                      checked={draft.enabledSignals[rule.code] !== false}
                      disabled={!canEdit || busy}
                      onChange={(val) => toggleSignal(rule.code, val)}
                    />
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card
            as="section"
            id="settings-connections"
            aria-labelledby="settings-connections-title"
            className="sy-settings__card"
          >
            <h2 id="settings-connections-title">Connections</h2>
            <div className="sy-settings__rows">
              <div className="sy-setting-row">
                <span>MCP tools for AI agents</span>
                <Chip tone={mcpConn.connected ? 'success' : 'neutral'} symbol="">
                  {mcpConn.status}
                </Chip>
              </div>
              <div className="sy-setting-row">
                <span>Rovo agent</span>
                <Chip tone="neutral" symbol="">
                  {rovoConn.status}
                </Chip>
              </div>
              <div className="sy-setting-row">
                <span>Teamwork Graph context</span>
                <Chip tone="neutral" symbol="">
                  {graphConn.status}
                </Chip>
              </div>
              <div className="sy-setting-webhook">
                <label htmlFor="sy-webhook-url" className="sy-setting-webhook__label">
                  Notification webhook URL (Slack, Teams, or Discord)
                </label>
                <div className="sy-setting-webhook__controls">
                  <input
                    id="sy-webhook-url"
                    type="url"
                    className="sy-setting-input"
                    placeholder="https://<your-webhook-host>/..."
                    value={draft.notificationWebhookUrl || ''}
                    disabled={!canEdit || busy}
                    onChange={(e) => {
                      setSavedNotice(false);
                      setTestNotice(false);
                      setDraft({ ...draft, notificationWebhookUrl: e.target.value });
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={testing}
                    disabled={!canEdit || testing || !(draft.notificationWebhookUrl || '').trim()}
                    onClick={handleTestWebhook}
                  >
                    Test webhook
                  </Button>
                </div>
                {testNotice ? (
                  <p className="sy-setting-webhook__ok">Test notification sent to webhook.</p>
                ) : null}
                {tester.error ? <ErrorPanel error={tester.error} title="Webhook test failed" /> : null}
              </div>
            </div>
          </Card>

          <Card
            as="section"
            id="settings-privacy"
            aria-labelledby="settings-privacy-title"
            className="sy-settings__card"
          >
            <h2 id="settings-privacy-title">Safety and privacy</h2>
            <p className="sy-settings__lead">
              Answers stay private on the server, the PM approves every write to Jira, AI output is checked against a
              schema, and story text is treated as untrusted input.
            </p>
            <div className="sy-settings__note">
              {canEdit
                ? 'Changes are saved to Forge storage and applied to story readiness scoring.'
                : 'Read-only: you need Jira project edit or admin permissions to update settings.'}
              {APP_VERSION ? ` Version ${APP_VERSION}.` : ''}
            </div>
          </Card>
        </div>
      ) : null}
    </section>
  );
}
