import React, { useEffect, useState } from 'react';
import { DynamicTable, EmptyState, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, User } from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { callResolver } from '../callResolver';
import { SANDBOX_DETAIL, SANDBOX_NOTICE } from '../approveExamplesHelpers';
import { READ_ONLY_NOTE, buildViewModel, needsFetch } from '../agreedExamplesHelpers';

/** Column definitions. Keys must be unique. */
const HEAD = {
  cells: [
    { key: 'question', content: 'Question' },
    { key: 'given', content: 'Given' },
    { key: 'when', content: 'When' },
    { key: 'then', content: 'Then' },
  ],
};

/**
 * Read-only list of the approved Given / When / Then examples (R-CE-6.1).
 *
 * Data source (decided by `buildViewModel`):
 *  - JUDGE rounds: `state.examples` from getRoundState (app storage). The
 *    Jira issue property is never written for sandbox rounds.
 *  - LIVE rounds: the `getAgreedExamples` resolver, which reads the issue
 *    property with asUser(). Pass the result as `agreed`, or leave it out and
 *    this view fetches it itself.
 *
 * Props:
 *  - state: optional getRoundState result (question text, JUDGE data).
 *  - agreed: optional getAgreedExamples result.
 *  - issueKey: optional; only a lookup hint for the project page (the issue
 *    panel resolves the key on the server from the signed context).
 *  - whenNotFound: what to render when nothing is saved. Leave it out for an
 *    EmptyState; pass `null` (or a node) to render that instead.
 */
const AgreedExamplesView = ({ state = null, agreed = null, issueKey, whenNotFound }) => {
  const [loaded, setLoaded] = useState(null); // { ok, result|error } once fetched
  const fetchNeeded = needsFetch({ state, agreed });

  const load = async () => {
    setLoaded(null);
    setLoaded(await callResolver('getAgreedExamples', issueKey ? { issueKey } : {}));
  };

  useEffect(() => {
    if (fetchNeeded) load();
    // Fetch once per issue key; the data is read-only and changes only on approval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchNeeded, issueKey]);

  let data = agreed;
  if (fetchNeeded) {
    if (!loaded) return <Spinner label="Loading agreed examples" />;
    if (!loaded.ok) {
      // When embedded (whenNotFound given) a failed read must not break the screen.
      if (whenNotFound !== undefined) return null;
      return <ErrorPanel error={loaded.error} title="Could not load the agreed examples" onRetry={load} />;
    }
    data = loaded.result;
  }

  const vm = buildViewModel({ state, agreed: data });

  if (vm.kind === 'WARNING') {
    return (
      <SectionMessage appearance="warning" title="Agreed examples cannot be shown">
        <Text>{vm.warning}</Text>
      </SectionMessage>
    );
  }

  if (vm.kind === 'EMPTY') {
    if (whenNotFound !== undefined) return whenNotFound;
    return (
      <EmptyState
        header="No agreed examples yet"
        description="When a PM approves examples for this story, they appear here."
      />
    );
  }

  const rows = vm.rows.map((r) => ({
    key: r.id,
    cells: [
      { key: `${r.id}-question`, content: r.question },
      { key: `${r.id}-given`, content: r.given },
      { key: `${r.id}-when`, content: r.when },
      { key: `${r.id}-then`, content: r.then },
    ],
  }));

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="medium">Agreed examples</Heading>
        <Lozenge appearance="inprogress">{`v${vm.version || 1}`}</Lozenge>
      </Inline>
      {vm.sandbox ? (
        <SectionMessage appearance="information" title={SANDBOX_NOTICE}>
          <Text>{SANDBOX_DETAIL}.</Text>
        </SectionMessage>
      ) : null}
      {vm.approvedBy ? (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>Approved by</Text>
          <User accountId={vm.approvedBy} />
          {vm.approvedAt ? <Text>{`on ${vm.approvedAt}`}</Text> : null}
        </Inline>
      ) : null}
      <DynamicTable caption="Agreed Given, When, Then examples" head={HEAD} rows={rows} />
      {!vm.sandbox ? <Text>{READ_ONLY_NOTE}</Text> : null}
      {vm.supersedes ? <Text>These examples replace the ones from an earlier alignment.</Text> : null}
    </Stack>
  );
};

export default AgreedExamplesView;
