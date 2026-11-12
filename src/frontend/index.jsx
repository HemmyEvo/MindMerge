import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, { SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { useRoundState } from './useRoundState';
import ErrorPanel from './components/ErrorPanel';
import { pickView } from './pickView';
import StartRound from './views/StartRound';
import RiskSummary from './views/RiskSummary';
import GeneratingView from './views/GeneratingView';
import AnswerForm from './views/AnswerForm';
import WaitingView from './views/WaitingView';
import DevToolsPanel from './views/DevToolsPanel';

/**
 * "No round yet" screen. It lives in its own component because hooks (like
 * useEffect) cannot be called conditionally inside `App`'s switch.
 *
 * `getRoundState` carries no risk when no round exists, so we fetch it with
 * the lightweight `getRiskPreview` resolver. The start button does not wait
 * for the preview; if the preview fails the risk block is simply hidden.
 */
const StartScreen = ({ state, onStarted }) => {
  const [risk, setRisk] = useState(null);

  useEffect(() => {
    let cancelled = false;
    invoke('getRiskPreview', {})
      .then((result) => {
        if (!cancelled && result && !result.error) setRisk(result.risk || null);
      })
      .catch(() => {}); // The preview is optional; ignore failures.
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Stack space="space.200">
      <RiskSummary risk={risk} />
      <StartRound state={state} onStarted={onStarted} />
    </Stack>
  );
};

/**
 * Issue panel entry point (UI Kit).
 *
 * This file only decides WHICH view to show. `pickView` (pure, unit tested)
 * names the view, and each view owns its own layout. Only @forge/react
 * components are allowed in UI Kit: no div/span/strong, and `DynamicTable`
 * instead of `Table`.
 */
const App = () => {
  const { status, data, error, reload, retry } = useRoundState();

  // 1. First load: show a spinner.
  if (status === 'loading') {
    return <Spinner label="Loading Symmetry" />;
  }

  // 2. The resolver failed, the network dropped, or the load timed out:
  //    explain and offer "Try again" (never an endless spinner, R-RE-5.6).
  if (status === 'error') {
    return <ErrorPanel error={error} title="Symmetry could not load" onRetry={retry} />;
  }

  // 3. We have data: route to the right view. Dev tools (server-decided via
  //    `data.devTools`) are added below it only for DRAFT / OPEN rounds.
  const showDevTools =
    data && data.devTools === true && data.round && ['DRAFT', 'OPEN'].includes(data.round.status);
  if (showDevTools) {
    return (
      <Stack space="space.200">
        {renderView(data, reload)}
        <DevToolsPanel state={data} onRefresh={reload} />
      </Stack>
    );
  }
  return renderView(data, reload);
};

/** Picks the view for the current state (see pickView). */
const renderView = (data, reload) => {
  switch (pickView(data)) {
    case 'START':
      return <StartScreen state={data} onStarted={reload} />;
    case 'GENERATING':
      return <GeneratingView state={data} onRefresh={reload} />;
    case 'ANSWER':
      return <AnswerForm state={data} onRefresh={reload} />;
    case 'WAITING':
      return <WaitingView state={data} onRefresh={reload} />;
    default:
      // REVEALED / RESOLVING / DONE are built in the next spec.
      return (
        <SectionMessage appearance="information" title="Results coming soon">
          <Text>The reveal and resolution screens are not built yet.</Text>
        </SectionMessage>
      );
  }
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
