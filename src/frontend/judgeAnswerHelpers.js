/**
 * Pure helpers for the Judge answer form.
 *
 * `choices` is `{ [questionId]: { pickKey?: string, text?: string } }`.
 * A question has either a quick pick or custom text, never both.
 */

/** Selecting a pick clears any typed text for that question. */
export function selectPick(choices, questionId, pickKey) {
  return { ...choices, [questionId]: { pickKey, text: '' } };
}

/** Typing clears the pick for that question. */
export function setCustomText(choices, questionId, text) {
  return { ...choices, [questionId]: { pickKey: null, text } };
}

function hasAnswer(choice) {
  if (!choice) return false;
  const hasPick = typeof choice.pickKey === 'string' && choice.pickKey !== '';
  const hasText = typeof choice.text === 'string' && choice.text.trim() !== '';
  return hasPick || hasText;
}

/** True when every question has a pick or non-empty text. */
export function isReadyToSubmit(choices, questions) {
  const list = Array.isArray(questions) ? questions : [];
  if (list.length === 0) return false;
  return list.every((q) => hasAnswer(choices && choices[q.id]));
}

/**
 * Builds the `answers` payload for `submitJudgeAnswers`: exactly one of
 * `pickKey` or `text` per question (the server rejects both or neither).
 */
export function buildAnswersPayload(choices) {
  const payload = [];
  for (const [questionId, choice] of Object.entries(choices || {})) {
    if (!hasAnswer(choice)) continue;
    const hasPick = typeof choice.pickKey === 'string' && choice.pickKey !== '';
    payload.push(hasPick ? { questionId, pickKey: choice.pickKey } : { questionId, text: choice.text.trim() });
  }
  return payload;
}
