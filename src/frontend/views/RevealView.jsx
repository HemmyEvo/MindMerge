import React, { useState } from 'react';
import {
  Box,
  Heading,
  Inline,
  Label,
  LoadingButton,
  Lozenge,
  Select,
  Stack,
  Tag,
  Text,
  User,
  xcss,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import {
  OVERRIDE_OPTIONS,
  aiSaidText,
  answerAuthor,
  groupTitle,
  impactAppearance,
  impactLabel,
  isOverridden,
  overrideControls,
  summaryItems,
  verdictAppearance,
  verdictLabel,
} from '../revealHelpers';

/**
 * Card style for one group of answers. `xcss` only accepts design tokens, so
 * the card follows Jira's theme (light and dark). `minWidth` lets the cards
 * sit side by side and wrap onto a new line when the panel is narrow.
 */
const cardStyles = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.150',
  minWidth: '220px',
  maxWidth: '100%',
});

/** One answer inside a group card: who wrote it, their role, and the text. */
const AnswerRow = ({ answer }) => {
  const author = answerAuthor(answer);
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {author.kind === 'user' ? <User accountId={author.accountId} /> : <Text>{author.label}</Text>}
        <Tag text={author.role} />
        {author.isYou ? <Text>(you)</Text> : null}
      </Inline>
      <Text>{answer.text}</Text>
    </Stack>
  );
};

/** One card per outcome group. Answers that agree share a card. */
const GroupCard = ({ group, index }) => (
  <Box xcss={cardStyles}>
    <Stack space="space.100">
      <Text weight="bold">{groupTitle(group, index)}</Text>
      {(group.answers || []).map((answer, i) => (
        <AnswerRow key={`${answer.accountId || answer.role}-${i}`} answer={answer} />
      ))}
    </Stack>
  </Box>
);

/**
 * Reveal screen: AI verdicts with the answers grouped side by side
 * (R-CE-2.2, R-CE-2.3, R-CE-2.5, R-CE-3.1 to R-CE-3.3).
 *
 * Props:
 *   state        {object}   getRoundState result. Reads `state.reveal`
 *                           ({ summary, questions }), `state.round`
 *                           and `state.isPm`.
 *   onRefresh    {function} Reloads the round state after an override.
 *   resolveSlot  {node}     Optional. Task 5.1 plugs the PM's "Resolve" button
 *                           in here. Nothing is rendered when it is missing,
 *                           so this view never calls a resolver that does not
 *                           exist yet.
 *
 * Privacy: the server only sends `state.reveal` once the round is REVEALED
 * (or later), so this view does no privacy filtering of its own.
 * Identity: overrides send only ids and the verdict. The server reads the
 * caller from the Forge invocation context.
 * Layout: UI Kit components only (no HTML tags, no Table).
 */
const RevealView = ({ state, onRefresh, resolveSlot = null }) => {
  // Which question is being sent right now (disables the controls), and the
  // last error together with the question it belongs to.
  const [sendingId, setSendingId] = useState(null);
  const [error, setError] = useState(null);

  const reveal = state && state.reveal;
  const roundId = state && state.round ? state.round.id : undefined;

  if (!reveal) {
    return <Text>Results are not available yet.</Text>;
  }

  const questions = reveal.questions || [];

  // Sends one override. Used by both "Actually the same" and the PM select.
  const override = async (questionId, verdict) => {
    setSendingId(questionId);
    setError(null);
    // Identity is never sent: the server reads it from the invocation context.
    const outcome = await callResolver('overrideVerdict', { roundId, questionId, verdict });
    if (!outcome.ok) {
      setSendingId(null);
      setError({ questionId, error: outcome.error });
      return;
    }
    try {
      await onRefresh();
    } catch (e) {
      setError({ questionId, error: toDisplayError(e) });
    }
    setSendingId(null);
  };

  return (
    <Stack space="space.200">
      <Heading size="medium">Results</Heading>

      {/* Summary counts (R-CE-2.5). */}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {summaryItems(reveal.summary).map((item) => (
          <Lozenge key={item.verdict} appearance={item.appearance}>
            {item.text}
          </Lozenge>
        ))}
      </Inline>

      {questions.map((q) => {
        const controls = overrideControls(state, q);
        const isSending = sendingId === q.questionId;
        const aiSaid = aiSaidText(q);
        const impactText = impactLabel(q);
        return (
          <Stack key={q.questionId} space="space.100">
            <Heading size="small">{`${q.position}. ${q.text}`}</Heading>

            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={verdictAppearance(q.verdict)}>{verdictLabel(q.verdict)}</Lozenge>
              {impactText ? <Lozenge appearance={impactAppearance(q.impact)}>{impactText}</Lozenge> : null}
              {aiSaid ? <Text>{aiSaid}</Text> : null}
              {isOverridden(q) ? (
                <Inline space="space.050" alignBlock="center">
                  <Text>Overridden by</Text>
                  <User accountId={q.overriddenBy} />
                </Inline>
              ) : null}
            </Inline>

            {q.reason ? <Text>{q.reason}</Text> : null}
            {q.impactReason ? <Text>{q.impactReason}</Text> : null}
            {q.fallback ? (
              <Text>The AI judge could not decide, so this question is marked for a human to review.</Text>
            ) : null}

            {/* Groups side by side; shouldWrap moves them to a new line when narrow. */}
            <Inline space="space.100" alignBlock="start" shouldWrap>
              {(q.groups || []).map((group, index) => (
                <GroupCard key={`${q.questionId}-${index}`} group={group} index={index} />
              ))}
            </Inline>

            {controls.showActuallySame || controls.showPmOverride ? (
              <Inline space="space.200" alignBlock="end" shouldWrap>
                {controls.showActuallySame ? (
                  <LoadingButton
                    isLoading={isSending}
                    isDisabled={sendingId !== null}
                    onClick={() => override(q.questionId, 'AGREED')}
                  >
                    Actually the same
                  </LoadingButton>
                ) : null}
                {controls.showPmOverride ? (
                  <Stack space="space.050">
                    <Label labelFor={`override-${q.questionId}`}>{`Override verdict for question ${q.position}`}</Label>
                    <Select
                      inputId={`override-${q.questionId}`}
                      options={OVERRIDE_OPTIONS}
                      placeholder="Override"
                      isDisabled={sendingId !== null}
                      onChange={(option) => option && override(q.questionId, option.value)}
                    />
                  </Stack>
                ) : null}
              </Inline>
            ) : null}

            {error && error.questionId === q.questionId ? (
              <ErrorPanel error={error.error} title="Could not change the verdict" />
            ) : null}
          </Stack>
        );
      })}

      {resolveSlot}
    </Stack>
  );
};

export default RevealView;
