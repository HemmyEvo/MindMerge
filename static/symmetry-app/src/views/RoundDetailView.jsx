import { useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import '../styles/RoundDetailView.css';
import { roleLabel, statusLabel } from '../shared/helpers';
import { useRound } from '../hooks/useRound';
import { useAnnounce } from '../hooks/useAnnounce';
import { selectScreen } from '../lib/roundScreen';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Chip from '../components/Chip';
import ErrorPanel from '../components/ErrorPanel';
import Spinner from '../components/Spinner';
import StatusStepper from '../components/StatusStepper';
import StartRoundView from './StartRoundView';
import GeneratingView from './GeneratingView';
import QuestionReviewView from './QuestionReviewView';
import AnswerView from './AnswerView';
import WaitingView from './WaitingView';
import RevealView from './RevealView';
import ResolveView from './ResolveView';
import AgreedExamplesView from './AgreedExamplesView';

/**
 * Round screen for one issue (R-GP-7.x, R-GP-9.8).
 *
 * This container only loads the round and chooses which child view to show.
 * The server owns the round state machine: `selectScreen` just names the
 * screen for the status the server returned. The issue key is a lookup hint;
 * the server still checks that the caller is the PM or an invited player.
 *
 * @param {object} props
 * @param {string} props.issueKey already validated by the router
 * @param {(name: string, params?: object) => void} props.navigate
 */
export default function RoundDetailView({ issueKey, navigate }) {
  const { status, data, error, reload, retry } = useRound(issueKey);
  const announce = useAnnounce();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(null);
  const [openError, setOpenError] = useState(false);

  // Only the loaded data decides the screen. While loading there is none.
  const state = status === 'data' ? data : null;
  const screen = status === 'loading' ? null : selectScreen(state, status === 'error' ? error : null);
  const round = state && state.round ? state.round : null;
  const roundStatus = round ? round.status : null;

  // Tell screen readers when the round moves to a new status (R-GP-7.6).
  // The first value is not announced: nothing changed yet.
  const lastStatus = useRef(undefined);
  useEffect(() => {
    if (status !== 'data') return;
    const previous = lastStatus.current;
    lastStatus.current = roundStatus;
    if (previous !== undefined && previous !== roundStatus && roundStatus) {
      announce(`Round status changed to ${statusLabel(roundStatus)}.`);
    }
  }, [status, roundStatus, announce]);

  // A different issue starts a fresh announcement history.
  useEffect(() => {
    lastStatus.current = undefined;
  }, [issueKey]);

  /** Opens the Jira issue in the Jira UI (the page itself is not Jira). */
  async function openIssue() {
    setOpenError(false);
    try {
      await router.open({ target: 'issue', issueKey });
    } catch (e) {
      setOpenError(true);
    }
  }

  /** Quiet refresh: keeps the current screen and shows a banner on failure. */
  async function refresh() {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await reload();
    } catch (failure) {
      setRefreshError(failure);
    } finally {
      setRefreshing(false);
    }
  }

  // The caller is not part of the round: show no round data at all.
  if (screen === 'NOT_PART') {
    return (
      <section className="sy-round">
        <div className="sy-round__not-part">
          <h1>{issueKey}</h1>
          <h2>You are not part of this round</h2>
          <p>Ask the product manager to invite you if you should take part.</p>
          <Button variant="primary" onClick={() => navigate('home')}>
            Back to my rounds
          </Button>
        </div>
      </section>
    );
  }

  const roles = state && Array.isArray(state.viewerRoles) ? state.viewerRoles : [];
  const isJudge = Boolean(round && round.mode === 'JUDGE');

  return (
    <section className="sy-round">
      <header className="sy-round__header">
        <div className="sy-round__title-row">
          <div className="sy-round__title-group">
            <h1 className="sy-round__title">{issueKey}</h1>
            {roundStatus ? <Chip tone="brand">{statusLabel(roundStatus)}</Chip> : null}
            {state && state.isPm === true ? <Chip tone="discovery">Product manager</Chip> : null}
            {roles.length > 0 ? (
              <span className="sy-round__roles">
                {roles.map((role) => (
                  <Chip key={role} tone="neutral">
                    {roleLabel(role)}
                  </Chip>
                ))}
              </span>
            ) : null}
          </div>
          <div className="sy-round__actions">
            <Button variant="secondary" size="sm" onClick={openIssue}>
              Open issue in Jira
            </Button>
            <Button variant="subtle" size="sm" onClick={refresh} loading={refreshing}>
              Refresh
            </Button>
          </div>
        </div>
        {round ? <StatusStepper status={roundStatus} /> : null}
      </header>

      {isJudge ? (
        <Banner tone="info" title="Judge mode: sandbox round">
          This is a practice round. Nothing here changes a real Jira issue.
        </Banner>
      ) : null}
      {openError ? (
        <Banner tone="warning">Could not open the issue in Jira. Open {issueKey} from Jira directly.</Banner>
      ) : null}
      {refreshError ? (
        <ErrorPanel error={refreshError} onRetry={refresh} />
      ) : null}

      <div className="sy-round__body">
        {status === 'loading' ? (
          <div className="sy-round__center">
            <Spinner label="Loading round" />
          </div>
        ) : null}

        {status === 'error' ? <ErrorPanel error={error} onRetry={retry} /> : null}

        {status === 'data' ? renderScreen(screen, { state, reload, issueKey, navigate }) : null}
      </div>
    </section>
  );
}

/** Maps a screen name to its child view. Prop names are fixed by the view stubs. */
function renderScreen(screen, { state, reload, issueKey, navigate }) {
  switch (screen) {
    case 'START':
      return (
        <>
          <StartRoundView initialKey={issueKey} navigate={navigate} embedded />
          <AgreedExamplesView issueKey={issueKey} />
        </>
      );
    case 'REVIEW':
      return <QuestionReviewView state={state} reload={reload} />;
    case 'GENERATING':
      return <GeneratingView state={state} reload={reload} />;
    case 'PM_PREPARING':
      return <GeneratingView state={state} reload={reload} readOnly />;
    case 'ANSWER':
      return <AnswerView state={state} reload={reload} />;
    case 'WAITING':
      return <WaitingView state={state} reload={reload} />;
    case 'REVEAL':
      return <RevealView state={state} reload={reload} />;
    case 'RESOLVE':
      return <ResolveView state={state} reload={reload} />;
    case 'AGREED':
      return <AgreedExamplesView issueKey={issueKey} state={state} />;
    default:
      return (
        <Banner tone="warning" title="Unknown round state">
          This round is in a state this page does not know. Try Refresh.
        </Banner>
      );
  }
}
