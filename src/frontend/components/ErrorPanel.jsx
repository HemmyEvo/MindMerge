import React from 'react';
import { Button, List, ListItem, SectionMessage, Stack, Text } from '@forge/react';
import { toDisplayError } from '../errorHelpers';

/**
 * The one error presentation used by every view (R-RE-5.6).
 * Named ErrorPanel so it does not clash with the `ErrorMessage` export
 * of @forge/react.
 *
 * Props:
 *   error       {any}      Anything `toDisplayError` accepts (response, Error, ...).
 *   onRetry     {function} Optional. The "Try again" button shows only when the
 *                          error is retryable AND this is provided.
 *   isRetrying  {boolean}  Disables the button while the retry runs.
 *   title       {string}   Optional heading override.
 */
const ErrorPanel = ({ error, onRetry, isRetrying = false, title }) => {
  if (!error) return null;
  const display = toDisplayError(error);
  const showRetry = display.retryable && typeof onRetry === 'function';

  return (
    <Stack space="space.100">
      <SectionMessage appearance="error" title={title || display.title}>
        <Text>{display.message}</Text>
        {/* INVALID_INPUT can carry a list of reasons (e.g. approval checks). */}
        {display.details.length > 0 ? (
          <List type="unordered">
            {display.details.map((detail) => (
              <ListItem key={detail}>{detail}</ListItem>
            ))}
          </List>
        ) : null}
      </SectionMessage>
      {showRetry ? (
        <Button isDisabled={isRetrying} onClick={onRetry}>
          {isRetrying ? 'Trying again...' : 'Try again'}
        </Button>
      ) : null}
    </Stack>
  );
};

export default ErrorPanel;
