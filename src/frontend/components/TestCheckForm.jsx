import React, { useState } from 'react';
import {
  Box,
  Button,
  ErrorMessage,
  Heading,
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  TextArea,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import { MAX_TESTS, emptyTest, toPayload, validateTests } from '../testCheckHelpers';

/**
 * "Test check" form (R-TB-1.1). QA adds one or more tests and submits them.
 * The server stores the report and queues the AI match in the background, so
 * submitting returns quickly with a status (PENDING or WAITING_FOR_EXAMPLES).
 *
 * Props:
 *   hasExamples {boolean}  False when the story has no approved examples yet.
 *                          The report is still accepted but waits for approval.
 *   onSubmitted {function} Called with the resolver result after a successful
 *                          submit, so the parent can refresh the result view.
 *
 * Identity and the issue key are never sent: the server reads both from the
 * Forge invocation context.
 */
const TestCheckForm = ({ hasExamples = true, onSubmitted }) => {
  const [tests, setTests] = useState(() => [emptyTest()]);
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const validation = validateTests(tests);

  const updateRow = (rowKey, field, value) => {
    setTests((rows) => rows.map((row) => (row.rowKey === rowKey ? { ...row, [field]: value } : row)));
  };

  const addRow = () => setTests((rows) => [...rows, emptyTest()]);

  // Keep at least one row so the form never collapses to nothing.
  const removeRow = (rowKey) => {
    setTests((rows) => {
      const left = rows.filter((row) => row.rowKey !== rowKey);
      return left.length > 0 ? left : [emptyTest()];
    });
  };

  const submit = async () => {
    setShowErrors(true);
    setNotice(null);
    if (!validation.valid) return;
    setIsSaving(true);
    setError(null);
    const outcome = await callResolver('reportTests', { tests: toPayload(tests) });
    setIsSaving(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    // Start a fresh form and tell the user what happens next.
    setTests([emptyTest()]);
    setShowErrors(false);
    const result = outcome.result || {};
    setNotice(
      result.warning
        || 'Tests submitted. Mindmerge is checking them against the agreed examples.'
    );
    if (typeof onSubmitted === 'function') onSubmitted(result);
  };

  return (
    <Stack space="space.150">
      <Heading size="small">Test check</Heading>

      {hasExamples ? null : (
        <SectionMessage appearance="information" title="No approved examples yet">
          <Text>
            You can report your tests now. The report will wait until the examples are approved,
            then Mindmerge will check it.
          </Text>
        </SectionMessage>
      )}

      {tests.map((test, index) => {
        const rowErrors = (showErrors && validation.rowErrors[index]) || {};
        const key = test.rowKey;
        return (
          <Box key={key}>
            <Stack space="space.100">
              <Text weight="bold">{`Test ${index + 1}`}</Text>

              <Label labelFor={`${key}-name`}>Name</Label>
              <Textfield
                id={`${key}-name`}
                value={test.name}
                isDisabled={isSaving}
                onChange={(e) => updateRow(key, 'name', e.target.value)}
              />
              {rowErrors.name ? <ErrorMessage>{rowErrors.name}</ErrorMessage> : null}

              <Label labelFor={`${key}-description`}>Description</Label>
              <TextArea
                id={`${key}-description`}
                value={test.description}
                isDisabled={isSaving}
                onChange={(e) => updateRow(key, 'description', e.target.value)}
              />
              {rowErrors.description ? <ErrorMessage>{rowErrors.description}</ErrorMessage> : null}

              <Label labelFor={`${key}-steps`}>Steps (optional)</Label>
              <TextArea
                id={`${key}-steps`}
                value={test.steps}
                isDisabled={isSaving}
                onChange={(e) => updateRow(key, 'steps', e.target.value)}
              />
              {rowErrors.steps ? <ErrorMessage>{rowErrors.steps}</ErrorMessage> : null}

              <Label labelFor={`${key}-expected`}>Expected result (optional)</Label>
              <TextArea
                id={`${key}-expected`}
                value={test.expected}
                isDisabled={isSaving}
                onChange={(e) => updateRow(key, 'expected', e.target.value)}
              />
              {rowErrors.expected ? <ErrorMessage>{rowErrors.expected}</ErrorMessage> : null}

              <Inline>
                <Button isDisabled={isSaving} onClick={() => removeRow(key)}>
                  Remove
                </Button>
              </Inline>
            </Stack>
          </Box>
        );
      })}

      {showErrors && validation.formError ? <ErrorMessage>{validation.formError}</ErrorMessage> : null}
      <HelperMessage>{`${tests.length} of ${MAX_TESTS} tests`}</HelperMessage>

      {error ? <ErrorPanel error={error} title="Could not submit the tests" /> : null}
      {notice ? (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.100">
        <Button isDisabled={isSaving || tests.length >= MAX_TESTS} onClick={addRow}>
          Add test
        </Button>
        <LoadingButton appearance="primary" isLoading={isSaving} onClick={submit}>
          Submit
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export default TestCheckForm;
