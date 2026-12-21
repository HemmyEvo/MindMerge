import { useEffect, useState } from 'react';
import { Check, Moon, Sun, Trash2 } from 'lucide-react';
import Banner from '../components/Banner.jsx';
import Button from '../components/Button.jsx';
import Card from '../components/Card.jsx';
import Chip from '../components/Chip.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorPanel from '../components/ErrorPanel.jsx';
import PageHead from '../components/PageHead.jsx';
import Spinner from '../components/Spinner.jsx';
import UserSearch from '../components/UserSearch.jsx';
import { getSettings, resetAllLiveRounds, updateSettings } from '../api/resolvers';
import { useResolverCall } from '../hooks/useResolverCall';
import '../styles/SettingsView.css';

// The build version is injected by Vite (`define` in vite.config.mjs). In a unit
// test or an unusual build it may not exist, so the read is guarded.
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

/** Highest possible risk score: the 9 rules add up to 20 (riskService.MAX_RISK_SCORE). */
const MAX_SCORE = 20;

function SettingToggle({ checked, disabled = false, label, onChange }) {
  async function handleThemeSelect(nextTheme) {
    if (nextTheme === theme) return;
    if (typeof onThemeChange === 'function') {
      onThemeChange(nextTheme);
    } else {
      document.documentElement.setAttribute('data-color-mode', nextTheme);
    }
    if (draft) {
      setDraft({ ...draft, theme: nextTheme });
    }
    if (canEdit && !busy) {
      await saver.run({ theme: nextTheme });
    }
  }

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
export default function SettingsView({ theme = 'light', onThemeChange }) {
  const loader = useResolverCall(getSettings);
  const saver = useResolverCall(updateSettings);

  const [draft, setDraft] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [newCustomRole, setNewCustomRole] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState(null);
  const [resetDeleted, setResetDeleted] = useState(null);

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

  const isDirty = Boolean(
    data &&
      draft &&
      (draft.roundCloses !== data.settings.roundCloses ||
        draft.questionsPerRound !== data.settings.questionsPerRound ||
        draft.suggestOnRiskyStories !== data.settings.suggestOnRiskyStories ||
        draft.riskThreshold !== data.settings.riskThreshold ||
        JSON.stringify(draft.customRoles || []) !== JSON.stringify(data.settings.customRoles || []) ||
        JSON.stringify(draft.enabledSignals) !== JSON.stringify(data.settings.enabledSignals)),
  );

  async function handleSave() {
    if (!draft || !canEdit || busy) return;
    setSavedNotice(false);
    const res = await saver.run({
      roundCloses: draft.roundCloses,
      questionsPerRound: draft.questionsPerRound,
      suggestOnRiskyStories: draft.suggestOnRiskyStories,
      riskThreshold: draft.riskThreshold,
      // teamRoles and invitePresets are left out on purpose: the server keeps
      // the stored values for any field missing from the patch.
      customRoles: draft.customRoles || [],
      enabledSignals: draft.enabledSignals,
    });
    if (res.ok && res.result) {
      // Sync local draft & loader view with persisted server response.
      setDraft(res.result.settings);
      setSavedNotice(true);
    }
  }

  async function handleAddCustomRole() {
    if (!draft || !canEdit || busy) return;
    const trimmed = newCustomRole.trim();
    if (!trimmed || trimmed.length > 40) return;
    const lower = trimmed.toLowerCase();
    if (lower === 'ai' || lower === 'ai agent' || lower === 'pm' || lower === 'dev' || lower === 'qa') return;
    const existing = Array.isArray(draft.customRoles) ? draft.customRoles : [];
    if (existing.some((r) => r.toLowerCase() === lower)) {
      setNewCustomRole('');
      return;
    }
    const nextCustomRoles = [...existing, trimmed];
    const nextDraft = {
      ...draft,
      customRoles: nextCustomRoles,
    };
    setSavedNotice(false);
    setDraft(nextDraft);
    setNewCustomRole('');
    const res = await saver.run({
      roundCloses: nextDraft.roundCloses,
      questionsPerRound: nextDraft.questionsPerRound,
      suggestOnRiskyStories: nextDraft.suggestOnRiskyStories,
      riskThreshold: nextDraft.riskThreshold,
      customRoles: nextCustomRoles,
      enabledSignals: nextDraft.enabledSignals,
    });
    if (res.ok && res.result) {
      setDraft(res.result.settings);
      setSavedNotice(true);
    }
  }

  async function handleResetAlignments() {
    if (!canEdit || resetBusy) return;
    setResetBusy(true);
    setResetError(null);
    const res = await resetAllLiveRounds(resetConfirmText.trim());
    setResetBusy(false);
    if (!res.ok) {
      setResetError(res.error || { code: 'INTERNAL_ERROR', message: 'Could not reset alignments.' });
      return;
    }
    setResetOpen(false);
    setResetConfirmText('');
    setResetDeleted(res.result && typeof res.result.deleted === 'number' ? res.result.deleted : 0);
  }

  async function handleRemoveCustomRole(roleName) {
    if (!draft || !canEdit || busy) return;
    const nextCustomRoles = (draft.customRoles || []).filter((r) => r !== roleName);
    const nextDraft = {
      ...draft,
      customRoles: nextCustomRoles,
    };
    setSavedNotice(false);
    setDraft(nextDraft);
    const res = await saver.run({
      roundCloses: nextDraft.roundCloses,
      questionsPerRound: nextDraft.questionsPerRound,
      suggestOnRiskyStories: nextDraft.suggestOnRiskyStories,
      riskThreshold: nextDraft.riskThreshold,
      customRoles: nextCustomRoles,
      enabledSignals: nextDraft.enabledSignals,
    });
    if (res.ok && res.result) {
      setDraft(res.result.settings);
      setSavedNotice(true);
    }
  }

  async function handleResetAlignments() {
    if (!canEdit || resetBusy) return;
    setResetBusy(true);
    setResetError(null);
    const res = await resetAllLiveRounds(resetConfirmText.trim());
    setResetBusy(false);
    if (!res.ok) {
      setResetError(res.error || { code: 'INTERNAL_ERROR', message: 'Could not reset alignments.' });
      return;
    }
    setResetOpen(false);
    setResetConfirmText('');
    setResetDeleted(res.result && typeof res.result.deleted === 'number' ? res.result.deleted : 0);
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

  async function handleThemeSelect(nextTheme) {
    if (nextTheme === theme) return;
    if (typeof onThemeChange === 'function') {
      onThemeChange(nextTheme);
    } else {
      document.documentElement.setAttribute('data-color-mode', nextTheme);
    }
    if (draft) {
      setDraft({ ...draft, theme: nextTheme });
    }
    if (canEdit && !busy) {
      await saver.run({ theme: nextTheme });
    }
  }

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

              <label className="sy-setting-row">
                <span>Story risk score threshold</span>
                <select
                  aria-label="Story risk score threshold"
                  className="sy-setting-select"
                  value={draft.riskThreshold}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    setSavedNotice(false);
                    setDraft({ ...draft, riskThreshold: Number(e.target.value) });
                  }}
                >
                  {/* 1 to the maximum score: the 9 rules add up to 20 points. */}
                  {Array.from({ length: MAX_SCORE }, (_, i) => i + 1).map((score) => (
                    <option key={score} value={score}>
                      {score === 6 ? '6 (default)' : String(score)}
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

              <div className="sy-setting-row">
                <span>AI suggestions</span>
                <span className="sy-setting-note">Advice only · max 2 · score unchanged</span>
              </div>

              <div className="sy-setting-row">
                <span>Appearance</span>
                <div className="sy-theme-toggle" role="group" aria-label="Theme mode">
                  <button
                    type="button"
                    aria-pressed={theme !== 'dark'}
                    className={
                      theme !== 'dark' ? 'sy-theme-toggle__btn sy-theme-toggle__btn--active' : 'sy-theme-toggle__btn'
                    }
                    onClick={() => handleThemeSelect('light')}
                  >
                    <Sun size={14} aria-hidden="true" />
                    Light
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === 'dark'}
                    className={
                      theme === 'dark' ? 'sy-theme-toggle__btn sy-theme-toggle__btn--active' : 'sy-theme-toggle__btn'
                    }
                    onClick={() => handleThemeSelect('dark')}
                  >
                    <Moon size={14} aria-hidden="true" />
                    Dark
                  </button>
                </div>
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
              <div className="sy-setting-row">
                <strong>Risk signal</strong>
                <strong>Points</strong>
              </div>
              {ruleCatalog.map((rule, index) => (
                <div key={rule.code} className="sy-setting-row">
                  <span>{`${index + 1}. ${rule.label}`}</span>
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
            <div className="sy-settings__note">{`Maximum score: ${MAX_SCORE}`}</div>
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
              <div className="sy-settings__note">
                Round invitations and openings notify participants via Jira email so all data stays within Atlassian.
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

          <Card
            as="section"
            id="settings-roles"
            aria-labelledby="settings-roles-title"
            className="sy-settings__card sy-settings__card--full"
          >
            <h2 id="settings-roles-title">Company roles</h2>
            <p className="sy-settings__lead">
              Add your company&apos;s roles once. They are saved in this Jira site&apos;s MindMerge storage and appear in
              the role dropdown every time a PM invites players. To reuse the same people, save them as a team preset
              from the invite form.
            </p>
            <div className="sy-setting-webhook mb-4">
              <label htmlFor="sy-custom-role-input" className="sy-setting-webhook__label">
                Company roles (in addition to Product manager, Developer, QA engineer)
              </label>
              <div className="sy-setting-webhook__controls">
                <input
                  id="sy-custom-role-input"
                  type="text"
                  maxLength={40}
                  className="sy-setting-input"
                  placeholder="e.g. Designer, Tech Lead, DevOps"
                  value={newCustomRole}
                  disabled={!canEdit || busy}
                  onChange={(e) => setNewCustomRole(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomRole();
                    }
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!canEdit || busy || !newCustomRole.trim()}
                  onClick={handleAddCustomRole}
                >
                  Add role
                </Button>
              </div>
              {(draft.customRoles || []).length > 0 ? (
                <ul className="sy-role-list mt-2">
                  {draft.customRoles.map((roleName) => (
                    <li key={roleName} className="sy-setting-row">
                      <span>{roleName}</span>
                      <Button
                        variant="subtle"
                        size="sm"
                        disabled={!canEdit || busy}
                        aria-label={`Remove custom role ${roleName}`}
                        onClick={() => handleRemoveCustomRole(roleName)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {(draft.customRoles || []).length === 0 ? (
              <p className="sy-settings__lead">No company roles yet. Product manager, Developer and QA engineer are always available.</p>
            ) : null}
          </Card>

          <Card as="section" id="settings-hosts" aria-labelledby="settings-hosts-title" className="sy-settings__card">
            <h2 id="settings-hosts-title" className="sy-settings__card-title">
              Allowed round hosts
            </h2>
            <p className="sy-settings__lead">
              Jira site administrators (organization owners) can always start and host rounds. Add any additional team
              members below who should also be allowed to start and host rounds.
            </p>
            <UserSearch
              label="Add round host"
              disabled={!canEdit || busy}
              onPick={(user) => {
                if (!user || !user.accountId) return;
                const current = Array.isArray(draft.allowedHosts) ? draft.allowedHosts : [];
                if (current.some((h) => h.accountId === user.accountId)) return;
                const next = [...current, { accountId: user.accountId, displayName: user.displayName || user.accountId }];
                setDraft({ ...draft, allowedHosts: next });
                savePatch({ allowedHosts: next });
              }}
            />
            {(draft.allowedHosts || []).length > 0 ? (
              <ul className="sy-role-list mt-2">
                {draft.allowedHosts.map((host) => (
                  <li key={host.accountId} className="sy-setting-row">
                    <span>{host.displayName || host.accountId}</span>
                    <Button
                      variant="subtle"
                      size="sm"
                      disabled={!canEdit || busy}
                      aria-label={`Remove host ${host.displayName || host.accountId}`}
                      onClick={() => {
                        const next = (draft.allowedHosts || []).filter((h) => h.accountId !== host.accountId);
                        setDraft({ ...draft, allowedHosts: next });
                        savePatch({ allowedHosts: next });
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sy-settings__lead">Only Jira site administrators (organization owners) can host rounds right now.</p>
            )}
          </Card>

          <Card
            as="section"
            id="settings-reset"
            aria-labelledby="settings-reset-title"
            className="sy-settings__card sy-settings__card--full"
          >
            <h2 id="settings-reset-title">Reset alignments</h2>
            <p className="sy-settings__lead">
              Delete all live intent alignments stored in MindMerge for this Jira site. Jira issues and MindMerge
              Challenge sandbox data are not affected.
            </p>
            {resetDeleted !== null ? (
              <Banner tone="success" title="Alignments reset" className="mb-3">
                {`Deleted ${resetDeleted} live intent ${resetDeleted === 1 ? 'alignment' : 'alignments'}.`}
              </Banner>
            ) : null}
            <div>
              <Button
                variant="danger"
                size="sm"
                disabled={!canEdit || resetBusy}
                onClick={() => {
                  setResetConfirmText('');
                  setResetError(null);
                  setResetOpen(true);
                }}
              >
                Reset alignments
              </Button>
            </div>
          </Card>

          <ConfirmDialog
            open={resetOpen}
            title="Reset all live alignments?"
            confirmLabel="Reset alignments"
            tone="danger"
            busy={resetBusy}
            confirmDisabled={resetConfirmText.trim() !== 'RESET PRODUCTION ROUNDS'}
            onConfirm={handleResetAlignments}
            onCancel={() => {
              if (!resetBusy) setResetOpen(false);
            }}
          >
            <p>
              This permanently deletes every live intent alignment, player answer, and comparison in MindMerge storage.
              Type <strong>RESET PRODUCTION ROUNDS</strong> below to confirm.
            </p>
            <input
              type="text"
              className="sy-setting-input mt-2"
              placeholder="RESET PRODUCTION ROUNDS"
              value={resetConfirmText}
              disabled={resetBusy}
              onChange={(e) => setResetConfirmText(e.target.value)}
            />
            {resetError ? <ErrorPanel error={resetError} /> : null}
          </ConfirmDialog>
        </div>
      ) : null}
    </section>
  );
}
