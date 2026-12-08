import React from 'react';
import { Box, Heading, Inline, List, ListItem, Lozenge, Stack, Strong, Tag, TagGroup, Text, xcss } from '@forge/react';
import { originDisplay, sortByPosition, toSourceTags } from '../questionReviewHelpers';
import { CUSTOM_ANSWER_LABEL, questionOptions } from '../answerFormHelpers';

// Light border so each question reads as its own card.
const cardStyles = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
});

/**
 * PM review list for generated questions (R-QW-3.1, R-QW-3.12).
 *
 * Shown only to the PM while the round is DRAFT (index.jsx decides that with
 * `shouldShowReview`). Players never see this view, and no answers are
 * involved: it only renders question data.
 *
 * Props contract:
 *   state          {object}  getRoundState result. Uses `state.questions[]`
 *                            ({ id, position, text, why_asked, source_refs,
 *                            origin: 'AI'|'CHECKLIST'|'PM', edited_by_pm }).
 *   onRefresh      {function} Reloads the round state (used by later tasks).
 *
 *   Placeholders for later tasks. Each slot is optional and renders nothing
 *   until its task fills it in:
 *   topNotice      {node}    Task 4.3: fallback notice for checklist questions.
 *   renderQuestionActions {function(question)->node}
 *                            Task 4.2: per-question edit / remove controls.
 *   addQuestionSlot {node}   Task 4.2: "Add question" control.
 *   regenerateSlot {node}    Task 4.2: "Regenerate" control.
 *   inviteSlot     {node}    Task 4.4: PlayerInvite (UserPicker, role, time limit).
 *   approveSlot    {node}    Task 4.6: Approve button and validation messages.
 *
 * Only @forge/react components are used (no div/span/Table).
 */
const QuestionReview = ({
  state,
  // eslint-disable-next-line no-unused-vars
  onRefresh,
  topNotice = null,
  renderQuestionActions = null,
  addQuestionSlot = null,
  regenerateSlot = null,
  inviteSlot = null,
  approveSlot = null,
}) => {
  const questions = sortByPosition(state && state.questions);

  return (
    <Stack space="space.200">
      <Heading size="medium">Review questions</Heading>
      <Text>
        Check the questions before the team sees them. Players answer privately, and answers stay
        hidden until the reveal.
      </Text>

      {topNotice}

      <Stack space="space.200">
        {questions.map((q, index) => {
          const origin = originDisplay(q.origin);
          const tags = toSourceTags(q.source_refs);
          // A visible number plus the text keeps the list readable by screen readers.
          const number = q.position || index + 1;

          return (
            <Box key={q.id} padding="space.150" xcss={cardStyles}>
              <Stack space="space.100">
                <Inline space="space.100" alignBlock="center">
                  <Heading size="small">{`Question ${number}`}</Heading>
                  <Lozenge appearance={origin.appearance}>{origin.label}</Lozenge>
                  {q.edited_by_pm ? <Lozenge appearance="moved">Edited by PM</Lozenge> : null}
                </Inline>

                <Text>{q.text}</Text>

                {q.why_asked ? (
                  <Text>
                    <Strong>Why we ask:</Strong> {q.why_asked}
                  </Text>
                ) : null}

                {/* The suggested answers players will pick from. Players also
                    get a "Write your own answer" choice. */}
                {questionOptions(q).length > 0 ? (
                  <Stack space="space.050">
                    <Strong>Suggested answers:</Strong>
                    <List type="ordered">
                      {questionOptions(q).map((option) => (
                        <ListItem key={option}>{option}</ListItem>
                      ))}
                      <ListItem>{`${CUSTOM_ANSWER_LABEL} (free text)`}</ListItem>
                    </List>
                  </Stack>
                ) : null}

                {tags.length > 0 ? (
                  <Inline space="space.100" alignBlock="center">
                    <Text>Sources:</Text>
                    <TagGroup>
                      {tags.map((tag) => (
                        <Tag key={tag.text} text={tag.text} href={tag.href} />
                      ))}
                    </TagGroup>
                  </Inline>
                ) : (
                  <Text>No sources recorded.</Text>
                )}

                {renderQuestionActions ? renderQuestionActions(q) : null}
              </Stack>
            </Box>
          );
        })}
      </Stack>

      {addQuestionSlot}
      {regenerateSlot}
      {inviteSlot}
      {approveSlot}
    </Stack>
  );
};

export default QuestionReview;
