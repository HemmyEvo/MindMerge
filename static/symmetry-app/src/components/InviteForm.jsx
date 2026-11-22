import { useState } from 'react';
import { view } from '@forge/bridge';
import '../styles/components.css';
import '../styles/InviteForm.css';
import { invitePlayers } from '../api/resolvers';
import { useMcpStatus } from '../hooks/useMcpStatus';
import { mcpGate } from '../lib/mcpGate';
import { useAnnounce } from '../hooks/useAnnounce';
import { INVITE_ROLE_OPTIONS, inviteRule, roleFromOption, roleLabel, summarizePlayers } from '../shared/helpers';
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

  const [person, setPerson] = useState(null); // { accountId, displayName } | null
  const [role, setRole] = useState('');
  // People invited from this form, kept so we can show names and catch duplicates.
  const [invitedHere, setInvitedHere] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // Changing this key remounts the person search, which clears it after an invite.
  const [formKey, setFormKey] = useState(0);

  const roundId = state && state.round ? state.round.id : undefined;
  const players = summarizePlayers(state);
  const accountId = person ? person.accountId : '';
  const rule = inviteRule(state, accountId, role, invitedHere);
  // Only the AI role is blocked by the gate; other roles are unaffected.
  const aiBlocked = role === 'AI' && !gate.aiAllowed;
  const canSubmit = rule.allowed && !aiBlocked;
  // The "round is full" case matters straight away; other reasons are shown
  // only once the PM has started filling in the form.
  const isFull = rule.reason !== null && rule.reason.startsWith('A round');

  // Send one invitation. Used by the form and by the "invite me" shortcut.
  const sendInvite = async (invitee, inviteRole) => {
    setSending(true);
    setError(null);
    const response = await invitePlayers(roundId, [{ accountId: invitee.accountId, role: inviteRole }]);
    setSending(false);
    if (!response || !response.ok) {
      // Keep the selection so the PM can fix it and try again.
      setError(response || { ok: false });
      return false;
    }
    setInvitedHere((list) => [
      ...list,
      {
        accountId: invitee.accountId,
        role: inviteRole,
        displayName: invitee.displayName || '',
        isMe: Boolean(invitee.isMe),
      },
    ]);
    announce(`${roleLabel(inviteRole)} invited`);
    if (typeof reload === 'function') await reload();
    return true;
  };

  const onInvite = async (event) => {
    event.preventDefault();
    if (!canSubmit || sending) return;
    const ok = await sendInvite(person, role);
    if (ok) {
      setPerson(null);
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
    await sendInvite({ accountId: myId, displayName: 'You (AI agent)', isMe: true }, 'AI');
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

      {isFull ? <Banner tone="warning">{rule.reason}</Banner> : null}

      <form className="sy-invite__form" onSubmit={onInvite} noValidate>
        <p className="sy-invite__subtitle">Invite a player</p>
        <UserSearch key={formKey} label="Person" value={person} onChange={setPerson} disabled={sending} />

        <Field label="Role">
          <select
            value={role}
            disabled={sending}
            onChange={(event) => setRole(roleFromOption(event.target.value))}
          >
            <option value="">Choose a role</option>
            {INVITE_ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value} disabled={option.value === 'AI' && !gate.aiAllowed}>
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

        {!rule.allowed && !isFull && (accountId || role) ? (
          <p className="sy-invite__hint">{rule.reason}</p>
        ) : null}

        <div className="sy-invite__actions">
          <Button type="submit" variant="primary" loading={sending} disabled={!canSubmit}>
            Invite player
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
