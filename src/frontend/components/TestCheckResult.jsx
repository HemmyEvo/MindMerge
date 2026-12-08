import React, { useState } from 'react';
import {
  Button,
  DynamicTable,
  Heading,
  Inline,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import ErrorPanel from './ErrorPanel';
import { callResolver } from '../callResolver';
import {
  EXAMPLE_OVERRIDE_LABELS,
  buildTestCheckStatusSummary,
  labelAppearance,
  orderExamplesForDisplay,
} from '../testCheckHelpers';

const HEAD = {
  cells: [
    { key: 'example', content: 'Example' },
    { key: 'label', content: 'Label' },
    { key: 'tests', content: 'Matched tests' },
    { key: 'reason', content: 'Reason' },
    { key: 'override', content: 'Override' },
  ],
};

const OVERRIDE_OPTIONS = EXAMPLE_OVERRIDE_LABELS.map((label) => ({ label, value: label }));

/**
 * Shows one test check result (R-TB-3.1, R-TB-3.2).
 *
 * Props:
 *   result    {object|null} The `getTestCheck` resolver result (the
 *                           testCheckService.getResult shape), or null when no
 *                           check exists yet (renders nothing).
 *   onRefresh {function}    Reloads the result. Used by "Refresh" while the
 *                           check is PENDING and after an override.
 *
 * The AI work runs in a background queue, so a PENDING check has no rows yet
 * and the user refreshes by hand.
 */
const TestCheckResult = ({ result, agreed = null, onRefresh }) => {
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState(null);

  const summary = buildTestCheckStatusSummary({ agreed, check: result });
  const statusBar = (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={summary.agreement.appearance}>
        {`Agreement: ${summary.agreement.label}${summary.agreement.version ? ` v${summary.agreement.version}` : ''}`}
      </Lozenge>
      <Lozenge appearance={summary.reportedTests.appearance}>
        {`Reported tests: ${summary.reportedTests.label}`}
      </Lozenge>
      <Lozenge appearance={summary.code.appearance}>
        {`Code: ${summary.code.label}`}
      </Lozenge>
    </Inline>
  );

  if (!result) {
    return (
      <Stack space="space.100">
        {statusBar}
      </Stack>
    );
  }

  const refresh = () => {
    if (typeof onRefresh === 'function') onRefresh();
  };

  // The override is checked again on the server (edit permission), so a
  // failure is simply shown and the table keeps the old label.
  const override = async (exampleId, label) => {
    setSavingId(exampleId);
    setError(null);
    const outcome = await callResolver('overrideTestLabel', {
      testCheckId: result.testCheckId,
      targetType: 'EXAMPLE',
      targetId: exampleId,
      label,
    });
    setSavingId(null);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    refresh();
  };

  if (result.status === 'WAITING_FOR_EXAMPLES') {
    return (
      <Stack space="space.100">
        {statusBar}
        <SectionMessage appearance="information" title="Waiting for approved examples">
          <Text>
            {result.warning
              || 'Your tests are saved. They will be checked once a PM approves the examples for this story.'}
          </Text>
        </SectionMessage>
      </Stack>
    );
  }

  if (result.status === 'STALE_REPORT') {
    return (
      <Stack space="space.100">
        {statusBar}
        <SectionMessage appearance="warning" title="Tests checked against an older version of agreed examples">
          <Text>
            {result.warning
              || 'Agreed examples changed since these tests were checked. Read the current examples and report tests again.'}
          </Text>
        </SectionMessage>
      </Stack>
    );
  }

  if (result.status === 'PENDING') {
    return (
      <Stack space="space.100">
        {statusBar}
        <Heading size="small">Test check results</Heading>
        <Spinner label="Checking your tests against the agreed examples" />
        <Text>Mindmerge is checking your tests. This usually takes a short while.</Text>
        <Inline>
          <Button onClick={refresh}>Refresh</Button>
        </Inline>
      </Stack>
    );
  }

  if (result.status === 'FAILED') {
    return (
      <Stack space="space.100">
        {statusBar}
        <SectionMessage appearance="error" title="The test check did not finish">
          <Text>Submit your tests again to retry.</Text>
        </SectionMessage>
      </Stack>
    );
  }

  if (result.status !== 'COMPLETE') return null;

  const examples = orderExamplesForDisplay(result.examples);
  const unmatched = Array.isArray(result.unmatched) ? result.unmatched : [];

  const rows = examples.map((e) => ({
    key: e.exampleId,
    cells: [
      {
        key: `${e.exampleId}-example`,
        content: `Given ${e.given || ''}, when ${e.when || ''}, then ${e.then || ''}`,
      },
      {
        key: `${e.exampleId}-label`,
        content: <Lozenge appearance={labelAppearance(e.label)}>{e.label}</Lozenge>,
      },
      { key: `${e.exampleId}-tests`, content: (e.testIds || []).join(', ') || 'None' },
      { key: `${e.exampleId}-reason`, content: e.reason || '' },
      {
        key: `${e.exampleId}-override`,
        content: (
          <Select
            inputId={`override-${e.exampleId}`}
            options={OVERRIDE_OPTIONS}
            placeholder={e.overriddenBy ? 'Changed by a person' : 'Override'}
            isDisabled={savingId !== null}
            onChange={(option) => option && override(e.exampleId, option.value)}
          />
        ),
      },
    ],
  }));

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="small">Test check results</Heading>
        {Number.isInteger(result.exampleVersion) ? (
          <Lozenge appearance="inprogress">{`Agreed examples v${result.exampleVersion}`}</Lozenge>
        ) : null}
      </Inline>
      {statusBar}
      {result.fallback ? (
        <SectionMessage appearance="warning" title="AI matching was unavailable">
          <Text>
            These results come from a simple fallback, not from AI. Review each label and override
            it where needed.
          </Text>
        </SectionMessage>
      ) : null}
      <DynamicTable caption="Test check results per agreed example" head={HEAD} rows={rows} />
      {error ? <ErrorPanel error={error} title="Could not change the label" /> : null}
      {unmatched.length > 0 ? (
        <Stack space="space.050">
          <Heading size="xsmall">Unmatched tests</Heading>
          <List>
            {unmatched.map((u) => (
              <ListItem key={u.testId}>{u.testId}</ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
    </Stack>
  );
};

export default TestCheckResult;
