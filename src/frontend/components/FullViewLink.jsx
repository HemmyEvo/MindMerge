import React, { useState } from 'react';
import { Button, Stack, useProductContext } from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { openFullView, readKeysFromContext, shouldShowFullViewLink } from '../fullViewHelpers';

/**
 * "Open full view" button for the issue panel (R-CE-2.8).
 * It is only a shortcut: every action stays in the panel (R-CE-2.10).
 *
 * Props:
 *   roundStatus {string} The round's status. The button shows only for
 *                        REVEALED, RESOLVING and DONE.
 */
const FullViewLink = ({ roundStatus }) => {
  const context = useProductContext();
  const [error, setError] = useState(null);
  const { projectKey, issueKey } = readKeysFromContext(context);

  // Hide the button when the status or the context keys do not allow a link.
  if (!shouldShowFullViewLink(roundStatus, projectKey, issueKey)) return null;

  const onClick = async () => {
    setError(null);
    const outcome = await openFullView(projectKey, issueKey);
    if (!outcome.ok) setError(outcome.error || new Error('Could not open the full view.'));
  };

  return (
    <Stack space="space.100">
      <Button onClick={onClick}>Open full view</Button>
      {error ? <ErrorPanel error={error} title="Could not open the full view" /> : null}
    </Stack>
  );
};

export default FullViewLink;
