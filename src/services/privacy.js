/**
 * Server-enforced answer blindness (R-RE-4.6). THE single choke point.
 *
 * Every resolver (and later every MCP tool) that returns round data to a
 * client must build its answer data with `redactRoundForViewer`. No other
 * code path may put answer text into a response.
 *
 * Rule: until the round status is REVEALED (or later: RESOLVING, DONE), a
 * viewer only ever receives their own answers. For every other player they
 * only get a "done / not done" flag.
 *
 * Design notes:
 *  - Pure function: no I/O, and the inputs are never mutated.
 *  - Whitelist, not blacklist: every returned object is built field by field
 *    from known-safe fields. A field added to the stored records later can
 *    never leak by accident, because it is simply not copied.
 *  - Fail closed: if we cannot prove an answer belongs to the viewer, we do
 *    not return it.
 */
import { isRevealed } from '../storage/stateMachine';
import { toClientComparison } from '../storage/comparisonRecords';

/**
 * Whitelisted copy of one answer. Deliberately copies only these fields and
 * nothing else (for example, no `sandbox` or any future metadata).
 */
function publicAnswer(answer) {
  return {
    id: answer.id,
    roundId: answer.roundId,
    questionId: answer.questionId,
    playerId: answer.playerId,
    text: answer.text,
    submittedAt: answer.submittedAt,
  };
}

/**
 * Whitelisted "progress" view of a player. It never contains an account ID
 * (so other people's identities are not exposed) and never any answer text.
 * `simulated` is only added for simulated players (Dev helper / Judge Mode).
 */
function publicPlayerFlags(player) {
  const flags = {
    playerId: player.id,
    role: player.role,
    done: Boolean(player.done),
  };
  if (player.simulated) flags.simulated = true;
  return flags;
}

/**
 * Builds the safe, viewer-specific answer data for a round.
 *
 * @param {{ id?: string, status: string }} round
 * @param {object[]} answers          ALL answers of the round (server side only).
 *                                    Shape: { id, roundId, questionId, playerId, text, submittedAt }.
 * @param {string} viewerAccountId    From req.context.accountId, never from the payload (R-RE-4.12).
 * @param {object[]} [players]        Player rows: { id, accountId, role, done, simulated }.
 *                                    Needed to know which answers belong to the viewer.
 * @param {object[]} [comparisons]    Stored comparison records (with labelMap). Only
 *                                    used, and only returned (through toClientComparison),
 *                                    when the round is revealed.
 * @returns {{ roundId: string|undefined, status: string, answersRevealed: boolean,
 *             answers: object[], players: object[], comparisons?: object[] }}
 */
export function redactRoundForViewer(round, answers, viewerAccountId, players = [], comparisons = []) {
  const allAnswers = Array.isArray(answers) ? answers : [];
  const allPlayers = Array.isArray(players) ? players : [];
  const revealed = isRevealed(round.status);

  // After reveal everybody sees everything, so no ownership check is needed.
  let visible;
  if (revealed) {
    visible = allAnswers;
  } else {
    // A viewer can own several player rows (for example a human role plus an
    // AI role). Simulated players never belong to a real account. If there is
    // no viewer ID at all, nothing matches (fail closed).
    const ownPlayerIds = new Set(
      viewerAccountId
        ? allPlayers
            .filter((p) => !p.simulated && p.accountId === viewerAccountId)
            .map((p) => p.id)
        : []
    );
    visible = allAnswers.filter((answer) => ownPlayerIds.has(answer.playerId));
  }

  const result = {
    roundId: round.id,
    status: round.status,
    answersRevealed: revealed,
    answers: visible.map(publicAnswer),
    players: allPlayers.map(publicPlayerFlags),
  };

  // Comparison results (R-CE-2.1): the `comparisons` key exists ONLY once the
  // round is revealed. Before that the key is absent, so a client cannot tell
  // whether a comparison has been computed. `toClientComparison` is the
  // allow-list that strips the server-only `labelMap`.
  if (revealed) {
    const records = Array.isArray(comparisons) ? comparisons : [];
    result.comparisons = records.map(toClientComparison).filter(Boolean);
  }

  return result;
}
