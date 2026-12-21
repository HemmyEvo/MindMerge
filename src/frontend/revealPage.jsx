import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import ErrorPanel from './components/ErrorPanel';
import RevealView from './views/RevealView';
import ResolvingScreen from './views/ResolvingScreen';
import AgreedExamplesView from './views/AgreedExamplesView';
import DoneScreen from './views/DoneScreen';
import ResolveControl from './components/ResolveControl';
import ApproveExamplesControl from './components/ApproveExamplesControl';
import { callResolver } from './callResolver';
import { useRoundState } from './useRoundState';
import { pickIssueKey, pickRevealPageView, statusLabel } from './revealPageHelpers';

/**
 * Full-page reveal view (R-CE-2.7 to 2.10), a `jira:projectPage` UI Kit module.
 *
 * Why a separate page: the issue panel is narrow. This page gives the same
 * reveal content the full page width (UI Kit `Stack`/`Inline` use all the
 * space the page offers; no Custom UI is needed).
 *
 * Security (R-CE-2.9): the page calls the SAME resolvers as the issue panel.
 * The server reads who you are from the signed invocation context and checks
 * that you are the PM or an invited player. The `?issue=` value in the URL is
 * only a lookup hint: editing it can never show a round you are not part of,
 * and blindness (R-CE-2.1) is enforced on the server, not here.
 */

/**
 * View switch, mirroring `pickView` in the issue panel.
 *
 * RESOLVING shows the resolution tabs (task 5.6) and DONE the agreed examples
 * tabs (task 7.2). Because getRoundState by issue key reports a DONE round as
 * "no round", NO_ROUND also tries to show the saved examples.
 */
const renderRoundView = (data, reload, issueKey) => {
  switch (pickRevealPageView(data)) {
    case 'REVEAL':
      return <RevealView state={data} onRefresh={reload} resolveSlot={<ResolveControl state={data} onRefresh={reload} />} />;
    case 'RESOLUTION':
      // Task 5.6: Resolution tab + Results tab (the reveal view stays reachable).
      return (
        <ResolvingScreen
          state={data}
          onRefresh={reload}
          approveSlot={({ examples }) => (
            <ApproveExamplesControl state={data} examples={examples} onRefresh={reload} />
          )}
        />
      );
    case 'AGREED':
      return <DoneScreen state={data} onRefresh={reload} issueKey={issueKey} />;
    case 'NOT_REVEALED':
      return (
        <SectionMessage appearance="information" title="Answers are not revealed yet">
          <Text>
            This alignment is still in progress. Answers stay private until the reveal. Use the MindMerge panel on the
            issue to take part.
          </Text>
        </SectionMessage>
      );
    case 'NO_ROUND':
    default:
      // A DONE round also lands here (getRoundState by issue key reports it as
      // "no round"), so show the saved examples if there are any (R-CE-6.1).
      return (
        <AgreedExamplesView
          issueKey={issueKey}
          whenNotFound={
            <SectionMessage appearance="information" title="No active alignment">
              <Text>There is no active MindMerge alignment for this issue. A PM can start one from the issue panel.</Text>
            </SectionMessage>
          }
        />
      );
  }
};

/** Detail screen for one issue: loads the round and picks a view for its status. */
const RoundDetail = ({ issueKey, onBack }) => {
  // Passing the key makes the hook send `{ issueKey }` (a project page has no
  // context issue). Everything else about the hook is unchanged.
  const { status, data, error, reload, retry } = useRoundState(issueKey);

  let body;
  if (status === 'loading') {
    body = <Spinner label="Loading MindMerge" />;
  } else if (status === 'error') {
    // ErrorPanel maps FORBIDDEN to the friendly "You are not part of this round."
    body = <ErrorPanel error={error} title="MindMerge could not open this alignment" onRetry={retry} />;
  } else {
    body = renderRoundView(data, reload, issueKey);
  }

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center">
        <Heading size="large">{`MindMerge: ${issueKey}`}</Heading>
        <Button onClick={onBack}>All my alignments</Button>
      </Inline>
      {body}
    </Stack>
  );
};

/**
 * Fallback list: the caller's own rounds in this project (summaries only).
 * Used when the URL carries no usable `?issue=`. The server returns only
 * rounds where the caller is the PM or an invited player.
 */
const RoundList = ({ projectKey, onSelect }) => {
  const [list, setList] = useState({ status: 'loading', rounds: [], error: null });

  const load = async () => {
    setList({ status: 'loading', rounds: [], error: null });
    // The server prefers the project from the signed context; this is a hint.
    const outcome = await callResolver('listMyRounds', projectKey ? { projectKey } : {});
    if (outcome.ok) {
      setList({ status: 'data', rounds: outcome.result.rounds || [], error: null });
    } else {
      setList({ status: 'error', rounds: [], error: outcome.error });
    }
  };

  useEffect(() => {
    load();
    // Load once per project key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectKey]);

  if (list.status === 'loading') return <Spinner label="Loading your alignments" />;
  if (list.status === 'error') {
    return <ErrorPanel error={list.error} title="Could not load your alignments" onRetry={load} />;
  }

  return (
    <Stack space="space.200">
      <Heading size="large">MindMerge alignments</Heading>
      {list.rounds.length === 0 ? (
        <SectionMessage appearance="information" title="No alignments to show">
          <Text>You are not part of any active alignment in this project yet.</Text>
        </SectionMessage>
      ) : (
        <Stack space="space.100">
          {list.rounds.map((round) => (
            <Inline key={round.issueKey} space="space.200" alignBlock="center">
              {/* Re-rendering with the chosen key is simpler than router.navigate and needs no page reload. */}
              <Button onClick={() => onSelect(round.issueKey)}>{round.issueKey}</Button>
              <Lozenge>{statusLabel(round.status)}</Lozenge>
            </Inline>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

const RevealPage = () => {
  const context = useProductContext();
  // Backup source for the URL query string: view.createHistory(). 'pending'
  // until it answers (or fails), so we never flash the list before checking it.
  const [historySearch, setHistorySearch] = useState('pending');
  // The user's own choice. null = no choice yet (follow the URL hint),
  // '' = "show the list" (after "All my alignments"), otherwise a picked issue key.
  const [pickedKey, setPickedKey] = useState(null);

  useEffect(() => {
    let cancelled = false;
    view
      .createHistory()
      .then((history) => {
        if (!cancelled) setHistorySearch((history && history.location && history.location.search) || '');
      })
      .catch(() => {
        if (!cancelled) setHistorySearch(''); // The backup is optional.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The product context arrives asynchronously.
  if (!context) return <Spinner label="Loading Symmetry" />;

  const extension = context.extension || {};
  const projectKey = extension.project ? extension.project.key : undefined;

  // Primary: `location` from the extension context. Backup: history search.
  const urlKey = pickIssueKey({
    location: extension.location,
    search: historySearch === 'pending' ? '' : historySearch,
  });
  // If the primary source found nothing, wait for the backup before listing.
  if (pickedKey === null && !urlKey && historySearch === 'pending') return <Spinner label="Loading Symmetry" />;

  const issueKey = pickedKey !== null ? pickedKey : urlKey;
  if (issueKey) {
    return <RoundDetail issueKey={issueKey} onBack={() => setPickedKey('')} />;
  }
  return <RoundList projectKey={projectKey} onSelect={setPickedKey} />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <RevealPage />
  </React.StrictMode>
);
