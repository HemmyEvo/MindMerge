import React from 'react';
import { SectionMessage, Text } from '@forge/react';
import { shouldShowFallbackNotice } from '../questionReviewHelpers';

/**
 * Tells the PM that AI generation was unavailable and the questions came
 * from the built-in checklist (R-QW-3.5). A 'warning' SectionMessage is
 * used because the PM should look at the questions more carefully, but
 * nothing is broken. SectionMessage is rendered by Jira with an icon and
 * title, so the meaning is not conveyed by color alone.
 *
 * Props:
 *   questions {Array} The current question set. Renders nothing when no
 *                     question has origin CHECKLIST.
 */
const FallbackNotice = ({ questions }) => {
  if (!shouldShowFallbackNotice(questions)) return null;
  return (
    <SectionMessage appearance="warning" title="AI question generation was unavailable">
      <Text>
        These questions come from a standard checklist, not from AI. Review and edit them, or use
        regenerate to try AI again.
      </Text>
    </SectionMessage>
  );
};

export default FallbackNotice;
