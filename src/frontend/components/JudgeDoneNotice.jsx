import React from 'react';
import { SectionMessage, Text } from '@forge/react';
import { judgeDoneMessage } from '../judgeDoneHelpers';

/**
 * Tells the viewer that a finished Judge round saved nothing to Jira.
 * Renders nothing for a LIVE round, so it is safe to show unconditionally.
 *
 * Props:
 *   round {object} `state.round` from the round state resolver.
 */
const JudgeDoneNotice = ({ round }) => {
  const message = judgeDoneMessage(round);
  if (!message) return null;
  return (
    <SectionMessage appearance="success" title="Sandbox alignment complete">
      <Text>{message}</Text>
    </SectionMessage>
  );
};

export default JudgeDoneNotice;
