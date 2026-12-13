// Anonymizer for the blind comparison step (R-CE-1.4, R-CE-1.5).
//
// Pure module: no Forge imports, no storage access. The comparison worker
// passes in the answers for ONE question and gets back:
//   - `labeled`:  what may be sent to the AI judge (label + text only)
//   - `labelMap`: label -> playerId, which must stay SERVER-SIDE ONLY.
//                 It is saved with the comparison record and stripped by
//                 toClientComparison (src/storage/comparisonRecords.js)
//                 before anything reaches a browser or MCP client.
import { randomInt } from 'crypto';

// Labels are A..Z so a round supports up to 26 players.
export const LABELS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

// Fisher-Yates shuffle returning a NEW array.
// `random(n)` must return an integer in [0, n). It is injectable so tests
// are deterministic; the default uses crypto.randomInt (not Math.random),
// so label order cannot be predicted.
function shuffle(items, random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = random(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Strip identity, shuffle, and label answers A..E.
 *
 * Why shuffle: the input is usually ordered by player/role (PM first). Without
 * a shuffle, label A would always be the PM, which leaks identity and biases
 * the judge. Shuffling per question also stops a label from meaning the same
 * person across questions.
 *
 * Answer text is NOT altered. It is wrapped as untrusted data later by the AI
 * gateway, and no requirement asks us to scrub self-identifying text.
 *
 * @param {Array<{playerId: string, text: string}>} answers rows for one question
 * @param {{random?: (n: number) => number}} [options] injectable random source
 * @returns {{labeled: Array<{label: string, text: string}>, labelMap: Object<string, string>}}
 */
export function anonymizeAnswers(answers, { random = randomInt } = {}) {
  const rows = Array.isArray(answers) ? answers : [];
  if (rows.length > LABELS.length) {
    // Should be impossible because invitations cap players at 5 (R-CE-1.12).
    // Fail loudly rather than silently drop someone's answer.
    throw new Error(`Cannot anonymize more than ${LABELS.length} answers (got ${rows.length})`);
  }

  const labeled = [];
  const labelMap = {};
  shuffle(rows, random).forEach((row, index) => {
    const label = LABELS[index];
    // Copy ONLY label and text. Never spread `row`: it carries playerId,
    // accountId, role, simulated flag, etc.
    labeled.push({ label, text: row.text });
    labelMap[label] = row.playerId;
  });
  return { labeled, labelMap };
}

/**
 * Translate labels back to player IDs (server-side only, used by reveal).
 * Unknown labels map to null so callers can detect bad model output.
 *
 * @param {string[]} labels e.g. ['A', 'C']
 * @param {Object<string, string>} labelMap from anonymizeAnswers
 * @returns {Array<string|null>} player IDs in the same order as `labels`
 */
export function mapLabelsToPlayers(labels, labelMap) {
  const map = labelMap || {};
  return (labels || []).map((label) =>
    Object.prototype.hasOwnProperty.call(map, label) ? map[label] : null,
  );
}
