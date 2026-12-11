import { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import '../styles/InviteForm.css';
import { getSettings, invitePlayers } from '../api/resolvers';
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
  const [teamRoles, setTeamRoles] = useState([]);
  const [customRoles, setCustomRoles] = useState([]);
  // People invited from this form, kept so we can show names and catch duplicates.
  const [invitedHere, setInvitedHere] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // Changing this key remounts the person search, which clears it after adding a person.
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    let active = true;
    getSettings().then((res) => {
      if (active && res && res.ok && res.result && res.result.settings) {
        if (Array.isArray(res.result.settings.teamRoles)) {
          setTeamRoles(res.result.settings.teamRoles);
        }
        if (Array.isArray(res.result.settings.customRoles)) {
          setCustomRoles(res.result.settings.customRoles);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Real humans can be assigned PM, DEV, QA, or any custom company role (never AI agent).
  const humanRoleOptions = [
    { label: roleLabel('PM'), value: 'PM' },
    ...INVITE_ROLE_OPTIONS.filter((option) => option.value !== 'AI'),
    ...customRoles.map((name) => ({ label: name, value: name })),
  ];

  const handlePersonPicked = (nextPerson) => {
    if (!nextPerson || !nextPerson.accountId) return;
    setSelectedPeople((prev) => {
      if (prev.some((p) => p.accountId === nextPerson.accountId)) return prev;
      return [...prev, nextPerson];
    });
    setFormKey((k) => k + 1);
    if (!role) {
      const assigned = teamRoles.find((r) => r.accountId === nextPerson.accountId);
      if (assigned && assigned.role && assigned.role !== 'AI') {
        setRole(assigned.role);
      }
    }
  };

  const removeSelectedPerson = (accountId) => {
    setSelectedPeople((prev) => prev.filter((p) => p.accountId !== accountId));
  };

  const roundId = state && state.round ? state.round.id : undefined;
  const players = summarizePlayers(state);
  const remainingSlots = Math.max(0, MAX_PLAYERS - players.length);
  const batchRule = (() => {
    if (players.length >= MAX_PLAYERS) {
      return { allowed: false, reason: `A round can have at most ${MAX_PLAYERS} players.` };
    }
    if (selectedPeople.length === 0) {
      return { allowed: false, reason: 'Add one or more people to invite.' };
    }
    if (selectedPeople.length > remainingSlots) {
      return {
        allowed: false,
        reason: `Only ${remainingSlots} player ${remainingSlots === 1 ? 'slot' : 'slots'} left in this round (max ${MAX_PLAYERS}).`,
      };
    }
    if (!role) {
      return { allowed: false, reason: 'Pick a role for the selected people.' };
    }
    const alreadyInvited = selectedPeople.find((p) =>
      invitedHere.some((inv) => inv.accountId === p.accountId && inv.role === role),
    );
    if (alreadyInvited) {
      return {
        allowed: false,
        reason: `${alreadyInvited.displayName || alreadyInvited.accountId} is already invited with that role.`,
      };
    }
    return { allowed: true, reason: null };
  })();

  // Only the AI role is blocked by the gate; other roles are unaffected.
  const aiBlocked = role === 'AI' && !gate.aiAllowed;
  const canSubmit = batchRule.allowed && !aiBlocked;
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
    setInvitedHere((list) => [
      ...list,
      ...invitees.map((inv) => ({
        accountId: inv.accountId,
        role: inviteRole,
        displayName: inv.displayName || '',
        isMe: Boolean(inv.isMe),
      })),
    ]);
    announce(
      invitees.length > 1
        ? `${invitees.length} players invited as ${roleLabel(inviteRole)}`
        : `${roleLabel(inviteRole)} invited`,
    );
    if (typeof reload === 'function') await reload();
    return true;
  };

  const onInvite = async (event) => {
    event.preventDefault();
    if (!canSubmit || sending) return;
    const ok = await sendInviteBatch(selectedPeople, role);
    if (ok) {
      setSelectedPeople([]);
      setRole('');
      setFormKey((k) => k + 1);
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

  return (
    <section className="sy-invite" aria-labelledby="sy-invite-title">
      <header className="sy-invite__header">
        <h3 id="sy-invite-title" className="sy-invite__title">
          Players
        </h3>
        <span className="sy-invite__count">{`${players.length} of 5`}</span>
      </header>

      {/* Current players: role only, because player IDs are anonymized. */}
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
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isFull ? <Banner tone="warning">{batchRule.reason}</Banner> : null}

      <form className="sy-invite__form" onSubmit={onInvite} noValidate>
        <p className="sy-invite__subtitle">Invite players</p>
        <UserSearch key={formKey} label="Add people" value={null} onChange={handlePersonPicked} disabled={sending} />

        {selectedPeople.length > 0 ? (
          <ul className="sy-invite__players" aria-label="Selected people to invite">
            {selectedPeople.map((p) => (
              <li key={p.accountId} className="sy-invite__player">
                <span className="sy-invite__player-name">{p.displayName || p.accountId}</span>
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

        {/* Explains why the AI role is unavailable and how to fix it (R-GP-8.5, 8.11, 8.12). */}
        {/* A load error uses the error tone and offers Retry; otherwise it is an info note. */}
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

        {!batchRule.allowed && !isFull && (selectedPeople.length > 0 || role) ? (
          <p className="sy-invite__hint">{batchRule.reason}</p>
        ) : null}

        <div className="sy-invite__actions">
          <Button type="submit" variant="primary" loading={sending} disabled={!canSubmit}>
            {selectedPeople.length > 1 ? `Invite ${selectedPeople.length} players` : 'Invite player'}
          </Button>
          <Button variant="secondary" disabled={sending || !canInviteMe} onClick={onInviteMe}>
            Invite me as my AI agent
          </Button>
        </div>
      </form>

      {error ? <ErrorPanel error={error} /> : null}
    </section>
  );
}
