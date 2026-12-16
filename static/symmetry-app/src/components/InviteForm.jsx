import { useEffect, useId, useRef, useState } from 'react';
import { view } from '@forge/bridge';
import '../styles/InviteForm.css';
import { getAgentConnections, getSettings, invitePlayers, sendTestEmail, updateSettings } from '../api/resolvers';
import { useMcpStatus } from '../hooks/useMcpStatus';
import { mcpGate } from '../lib/mcpGate';
import { useAnnounce } from '../hooks/useAnnounce';
import { INVITE_ROLE_OPTIONS, MAX_PLAYERS, inviteRule, roleLabel, summarizePlayers } from '../shared/helpers';
import Banner from './Banner';
import Button from './Button';
import Chip from './Chip';
import ErrorPanel from './ErrorPanel';
import Field from './Field';
import UserSearch from './UserSearch';

/** How each selected person takes part in the round. */
const PARTICIPATION = Object.freeze({
  PERSON: 'PERSON', // the person answers with their human role
  AGENT: 'AGENT', // only their AI agent answers (role AI)
  BOTH: 'BOTH', // the person AND their AI agent answer, as two separate players
});

/** Shows whether a person has connected an AI agent (undefined = still checking). */
function AgentStatusChip({ connected }) {
  if (connected === true) {
    return <Chip tone="success">AI agent connected</Chip>;
  }
  if (connected === false) {
    return <Chip tone="danger">No AI agent connected</Chip>;
  }
  return (
    <Chip tone="neutral" symbol="">
      Checking AI agent…
    </Chip>
  );
}

const PARTICIPATION_OPTIONS = [
  { value: PARTICIPATION.PERSON, label: 'Person only' },
  { value: PARTICIPATION.AGENT, label: 'Their AI agent only' },
  { value: PARTICIPATION.BOTH, label: 'Person and their AI agent' },
];

/** Deduplicates invited entries by (accountId, role), keeping the latest status. */
function mergeInvited(existing, additions) {
  const byKey = new Map();
  for (const item of existing) {
    byKey.set(`${item.accountId}:${item.role}`, item);
  }
  for (const item of additions) {
    byKey.set(`${item.accountId}:${item.role}`, item);
  }
  return [...byKey.values()];
}

/**
 * Player invitations for the PM's review screen (R-GP-6.8, R-GP-6.9).
 *
 * Props:
 *  - state: the getRoundState result. `state.players` only carries role and
 *    flags (the server never sends other people's account IDs), so names can
 *    only be shown for people invited from this form.
 *  - reload: () => Promise|void, refreshes the round state after an invite.
 *  - navigate: (name, params?) => void, used by the "Go to Connections" button.
 *
 * Only the round ID, the invitee's account ID and the role are sent. The
 * caller's identity is read on the server, which also re-checks that the
 * caller is the PM. `inviteRule` here is just quick feedback.
 */
export default function InviteForm({ state, reload, navigate }) {
  const announce = useAnnounce();
  // The AI role needs a confirmed MCP connection (R-GP-8.4 to 8.6).
  // PM, DEV and QA are never gated.
  const mcp = useMcpStatus();
  const gate = mcpGate(mcp.state);

  const [selectedPeople, setSelectedPeople] = useState([]); // Array<{ accountId, displayName }>
  const [role, setRole] = useState('');
  // Who takes part for each selected person: the person, their AI agent, or both.
  // An agent is the person's own MCP client (Kiro, Claude Code...) signed in as
  // that person, so it joins as a second player row with the role AI.
  const [participation, setParticipation] = useState(PARTICIPATION.PERSON);
  // People whose AI agent could not be invited (no MCP activity yet).
  const [agentFailures, setAgentFailures] = useState([]);
  // Cache of "has this person connected an AI agent?": { [accountId]: true | false }.
  // Missing key = not checked yet. Filled by the effect further down.
  const [agentConnections, setAgentConnections] = useState({});
  const [agentCheckFailed, setAgentCheckFailed] = useState(false);
  const [customRoles, setCustomRoles] = useState([]);
  // Team presets: saved lists of people (with role and participation) the PM
  // invites often. Stored in the app's settings record in Forge storage.
  const [presets, setPresets] = useState([]);
  const [presetId, setPresetId] = useState('');
  const [presetName, setPresetName] = useState('');
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetError, setPresetError] = useState(null);
  // People invited from this form, kept so we can show names and catch duplicates.
  const [invitedHere, setInvitedHere] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [testEmailBusy, setTestEmailBusy] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState(null);
  // Changing this key remounts the person search, which clears it after adding a person.
  const [formKey, setFormKey] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState('people');
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const dialogTitleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
      dialog.focus();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    }
  }, [modalOpen]);

  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
    },
    [],
  );

  useEffect(() => {
    let active = true;
    getSettings().then((res) => {
      if (active && res && res.ok && res.result && res.result.settings) {
        if (Array.isArray(res.result.settings.customRoles)) {
          setCustomRoles(res.result.settings.customRoles);
        }
        if (Array.isArray(res.result.settings.invitePresets)) {
          setPresets(res.result.settings.invitePresets);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Real humans can be assigned PM, DEV, QA, or any company role from
  // Settings (never the AI agent role; agents use the "Who takes part" choice).
  const customRoleNames = [...new Set(customRoles)];
  const humanRoleOptions = [
    { label: roleLabel('PM'), value: 'PM' },
    ...INVITE_ROLE_OPTIONS.filter((option) => option.value !== 'AI'),
    ...customRoleNames.map((name) => ({ label: name, value: name })),
  ];

  const handlePersonPicked = (nextPerson) => {
    if (!nextPerson || !nextPerson.accountId) return;
    setSelectedPeople((prev) => {
      if (prev.some((p) => p.accountId === nextPerson.accountId)) return prev;
      return [...prev, nextPerson];
    });
    setFormKey((k) => k + 1);
  };

  const removeSelectedPerson = (accountId) => {
    setSelectedPeople((prev) => prev.filter((p) => p.accountId !== accountId));
  };

  const roundId = state && state.round ? state.round.id : undefined;

  // Check agent connections for everyone on screen (picked people + the
  // chosen preset) as soon as they appear, so the PM sees the problem BEFORE
  // pressing Invite. Only unknown ids are sent; answers are cached.
  const presetForCheck = presets.find((p) => p.id === presetId) || null;
  const idsToCheck = [
    ...selectedPeople.map((p) => p.accountId),
    ...(presetForCheck ? presetForCheck.members.map((m) => m.accountId) : []),
  ].filter((id, i, all) => id && all.indexOf(id) === i && agentConnections[id] === undefined);
  const idsKey = idsToCheck.join(',');
  useEffect(() => {
    if (!roundId || !idsKey) return undefined;
    let active = true;
    getAgentConnections(roundId, idsKey.split(',')).then((res) => {
      if (!active) return;
      if (res && res.ok && res.result && res.result.connections) {
        setAgentCheckFailed(false);
        setAgentConnections((prev) => ({ ...prev, ...res.result.connections }));
      } else {
        // The server still enforces the rule at invite time; we only lose the early warning.
        setAgentCheckFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [roundId, idsKey]);

  /**
   * Forget the "not connected" answers so they are checked again. Used after a
   * teammate says they finished MCP setup; connected answers stay cached.
   */
  const recheckAgents = () => {
    setAgentConnections((prev) => {
      const next = {};
      for (const [id, connected] of Object.entries(prev)) if (connected) next[id] = true;
      return next;
    });
  };

  /** Name list for messages: "Charvi, Ada". */
  const namesOf = (people) => people.map((p) => p.displayName || p.accountId).join(', ');

  const players = summarizePlayers(state);
  const remainingSlots = Math.max(0, MAX_PLAYERS - players.length);
  const includesPerson = participation !== PARTICIPATION.AGENT;
  const includesAgent = participation !== PARTICIPATION.PERSON;
  // "Both" uses two player slots per person: one human row and one AI row.
  const slotsNeeded = selectedPeople.length * (participation === PARTICIPATION.BOTH ? 2 : 1);
  const batchRule = (() => {
    if (players.length >= MAX_PLAYERS) {
      return { allowed: false, reason: `A round can have at most ${MAX_PLAYERS} players.` };
    }
    if (selectedPeople.length === 0) {
      return { allowed: false, reason: 'Add one or more people to invite.' };
    }
    if (slotsNeeded > remainingSlots) {
      return {
        allowed: false,
        reason: `This needs ${slotsNeeded} player slots, but only ${remainingSlots} ${remainingSlots === 1 ? 'is' : 'are'} left in this round (max ${MAX_PLAYERS}).`,
      };
    }
    // A human role is only needed when the person takes part themselves.
    if (includesPerson && !role) {
      return { allowed: false, reason: 'Pick a role for the selected people.' };
    }
    // Block BEFORE sending when someone's agent is requested but they have not
    // connected one. (The server enforces the same rule; this is the early flag.)
    if (includesAgent) {
      const missing = selectedPeople.filter((p) => agentConnections[p.accountId] === false);
      if (missing.length > 0) {
        return {
          allowed: false,
          agentMissing: true,
          reason: `${namesOf(missing)} ${missing.length === 1 ? 'has' : 'have'} not connected an AI agent to MindMerge MCP. Ask them to set it up on the Connections page, or choose "Person only".`,
        };
      }
    }
    const wantedRoles = [...(includesPerson ? [role] : []), ...(includesAgent ? ['AI'] : [])];
    const alreadyInvited = selectedPeople.find((p) =>
      wantedRoles.every((r) => invitedHere.some((inv) => inv.accountId === p.accountId && inv.role === r)),
    );
    if (alreadyInvited) {
      return {
        allowed: false,
        reason: `${alreadyInvited.displayName || alreadyInvited.accountId} is already invited that way.`,
      };
    }
    return { allowed: true, reason: null };
  })();

  // The server decides whether each invitee's AI agent may join: it checks
  // THAT person's MCP activity, not the PM's. So the PM's own MCP status does
  // not block inviting someone else's agent here.
  const canSubmit = batchRule.allowed;
  // The "round is full" case matters straight away; other reasons are shown
  // only once the PM has started filling in the form.
  const isFull = batchRule.reason !== null && batchRule.reason.startsWith('A round');

  // Send one or more invitations. Used by the form and by the "invite me" shortcut.
  const sendInviteBatch = async (invitees, inviteRole) => {
    setSending(true);
    setError(null);
    const response = await invitePlayers(
      roundId,
      invitees.map((inv) => ({ accountId: inv.accountId, role: inviteRole })),
    );
    setSending(false);
    if (!response || !response.ok) {
      // Keep the selection so the PM can fix it and try again.
      setError(response || { ok: false });
      return false;
    }
    const notif = response.result && response.result.notification;
    const emailSent = notif ? Boolean(notif.sent) : null;
    const emailDetail = notif && !notif.sent ? notif.email || notif : null;
    setInvitedHere((list) =>
      mergeInvited(
        list,
        invitees.map((inv) => ({
          accountId: inv.accountId,
          role: inviteRole,
          displayName: inv.displayName || '',
          isMe: Boolean(inv.isMe),
          emailSent,
          emailReason: emailDetail ? emailDetail.reason || (emailDetail.status ? `HTTP ${emailDetail.status}` : '') : '',
        })),
      ),
    );
    announce(
      invitees.length > 1
        ? `${invitees.length} players invited as ${roleLabel(inviteRole)}`
        : `${roleLabel(inviteRole)} invited`,
    );
    if (typeof reload === 'function') await reload();
    return true;
  };

  /**
   * Invites a list of entries: { person: { accountId, displayName }, role, participation }.
   * Shared by the normal form (everyone gets the same role) and team presets
   * (each person keeps their own role).
   *
   *  1. People who take part themselves are sent in one batch per human role.
   *  2. AI agents are sent one call per person. The server rejects the whole
   *     batch if ANY AI invitee has no MCP activity, so one call each means a
   *     person without an agent never blocks everyone else, and we can say
   *     exactly whose agent is missing.
   *
   * @returns {Promise<{ ok: boolean, agentFailures: object[] }>} ok is false
   *   when a human batch failed (the error is shown and nothing after it runs).
   */
  const invitePeople = async (entries) => {
    setAgentFailures([]);

    const byRole = new Map();
    for (const entry of entries) {
      if (entry.participation === PARTICIPATION.AGENT) continue;
      if (!byRole.has(entry.role)) byRole.set(entry.role, []);
      byRole.get(entry.role).push(entry.person);
    }
    for (const [humanRole, people] of byRole) {
      const ok = await sendInviteBatch(people, humanRole);
      if (!ok) return { ok: false, agentFailures: [] };
    }

    const agentEntries = entries.filter((e) => e.participation !== PARTICIPATION.PERSON);
    const failed = [];
    if (agentEntries.length > 0) {
      setSending(true);
      setError(null);
      const added = [];
      for (const { person } of agentEntries) {
        const response = await invitePlayers(roundId, [{ accountId: person.accountId, role: 'AI' }]);
        if (response && response.ok) {
          added.push(person);
        } else {
          failed.push({ person, error: response || { ok: false } });
        }
      }
      setSending(false);
      if (added.length > 0) {
        setInvitedHere((list) =>
          mergeInvited(
            list,
            added.map((p) => ({
              accountId: p.accountId,
              role: 'AI',
              displayName: p.displayName ? `${p.displayName} (AI agent)` : '',
              isMe: false,
              emailSent: null,
              emailReason: '',
            })),
          ),
        );
        announce(added.length > 1 ? `${added.length} AI agents invited` : 'AI agent invited');
        if (typeof reload === 'function') await reload();
      }
      setAgentFailures(failed);
    }
    return { ok: true, agentFailures: failed };
  };

  const onInvite = async (event) => {
    event.preventDefault();
    if (!canSubmit || sending) return;
    const result = await invitePeople(
      selectedPeople.map((person) => ({ person, role: includesPerson ? role : '', participation })),
    );
    // Keep the selection after a failed batch so the PM can fix it and retry.
    if (!result.ok) return;
    // Keep only the people whose agent could not be invited, to retry later.
    setSelectedPeople(result.agentFailures.map((f) => f.person));
    if (result.agentFailures.length === 0) {
      setRole('');
      setParticipation(PARTICIPATION.PERSON);
      setModalOpen(false);
    }
    setFormKey((k) => k + 1);
  };

  // --- Team presets -------------------------------------------------------

  const selectedPreset = presets.find((p) => p.id === presetId) || null;
  const presetSlots = selectedPreset
    ? selectedPreset.members.reduce((n, m) => n + (m.participation === PARTICIPATION.BOTH ? 2 : 1), 0)
    : 0;
  const presetFits = presetSlots <= remainingSlots;
  // Preset members whose agent should join but who have no connected agent.
  const presetAgentMissing = selectedPreset
    ? selectedPreset.members.filter(
      (m) => m.participation !== PARTICIPATION.PERSON && agentConnections[m.accountId] === false,
    )
    : [];

  /** Saves the full preset list through the permission-checked settings resolver. */
  const savePresets = async (nextPresets) => {
    setPresetBusy(true);
    setPresetError(null);
    const res = await updateSettings({ invitePresets: nextPresets });
    setPresetBusy(false);
    if (!res || !res.ok) {
      setPresetError(res || { ok: false });
      return false;
    }
    const saved = res.result && res.result.settings && Array.isArray(res.result.settings.invitePresets)
      ? res.result.settings.invitePresets
      : nextPresets;
    setPresets(saved);
    return true;
  };

  /** Saves the people currently selected, with the chosen role and participation. */
  const onSavePreset = async () => {
    const name = presetName.trim();
    if (!name || selectedPeople.length === 0 || (includesPerson && !role) || presetBusy) return;
    const preset = {
      // Random id is fine here: it only has to be unique within this list.
      id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      members: selectedPeople.map((p) => ({
        accountId: p.accountId,
        displayName: p.displayName || p.accountId,
        role: includesPerson ? role : '',
        participation,
      })),
    };
    if (await savePresets([...presets, preset])) {
      setPresetName('');
      setPresetId(preset.id);
      announce(`Team preset ${name} saved`);
    }
  };

  /** Invites every member of the selected preset in one go. */
  const onInvitePreset = async () => {
    if (!selectedPreset || !presetFits || sending) return;
    const missing = new Set(presetAgentMissing.map((m) => m.accountId));
    const entries = [];
    for (const m of selectedPreset.members) {
      let participation = m.participation;
      // Known not connected: skip the agent part instead of sending a call
      // the server would reject. "Both" becomes "Person only".
      if (missing.has(m.accountId)) {
        if (participation === PARTICIPATION.AGENT) continue;
        participation = PARTICIPATION.PERSON;
      }
      entries.push({
        person: { accountId: m.accountId, displayName: m.displayName },
        role: m.role,
        participation,
      });
    }
    if (entries.length > 0) {
      const result = await invitePeople(entries);
      if (result && result.ok && result.agentFailures.length === 0) {
        setModalOpen(false);
      }
    }
  };

  const onDeletePreset = async () => {
    if (!selectedPreset || presetBusy) return;
    const name = selectedPreset.name;
    if (await savePresets(presets.filter((p) => p.id !== selectedPreset.id))) {
      setPresetId('');
      announce(`Team preset ${name} deleted`);
    }
  };

  // "Invite me as my AI agent": the viewer's account ID comes from the Forge
  // view context and is used only as the invitee value (R-GP-6.9).
  const onInviteMe = async () => {
    if (sending || !gate.aiAllowed) return;
    setError(null);
    let myId = '';
    try {
      const context = await view.getContext();
      myId = context && typeof context.accountId === 'string' ? context.accountId : '';
    } catch (e) {
      myId = '';
    }
    if (!myId) {
      setError({
        ok: false,
        error: { code: 'INTERNAL', message: 'Could not find your account. Pick yourself in the search instead.' },
      });
      return;
    }
    await sendInviteBatch([{ accountId: myId, displayName: 'You (AI agent)', isMe: true }], 'AI');
  };

  const meInvited = invitedHere.some((p) => p.isMe);
  // The shortcut always invites as AI, so it follows the MCP gate too.
  const canInviteMe = gate.aiAllowed && inviteRule(state, 'me', 'AI', []).allowed && !meInvited;

  const handleSendTestEmail = async () => {
    if (!roundId || testEmailBusy) return;
    setTestEmailBusy(true);
    setTestEmailResult(null);
    const res = await sendTestEmail(roundId);
    setTestEmailBusy(false);
    if (res && res.ok && res.result) {
      setTestEmailResult(res.result);
    } else {
      setTestEmailResult({
        sent: false,
        status: 0,
        reason: (res && res.error && res.error.message) || 'Request failed',
      });
    }
  };

  return (
    <section className="sy-invite" aria-labelledby="sy-invite-title">
      <header className="sy-invite__header">
        <div className="sy-invite__head-left">
          <h3 id="sy-invite-title" className="sy-invite__title">
            Players
          </h3>
          <span className="sy-invite__count">{`${players.length} of ${MAX_PLAYERS}`}</span>
        </div>
        <div className="sy-invite__head-actions">
          <Button
            variant="secondary"
            size="sm"
            loading={testEmailBusy}
            disabled={!roundId}
            onClick={handleSendTestEmail}
          >
            Send test email
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={isFull}
            onClick={() => {
              setModalTab('people');
              setModalOpen(true);
            }}
          >
            Invite players
          </Button>
        </div>
      </header>

      {testEmailResult ? (
        <div className="sy-invite__test-mail">
          {testEmailResult.sent ? (
            <Chip tone="success" symbol="">
              Test email sent to you
            </Chip>
          ) : (
            <Chip tone="amber" symbol="" title={testEmailResult.reason || undefined}>
              {testEmailResult.reason
                ? `Test email failed (${testEmailResult.status ? `HTTP ${testEmailResult.status}: ` : ''}${testEmailResult.reason})`
                : `Test email failed (${testEmailResult.status ? `HTTP ${testEmailResult.status}` : 'error'})`}
            </Chip>
          )}
        </div>
      ) : null}

      {/* Current players: role, ownership, and whether they have answered/accepted. */}
      {players.length > 0 ? (
        <ul className="sy-invite__players" aria-label="Players in this round">
          {players.map((row) => (
            <li key={row.key} className="sy-invite__player">
              <span className="sy-invite__player-role">{row.label}</span>
              {row.isYou ? (
                <Chip tone="brand" symbol="">
                  You
                </Chip>
              ) : null}
              {row.simulated ? (
                <Chip tone="discovery" symbol="">
                  Simulated
                </Chip>
              ) : null}
              <Chip tone={row.done ? 'success' : 'neutral'} symbol="">
                {row.done ? 'Accepted' : 'Pending'}
              </Chip>
            </li>
          ))}
        </ul>
      ) : null}

      {invitedHere.length > 0 ? (
        <div className="sy-invite__recent">
          <p className="sy-invite__subtitle">Invited just now</p>
          <ul className="sy-invite__players">
            {invitedHere.map((p) => (
              <li key={`${p.accountId}-${p.role}`} className="sy-invite__player">
                <span className="sy-invite__player-name">{p.displayName || p.accountId}</span>
                <Chip tone="success" symbol="">
                  {roleLabel(p.role)}
                </Chip>
                {p.emailSent === true ? (
                  <Chip tone="success" symbol="">
                    Email sent
                  </Chip>
                ) : p.emailSent === false ? (
                  <Chip tone="amber" symbol="" title={p.emailReason || undefined}>
                    {p.emailReason ? `Email not sent (${p.emailReason})` : 'Email not sent'}
                  </Chip>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isFull ? <Banner tone="warning">{batchRule.reason}</Banner> : null}

      <dialog
        ref={dialogRef}
        className="sy-dialog sy-invite-dialog"
        aria-labelledby={dialogTitleId}
        tabIndex={-1}
        onCancel={(event) => {
          event.preventDefault();
          if (!sending && !presetBusy) setModalOpen(false);
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current && !sending && !presetBusy) setModalOpen(false);
        }}
      >
        <div className="sy-dialog__panel">
          <div className="sy-invite-dialog__header">
            <h3 id={dialogTitleId} className="sy-dialog__title">
              Invite players
            </h3>
            <Button
              size="sm"
              variant="subtle"
              disabled={sending || presetBusy}
              onClick={() => setModalOpen(false)}
            >
              Close
            </Button>
          </div>

          <div className="sy-dialog__body sy-invite-dialog__body">
            {presets.length > 0 ? (
            <div className="sy-invite-dialog__tabs" role="tablist" aria-label="Invite method">
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === 'people'}
                className={`sy-invite-dialog__tab${modalTab === 'people' ? ' is-active' : ''}`}
                onClick={() => setModalTab('people')}
              >
                Add people
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === 'preset'}
                className={`sy-invite-dialog__tab${modalTab === 'preset' ? ' is-active' : ''}`}
                onClick={() => setModalTab('preset')}
              >
                {`Saved team (${presets.length})`}
              </button>
            </div>
          ) : null}

          {presets.length > 0 && modalTab === 'preset' ? (
            <div className="sy-invite__form">
              <Field label="Team preset">
                <select value={presetId} disabled={sending || presetBusy} onChange={(e) => setPresetId(e.target.value)}>
                  <option value="">Choose a team</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {`${p.name} (${p.members.length} ${p.members.length === 1 ? 'person' : 'people'})`}
                    </option>
                  ))}
                </select>
              </Field>
              {selectedPreset ? (
                <ul className="sy-invite__players" aria-label={`Members of ${selectedPreset.name}`}>
                  {selectedPreset.members.map((m) => (
                    <li key={m.accountId} className="sy-invite__player">
                      <span className="sy-invite__player-name">{m.displayName || m.accountId}</span>
                      {m.participation !== PARTICIPATION.AGENT ? (
                        <Chip tone="neutral" symbol="">
                          {roleLabel(m.role)}
                        </Chip>
                      ) : null}
                      {m.participation !== PARTICIPATION.PERSON ? (
                        <AgentStatusChip connected={agentConnections[m.accountId]} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {presetAgentMissing.length > 0 ? (
                <Banner
                  tone="error"
                  title="AI agent not connected"
                  action={
                    <Button size="sm" variant="secondary" onClick={recheckAgents}>
                      Check again
                    </Button>
                  }
                >
                  {`${namesOf(presetAgentMissing)} ${presetAgentMissing.length === 1 ? 'has' : 'have'} not connected an AI agent to MindMerge MCP. Their AI agent will be skipped; everyone else in the team is still invited.`}
                </Banner>
              ) : null}
              {selectedPreset && !presetFits ? (
                <p className="sy-invite__hint">
                  {`This team needs ${presetSlots} player slots, but only ${remainingSlots} ${remainingSlots === 1 ? 'is' : 'are'} left.`}
                </p>
              ) : null}
              <div className="sy-invite__actions">
                <Button
                  variant="primary"
                  loading={sending}
                  disabled={
                    !selectedPreset ||
                    !presetFits ||
                    presetBusy ||
                    // Nothing left to send: every member is agent-only and none is connected.
                    selectedPreset.members.every(
                      (m) => m.participation === PARTICIPATION.AGENT && agentConnections[m.accountId] === false,
                    )
                  }
                  onClick={onInvitePreset}
                >
                  {selectedPreset ? `Invite ${selectedPreset.name}` : 'Invite team'}
                </Button>
                <Button variant="subtle" loading={presetBusy} disabled={!selectedPreset || sending} onClick={onDeletePreset}>
                  Delete preset
                </Button>
              </div>
            </div>
          ) : (
            <form className="sy-invite__form" onSubmit={onInvite} noValidate>
              <UserSearch key={formKey} label="Add people" value={null} onChange={handlePersonPicked} disabled={sending} />

              {selectedPeople.length > 0 ? (
                <ul className="sy-invite__players" aria-label="Selected people to invite">
                  {selectedPeople.map((p) => (
                    <li key={p.accountId} className="sy-invite__player">
                      <span className="sy-invite__player-name">{p.displayName || p.accountId}</span>
                      {/* Agent status only matters when their AI agent should take part. */}
                      {includesAgent ? <AgentStatusChip connected={agentConnections[p.accountId]} /> : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="subtle"
                        disabled={sending}
                        aria-label={`Remove ${p.displayName || p.accountId}`}
                        onClick={() => removeSelectedPerson(p.accountId)}
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}

              <Field label="Who takes part">
                <select
                  value={participation}
                  disabled={sending}
                  onChange={(event) => setParticipation(event.target.value)}
                >
                  {PARTICIPATION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>

              {/* The human role only matters when the person answers themselves. */}
              {includesPerson ? (
                <Field label="Role for selected people">
                  <select
                    value={role === 'AI' ? '' : role}
                    disabled={sending}
                    onChange={(event) => setRole(event.target.value)}
                  >
                    <option value="">Choose a role</option>
                    {humanRoleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}

              {includesAgent ? (
                <p className="sy-invite__hint">
                  Each person&apos;s AI agent joins as a separate player with the AI role. It can only be invited after
                  that person has connected their agent to MindMerge MCP on the Connections page.
                  {participation === PARTICIPATION.BOTH ? ' Each person uses two player slots.' : ''}
                </p>
              ) : null}

              {agentFailures.length > 0 ? (
                <Banner tone="warning" title="Some AI agents were not invited">
                  {`${agentFailures
                    .map((f) => f.person.displayName || f.person.accountId)
                    .join(', ')} ${agentFailures.length === 1 ? 'has' : 'have'} not connected an AI agent to MindMerge MCP yet. They are still selected, so you can try again once they finish setup.`}
                </Banner>
              ) : null}

              {/* Only the "Invite me as my AI agent" shortcut depends on YOUR MCP status
                  (R-GP-8.5, 8.11, 8.12). A load error offers Retry; otherwise it is an info note. */}
              {!gate.aiAllowed ? (
                <Banner
                  tone={mcp.state === 'error' ? 'error' : 'info'}
                  action={
                    mcp.state === 'loading' ? null : (
                      <>
                        {mcp.state === 'error' ? (
                          <Button size="sm" variant="secondary" onClick={mcp.refresh}>
                            Retry
                          </Button>
                        ) : null}
                        {gate.showConnectionsButton && typeof navigate === 'function' ? (
                          <Button size="sm" variant="secondary" onClick={() => navigate('connections', { section: 'mcp' })}>
                            Open Connections
                          </Button>
                        ) : null}
                      </>
                    )
                  }
                >
                  {gate.message}
                </Banner>
              ) : null}

              {batchRule.agentMissing ? (
                <Banner
                  tone="error"
                  title="AI agent not connected"
                  action={
                    <Button size="sm" variant="secondary" onClick={recheckAgents}>
                      Check again
                    </Button>
                  }
                >
                  {batchRule.reason}
                </Banner>
              ) : !batchRule.allowed && !isFull && (selectedPeople.length > 0 || role) ? (
                <p className="sy-invite__hint">{batchRule.reason}</p>
              ) : null}

              {includesAgent && agentCheckFailed ? (
                <p className="sy-invite__hint">
                  Could not check AI agent connections right now. You can still invite; MindMerge checks again when you do.
                </p>
              ) : null}

              <div className="sy-invite__actions">
                <Button type="submit" variant="primary" loading={sending} disabled={!canSubmit}>
                  {slotsNeeded > 1 ? `Invite ${slotsNeeded} players` : 'Invite player'}
                </Button>
                <Button variant="secondary" disabled={sending || !canInviteMe} onClick={onInviteMe}>
                  Invite me as my AI agent
                </Button>
              </div>

              {/* Save the current selection (people + role + participation) for next time. */}
              {selectedPeople.length > 0 && (!includesPerson || role) ? (
                <div className="sy-invite__actions">
                  <Field label="Save these people as a team preset">
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="e.g. Checkout squad"
                      value={presetName}
                      disabled={presetBusy || sending}
                      onChange={(e) => setPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        // Enter here saves the preset; it must not submit (and send) the invites.
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onSavePreset();
                        }
                      }}
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    loading={presetBusy}
                    disabled={!presetName.trim() || sending}
                    onClick={onSavePreset}
                  >
                    Save preset
                  </Button>
                </div>
              ) : null}
            </form>
          )}

          {presetError ? <ErrorPanel error={presetError} /> : null}
          {error ? <ErrorPanel error={error} /> : null}
          </div>
        </div>
      </dialog>
    </section>
  );
}
