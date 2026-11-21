/**
 * Participant rows for the round side column (pure, R-GP-25.21, R-GP-25.22).
 *
 * Output has only a key, a label (name and role), a role label, and a status
 * tag. It never contains answer text: the input players carry only
 * `done`, `role`, and identity fields.
 */
import { answerAuthor, roleLabel } from '../shared/helpers';
import { labelFor } from './userNames';

/** Tag text for the three states. */
export const PARTICIPANT_STATUS = {
  INVITED: 'Invited',
  ANSWERED: 'Answered',
  NOT_YET: 'Not yet',
};

/**
 * @param {Array<{ playerId?: string, accountId?: string, role?: string, done?: boolean, isYou?: boolean, simulated?: boolean }>} players
 * @param {Object<string,string>} [names] account ID to display name
 * @param {string} [status] round status. Before the round opens (DRAFT or unknown) everyone is "Invited".
 * @returns {Array<{ key: string, label: string, role: string, status: string }>}
 */
export function buildParticipants(players, names, status) {
  if (!Array.isArray(players)) return [];
  const cache = names && typeof names === 'object' ? names : {};
  // Only a round that has opened has answered / not yet answered players.
  const opened = ['OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'].includes(status);
  return players
    .filter((p) => p && typeof p === 'object')
    .map((p, index) => {
      let tag = PARTICIPANT_STATUS.INVITED;
      if (opened) tag = p.done === true ? PARTICIPANT_STATUS.ANSWERED : PARTICIPANT_STATUS.NOT_YET;
      return {
        key: p.playerId || `player-${index}`,
        label: labelFor(answerAuthor(p), cache),
        role: roleLabel(p.role),
        status: tag,
      };
    });
}
