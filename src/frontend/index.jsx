import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import BugCheckView from './views/BugCheckView';
import { isBugIssueType } from './bugCheckHelpers';
import JudgeEntry from './components/JudgeEntry';
import JudgeBanner from './components/JudgeBanner';
import JudgeDoneNotice from './components/JudgeDoneNotice';
import JudgeAnswerForm from './views/JudgeAnswerForm';
import { useRoundState } from './useRoundState';
import ErrorPanel from './components/ErrorPanel';
import { pickView } from './pickView';
import { shouldShowReview } from './questionReviewHelpers';
import QuestionReview from './views/QuestionReview';
import FallbackNotice from './components/FallbackNotice';
import QuestionActions from './components/QuestionActions';
import AddQuestionForm from './components/AddQuestionForm';
import RegenerateControl from './components/RegenerateControl';
import PlayerInvite from './components/PlayerInvite';
import ApproveControl from './components/ApproveControl';
import ApproveExamplesControl from './components/ApproveExamplesControl';
import { DEFAULT_TIME_LIMIT_MINUTES } from './constants';
import StartRound from './views/StartRound';
import RiskSummary from './views/RiskSummary';
import GeneratingView from './views/GeneratingView';
import AnswerForm from './views/AnswerForm';
import WaitingView from './views/WaitingView';
import DevToolsPanel from './views/DevToolsPanel';
import RevealView from './views/RevealView';
import ResolvingScreen from './views/ResolvingScreen';
import FullViewLink from './components/FullViewLink';
import ResolveControl from './components/ResolveControl';
import AgreedExamplesView from './views/AgreedExamplesView';
import DoneScreen from './views/DoneScreen';
import TestCheckSection from './components/TestCheckSection';
import StaleStoryBanner from './components/StaleStoryBanner';

/**
 * "No round yet" screen. It lives in its own component because hooks (like
 * useEffect) cannot be called conditionally inside `App`'s switch.
 *
 * `getRoundState` carries no risk when no round exists, so we fetch it with
 * the lightweight `getRiskPreview` resolver. The start button does not wait
 * for the preview; if the preview fails the risk block is simply hidden.
 */
const StartScreen = ({ state, onStarted, onTryJudge }) => {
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
      {/* getRoundState treats a DONE round as "no active round", so the
          approved examples are read from the issue property here instead
          (R-CE-6.1). `whenNotFound={null}` renders nothing when none exist.
          A PM can still start a new round; the next approval supersedes. */}
      <AgreedExamplesView whenNotFound={null} />
      {/* Test check (R-TB-1.1, R-TB-3.1): real issues only, never the sandbox. */}
      <TestCheckSection />
      <RiskSummary risk={risk} />
      <StartRound state={state} onStarted={onStarted} />
      {/* Judge Mode sandbox: never touches this issue (R-JM-1.1). */}
      {onTryJudge ? <JudgeEntry onStarted={onTryJudge} /> : null}
    </Stack>
  );
};

/**
 * Judge Mode screen (sandbox round, R-JM-1.1, R-JM-1.6).
 *
 * It loads through `getJudgeRoundState` with NO issue key, so the panel's real
 * issue is never passed to a Judge resolver. The normal views are reused;
 * only the answer view is swapped for the quick-pick form.
 */
const JudgeScreen = ({ onExit }) => {
  const { status, data, error, reload, retry } = useRoundState(undefined, { judge: true });

  const backButton = <Button onClick={onExit}>Back to the story</Button>;

  if (status === 'loading') {
    return <Spinner label="Loading MindMerge Challenge" />;
  }
  if (status === 'error') {
    return (
      <Stack space="space.100">
        <ErrorPanel error={error} title="MindMerge Challenge could not load" onRetry={retry} />
        {backButton}
      </Stack>
    );
  }

  // No sandbox round yet (or it was removed): offer to start one.
  if (!data || !data.round) {
    return (
      <Stack space="space.200">
        <JudgeEntry onStarted={reload} />
        {backButton}
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      <JudgeBanner onRefresh={reload} />
      {data.round.status === 'DONE' ? <JudgeDoneNotice round={data.round} /> : null}
      {renderView(data, reload, { judge: true })}
      {backButton}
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
  // Local switch to the sandbox. Judge Mode state lives in its own screen.
  const [inJudge, setInJudge] = useState(false);

  if (inJudge) {
    return <JudgeScreen onExit={() => setInJudge(false)} />;
  }

  // 1. First load: show a spinner.
  if (status === 'loading') {
    return <Spinner label="Loading MindMerge" />;
  }

  // 2. The resolver failed, the network dropped, or the load timed out:
  //    explain and offer "Try again" (never an endless spinner, R-RE-5.6).
  if (status === 'error') {
    return <ErrorPanel error={error} title="MindMerge could not load" onRetry={retry} />;
  }

  // 3. We have data: route to the right view. Dev tools (server-decided via
  //    `data.devTools`) are added below it only for DRAFT / OPEN rounds.
  const showDevTools =
    data && data.devTools === true && data.round && ['DRAFT', 'OPEN'].includes(data.round.status);
  const showStale = Boolean(data && data.round && data.round.stale === true && data.round.mode !== 'JUDGE');
  const enterJudge = () => setInJudge(true);
  if (showDevTools || showStale) {
    return (
      <Stack space="space.200">
        {showStale ? <StaleStoryBanner state={data} onRefresh={reload} /> : null}
        {renderView(data, reload, { onTryJudge: enterJudge })}
        {showDevTools ? <DevToolsPanel state={data} onRefresh={reload} /> : null}
      </Stack>
    );
  }
  return renderView(data, reload, { onTryJudge: enterJudge });
};

/**
 * PM review screen with its control slots (tasks 4.2 and 4.4).
 *
 * It is a component (not part of renderView) because it owns the selected
 * time limit: PlayerInvite shows the picker, and ApproveControl (task 4.6)
 * sends `timeLimitMinutes` to `approveQuestions`.
 */
const ReviewScreen = ({ data, reload }) => {
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(DEFAULT_TIME_LIMIT_MINUTES);

  return (
    <QuestionReview
      state={data}
      onRefresh={reload}
      topNotice={<FallbackNotice questions={data.questions} />}
      renderQuestionActions={(q) => <QuestionActions question={q} state={data} onRefresh={reload} />}
      addQuestionSlot={<AddQuestionForm state={data} onRefresh={reload} />}
      regenerateSlot={<RegenerateControl state={data} onRefresh={reload} />}
      inviteSlot={
        <PlayerInvite
          state={data}
          onRefresh={reload}
          timeLimitMinutes={timeLimitMinutes}
          onTimeLimitChange={setTimeLimitMinutes}
        />
      }
      approveSlot={<ApproveControl state={data} timeLimitMinutes={timeLimitMinutes} onRefresh={reload} />}
    />
  );
};

/** Picks the view for the current state (see pickView). */
const renderView = (data, reload, options = {}) => {
  // PM in DRAFT with saved questions: show the review list (R-QW-3.1).
  // Everyone else (players, or a PM still waiting for generation) keeps
  // the existing "Generating questions" view.
  if (shouldShowReview(data)) {
    return <ReviewScreen data={data} reload={reload} />;
  }
  switch (pickView(data)) {
    case 'START':
      return <StartScreen state={data} onStarted={reload} onTryJudge={options.onTryJudge} />;
    case 'GENERATING':
      return <GeneratingView state={data} onRefresh={reload} />;
    case 'ANSWER':
      // Judge Mode swaps in the quick-pick form (same props).
      return options.judge ? (
        <JudgeAnswerForm state={data} onRefresh={reload} />
      ) : (
        <AnswerForm state={data} onRefresh={reload} />
      );
    case 'WAITING':
      return <WaitingView state={data} onRefresh={reload} />;
    case 'DONE':
      // Judge Mode rounds are sandbox only: no test check there (R-JM-1.1).
      return options.judge ? (
        <DoneScreen state={data} onRefresh={reload} />
      ) : (
        <Stack space="space.200">
          <DoneScreen state={data} onRefresh={reload} />
          <TestCheckSection />
        </Stack>
      );
    case 'REVEAL':
      // REVEALED / RESOLVING. The PM's Resolve button only renders on REVEALED.
      // RESOLVING gets tabs: "Resolution" (task 5.6) and the "Results" reveal view.
      return (
        <Stack space="space.200">
          {data.round && data.round.status === 'RESOLVING' ? (
            <ResolvingScreen
              state={data}
              onRefresh={reload}
              approveSlot={({ examples }) => (
                <ApproveExamplesControl state={data} examples={examples} onRefresh={reload} />
              )}
            />
          ) : (
            <RevealView state={data} onRefresh={reload} resolveSlot={<ResolveControl state={data} onRefresh={reload} />} />
          )}
          <FullViewLink roundStatus={data.round && data.round.status} />
        </Stack>
      );
    default:
      // Any future status we do not know yet.
      return (
        <SectionMessage appearance="information" title="Results coming soon">
          <Text>The reveal and resolution screens are not built yet.</Text>
        </SectionMessage>
      );
  }
};

/**
 * Chooses the panel by issue type (R-TB-4.8). Bugs get the Bug check; every
 * other issue keeps the round view (including the Judge Mode entry).
 *
 * This wrapper exists so `App`'s round-loading hook never runs for a Bug.
 * `useProductContext` is undefined until Forge has loaded the context.
 */
const Root = () => {
  const context = useProductContext();
  if (!context) {
    return <Spinner label="Loading MindMerge" />;
  }
  return isBugIssueType(context) ? <BugCheckView /> : <App />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
