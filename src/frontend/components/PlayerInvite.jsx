import React, { useState } from 'react';
import {
  Heading,
  HelperMessage,
  Inline,
  Label,
  List,
  ListItem,
  LoadingButton,
  Lozenge,
  Select,
  Stack,
  Text,
  User,
  UserPicker,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import {
  INVITE_ROLE_OPTIONS,
  TIME_LIMIT_OPTIONS,
  accountIdFromPicker,
  inviteRule,
  minutesFromOption,
  roleFromOption,
  roleLabel,
  summarizePlayers,
  timeLimitOption,
} from '../playerInviteHelpers';

/**
 * Player invitation and time limit for the PM review screen
 * (R-QW-3.6, R-QW-3.7). Plugged into QuestionReview through `inviteSlot`.
 *
 * Props:
 *   state                {object}   getRoundState result. `state.players` only holds
 *                                   role / done / isYou flags (the server never sends
 *                                   other people's account ids), so names can only be
 *                                   shown for people invited from this panel.
 *   onRefresh            {function} Reloads the round state after a successful invite.
 *   timeLimitMinutes     {number}   Selected time limit. The value LIVES IN THE PARENT
 *                                   (index.jsx) because the Approve button (task 4.6)
 *                                   sends it with `approveQuestions`.
 *   onTimeLimitChange    {function(number)} Called with the new minutes value.
 *
 * Only the round id, account id and role are sent. The caller's identity is
 * read on the server, and the server re-checks that the caller is the PM.
 */
const PlayerInvite = ({ state, onRefresh, timeLimitMinutes, onTimeLimitChange }) => {
  const [pickedUser, setPickedUser] = useState('');
  const [role, setRole] = useState('');
  // People invited from this panel (we know their ids, so we can show names).
  const [invitedHere, setInvitedHere] = useState([]);
  // Changing this key remounts the pickers, which is how we clear them after an invite.
  const [formKey, setFormKey] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);

  const roundId = state && state.round ? state.round.id : undefined;
  const rule = inviteRule(state, pickedUser, role, invitedHere);
  const rows = summarizePlayers(state);

  const invite = async () => {
    setIsSending(true);
    setError(null);
    const outcome = await callResolver('invitePlayers', {
      roundId,
      invitees: [{ accountId: pickedUser, role }],
    });
    setIsSending(false);
    if (!outcome.ok) {
      // Keep the selection so the PM can fix it and try again.
      setError(outcome.error);
      return;
    }
    setInvitedHere((list) => [...list, { accountId: pickedUser, role }]);
    setPickedUser('');
    setRole('');
    setFormKey((k) => k + 1);
    try {
      await onRefresh();
    } catch (e) {
      setError(toDisplayError(e));
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small">Players and time limit</Heading>

      {/* Current players: role only, because player ids are anonymized. */}
      <Stack space="space.050">
        <Text>{`Players in this alignment (${rows.length})`}</Text>
        <List type="unordered">
          {rows.map((row) => (
            <ListItem key={row.key}>
              {row.label}
              {row.isYou ? ' (you)' : ''}
              {row.simulated ? ' (simulated)' : ''}
            </ListItem>
          ))}
        </List>
      </Stack>

      {invitedHere.length > 0 ? (
        <Stack space="space.050">
          <Text>Invited from this panel</Text>
          {invitedHere.map((p) => (
            <Inline key={`${p.accountId}-${p.role}`} space="space.100" alignBlock="center">
              <User accountId={p.accountId} />
              <Lozenge>{roleLabel(p.role)}</Lozenge>
            </Inline>
          ))}
        </Stack>
      ) : null}

      <Stack space="space.100" key={formKey}>
        <UserPicker
          label="Invite a person"
          name="invitee"
          placeholder="Search for a person"
          onChange={(picked) => setPickedUser(accountIdFromPicker(picked))}
        />

        <Label labelFor="invite-role">Role</Label>
        <Select
          inputId="invite-role"
          options={INVITE_ROLE_OPTIONS}
          placeholder="Choose a role"
          isDisabled={isSending}
          onChange={(option) => setRole(roleFromOption(option))}
        />

        {!rule.allowed && pickedUser ? <HelperMessage>{rule.reason}</HelperMessage> : null}
        {error ? <ErrorPanel error={error} title="Could not invite the player" /> : null}

        <Inline>
          <LoadingButton appearance="primary" isLoading={isSending} isDisabled={!rule.allowed} onClick={invite}>
            Invite player
          </LoadingButton>
        </Inline>
      </Stack>

      <Stack space="space.050">
        <Label labelFor="round-time-limit">Time limit</Label>
        <Select
          inputId="round-time-limit"
          options={TIME_LIMIT_OPTIONS}
          defaultValue={timeLimitOption(timeLimitMinutes)}
          onChange={(option) => onTimeLimitChange(minutesFromOption(option))}
        />
        <HelperMessage>The alignment closes when everyone has answered or this time runs out.</HelperMessage>
      </Stack>
    </Stack>
  );
};

export default PlayerInvite;
