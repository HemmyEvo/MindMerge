/**
 * Comparison service: the reveal view model (R-CE-2.2 to R-CE-2.5, R-CE-3.3).
 *
 * `buildRevealView` is a PURE function (no I/O, inputs never mutated). It
 * turns the stored comparison records (which hold the SERVER-ONLY labelMap)
 * into what the reveal screen needs: per question a verdict, a reason and the
 * answers grouped by outcome, each answer with its player's role and identity.
 *
 * Privacy decisions (documented, see R-CE-2.1 and R-CE-2.3):
 *  - The caller (getRoundState) only builds this when the round is revealed.
 *    This function ALSO refuses to build anything unless it is told so
 *    (`revealed: true`), so a future caller cannot leak by forgetting a check.
 *  - After REVEALED we DO expose each answering player's `accountId`.
 *    R-CE-2.3 requires showing each player's name. UI Kit's <User accountId>
 *    renders the name/avatar without the app fetching user data, so the
 *    account id is the minimal thing that satisfies the requirement. Before
 *    REVEALED, `players[]` still never contains account ids (see privacy.js).
 *    Simulated players have no real account, so their `accountId` is null.
 *  - The labelMap and the label -> player mapping are used here and never
 *    returned. The output has no `labelMap`, no labels and no player ids.
 *  - Whitelist style: every output object is built field by field.
 */

import { getRepository } from '../storage/repository';
import { RoundStatus } from '../storage/stateMachine';
import { writeAudit, ActorType, AuditAction } from './audit';
import { AppError, ErrorCodes } from '../lib/errors';

/** Group name used when a question has no AI groups (fallback / too few answers). */
export const NOT_COMPARED_OUTCOME = 'Not compared';

/** Buckets for ordering (R-CE-2.4): needs-discussion first, then AGREED. */
const VERDICT_ORDER = { DIFFERENT: 0, UNCLEAR: 0, AGREED: 1 };

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

/** Builds one client-safe answer entry; returns null if it cannot be built. */
function toRevealAnswer(answer, player, viewerAccountId) {
  if (!answer || !player) return null;
  const simulated = player.simulated === true;
  const entry = {
    text: answer.text,
    role: player.role,
    // Simulated players have no Atlassian account: the UI shows the role only.
    accountId: simulated ? null : player.accountId || null,
    simulated,
    // Never match a simulated player or a missing viewer id.
    isYou: Boolean(viewerAccountId) && !simulated && player.accountId === viewerAccountId,
  };
  // Judge Mode: simulated teammates are shown by their friendly name ("Sim PM").
  // Only that name is sent. The `sim:<ROLE>` account id is never exposed, and
  // real players keep using <User accountId> in the UI.
  if (simulated && typeof player.displayLabel === 'string' && player.displayLabel.trim()) {
    entry.displayLabel = player.displayLabel.trim();
  }
  return entry;
}

/**
 * Builds the reveal view model.
 *
 * @param {object} args
 * @param {boolean} args.revealed        Must be true, otherwise returns null.
 * @param {object[]} args.questions      { id, position, text }
 * @param {object[]} args.comparisons    Stored records (WITH labelMap, server-side).
 * @param {object[]} args.answers        { questionId, playerId, text }
 * @param {object[]} args.players        { id, accountId, role, simulated }
 * @param {string} args.viewerAccountId  From req.context, used for `isYou`.
 * @returns {null | { summary: {AGREED:number,DIFFERENT:number,UNCLEAR:number}, questions: object[] }}
 */
export function buildRevealView({ revealed, questions, comparisons, answers, players, viewerAccountId } = {}) {
  if (revealed !== true) return null; // fail closed (R-CE-2.1)

  const qs = Array.isArray(questions) ? questions : [];
  const records = Array.isArray(comparisons) ? comparisons : [];
  const allAnswers = Array.isArray(answers) ? answers : [];
  const playersById = new Map((Array.isArray(players) ? players : []).map((p) => [p.id, p]));

  const summary = { AGREED: 0, DIFFERENT: 0, UNCLEAR: 0 };
  const items = [];

  qs.forEach((question, index) => {
    const record = records.find((c) => c && c.questionId === question.id);
    if (!record) return; // no comparison for this question: nothing to reveal

    const answerOf = (playerId) =>
      allAnswers.find((a) => a.questionId === question.id && a.playerId === playerId);
    const entryFor = (playerId) =>
      toRevealAnswer(answerOf(playerId), playersById.get(playerId), viewerAccountId);

    const labelMap = record.labelMap && typeof record.labelMap === 'object' ? record.labelMap : {};
    const recordGroups = Array.isArray(record.groups) ? record.groups : [];

    let groups;
    if (recordGroups.length > 0) {
      groups = recordGroups.map((g) => ({
        outcome: g.outcome,
        // Unknown label / unknown player / missing answer: skipped safely.
        answers: (Array.isArray(g.labels) ? g.labels : [])
          .map((label) => (hasOwn(labelMap, label) ? entryFor(labelMap[label]) : null))
          .filter(Boolean),
      }));
    } else {
      // Fallback or fewer than two answers: still show every answer, in one group.
      const shown = allAnswers
        .filter((a) => a.questionId === question.id)
        .map((a) => entryFor(a.playerId))
        .filter(Boolean);
      groups = shown.length > 0 ? [{ outcome: NOT_COMPARED_OUTCOME, answers: shown }] : [];
    }

    const verdict = hasOwn(summary, record.verdict) ? record.verdict : 'UNCLEAR';
    summary[verdict] += 1;

    items.push({
      questionId: question.id,
      position: Number.isFinite(question.position) ? question.position : index,
      text: question.text,
      verdict,
      aiVerdict: record.aiVerdict,
      reason: record.reason,
      ...(record.impact ? { impact: record.impact } : {}),
      ...(typeof record.impactReason === 'string' && record.impactReason ? { impactReason: record.impactReason } : {}),
      ...(Array.isArray(record.impactCitations) && record.impactCitations.length > 0
        ? { impactCitations: record.impactCitations }
        : {}),
      fallback: record.fallback === true,
      // R-CE-3.3: the UI renders "Overridden by <User accountId>" when set.
      overriddenBy: record.overriddenBy || null,
      groups,
    });
  });

  // R-CE-2.4: DIFFERENT/UNCLEAR first; stable by question position inside a bucket.
  items.sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] || a.position - b.position);

  return { summary, questions: items };
}

// ---------------------------------------------------------------------------
// Human override (R-CE-3.1 to R-CE-3.5)
// ---------------------------------------------------------------------------

/** Verdicts a comparison can hold. */
export const VERDICTS = Object.freeze(['AGREED', 'DIFFERENT', 'UNCLEAR']);

/** Statuses in which overriding is allowed (R-CE-3.1, R-CE-3.2). */
const OVERRIDABLE_STATUSES = [RoundStatus.REVEALED, RoundStatus.RESOLVING];

/**
 * Factory with injected collaborators, like createRoundService, so tests need
 * no Forge runtime.
 *
 * @param {object} deps
 * @param {object} deps.repo   Repository (getRound, getPlayers, getQuestions, getAnswers,
 *                             getComparison, saveComparison, listComparisons).
 * @param {Function} deps.audit  (auditEntry) -> Promise. Same shape as writeAudit input.
 * @param {Function} deps.now    () -> ISO time string.
 */
export function createComparisonService({ repo, audit, now }) {
  /**
   * Overrides one question's verdict.
   *
   * Rules:
   *  - Identity is `accountId` from req.context only (never the payload).
   *  - Caller must be the PM or an invited, NON-simulated player (R-CE-3.5).
   *    A simulated player row never matches a real account id.
   *  - Round must be REVEALED or RESOLVING.
   *  - PM: any of AGREED / DIFFERENT / UNCLEAR (R-CE-3.2).
   *  - Other invited players: only "Actually the same" = AGREED (R-CE-3.1).
   *  - aiVerdict is never touched; verdict and overriddenBy change (R-CE-3.3).
   *  - Same verdict as now: no write, no audit.
   *  - JUDGE rounds behave the same; their records and audit rows are
   *    sandbox-tagged by the repository / audit, and nothing here touches Jira.
   *
   * @returns {Promise<{ questionId: string, verdict: string, aiVerdict: string,
   *   overriddenBy: string|null, changed: boolean, reveal: object }>}
   *   `reveal` is the refreshed client-safe reveal view (no labelMap).
   */
  async function overrideVerdict({ roundId, questionId, verdict, accountId } = {}) {
    if (!accountId) throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to override a verdict.');
    if (!roundId || typeof roundId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A round id is required.');
    if (!questionId || typeof questionId !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'A question id is required.');
    if (!VERDICTS.includes(verdict)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Verdict must be AGREED, DIFFERENT or UNCLEAR.');
    }

    const round = await repo.getRound(roundId);
    if (!round) throw new AppError(ErrorCodes.NOT_FOUND, 'Round not found.');

    // Rejections are audited with a reason code only (no answer text).
    const reject = async (reason, code, message) => {
      await audit({
        action: AuditAction.VERDICT_OVERRIDE_REJECTED,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { reason, questionId, requested: verdict },
        createdAt: now(),
      });
      throw new AppError(code, message);
    };

    // 1) Who is calling? Checked before the status so strangers learn nothing about the round.
    const players = await repo.getPlayers(round.id);
    const isPm = round.pmAccountId === accountId;
    const invited = players.some((p) => !p.simulated && p.accountId === accountId);
    if (!isPm && !invited) {
      await reject('NOT_INVITED', ErrorCodes.FORBIDDEN, 'You are not a player in this round.');
    }

    // 2) Round status.
    if (!OVERRIDABLE_STATUSES.includes(round.status)) {
      await reject('ROUND_NOT_REVEALED', ErrorCodes.INVALID_STATE, 'Verdicts can only be changed after the reveal.');
    }

    // 3) The comparison must exist.
    const record = await repo.getComparison(round.id, questionId);
    if (!record) throw new AppError(ErrorCodes.NOT_FOUND, 'No comparison found for this question.');

    // 4) Role rule. Non-PM players may only say "Actually the same".
    if (!isPm && verdict !== 'AGREED') {
      await reject('PM_ONLY_VERDICT', ErrorCodes.FORBIDDEN, 'Only the PM can set that verdict.');
    }

    // 5) No-op when nothing changes: no write, no audit.
    const current = record.verdict || record.aiVerdict;
    let changed = false;
    let saved = record;
    if (current !== verdict) {
      saved = { ...record, verdict, overriddenBy: accountId }; // aiVerdict stays as the AI said it
      await repo.saveComparison(saved);
      changed = true;
      await audit({
        action: AuditAction.VERDICT_OVERRIDDEN,
        actorType: ActorType.HUMAN,
        actorAccountId: accountId,
        roundId: round.id,
        mode: round.mode,
        detail: { questionId, from: current, to: verdict, actorRole: isPm ? 'PM' : 'PLAYER' },
        createdAt: now(),
      });
    }

    // 6) Return the refreshed, client-safe reveal view (labelMap never leaves).
    const questions = await repo.getQuestions(round.id);
    const answers = await repo.getAnswers(round.id, questions, players);
    const comparisons = await repo.listComparisons(round.id);
    const reveal = buildRevealView({
      revealed: true, // status was checked above
      questions,
      comparisons,
      answers,
      players,
      viewerAccountId: accountId,
    });

    return {
      questionId,
      verdict: saved.verdict || saved.aiVerdict,
      aiVerdict: saved.aiVerdict,
      overriddenBy: saved.overriddenBy || null,
      changed,
      reveal,
    };
  }

  return { overrideVerdict };
}

/** Default wiring with the real modules, used by resolvers. */
export const comparisonService = createComparisonService({
  // Resolve the repository on each call so tests can swap it with setRepository().
  repo: new Proxy({}, { get: (_target, name) => (...args) => getRepository()[name](...args) }),
  audit: (entry) => writeAudit(entry),
  now: () => new Date().toISOString(),
});
