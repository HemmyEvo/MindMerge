import { useEffect, useMemo, useRef, useState } from 'react';
import { router, view } from '@forge/bridge';
import { Check, Link2 } from 'lucide-react';
import '../styles/RoundDetailView.css';
import { copyToClipboard } from '../lib/clipboard';
import { buildRoundInviteUrl } from '../lib/inviteLink';
import { roleLabel, statusLabel } from '../shared/helpers';
import { useRound } from '../hooks/useRound';
import { useAnnounce } from '../hooks/useAnnounce';
import { selectScreen } from '../lib/roundScreen';
import { stepFor, stepLabelFor } from '../lib/phaseSteps';
import { buildParticipants } from '../lib/participants';
import { alignmentScore } from '../lib/readings';
import { mergeUsers } from '../lib/userNames';
import { confirmStaleRound, getUsers, respondToInvite } from '../api/resolvers';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Crumbs from '../components/Crumbs';
import ErrorPanel from '../components/ErrorPanel';
import ParticipantList from '../components/ParticipantList';
import PhaseStepper from '../components/PhaseStepper';
import SideCard from '../components/SideCard';
import Spinner from '../components/Spinner';
import StoryBanner from '../components/StoryBanner';
import StartRoundView from './StartRoundView';
import GeneratingView from './GeneratingView';
import QuestionReviewView from './QuestionReviewView';
import AnswerView from './AnswerView';
import WaitingView from './WaitingView';
import RevealView from './RevealView';
import ResolveView from './ResolveView';
import AgreedExamplesView from './AgreedExamplesView';

/*
 * Findings for task 13.10 (design risk 4), checked against
 * src/services/roundService.js `getRoundState`:
 *  - The result has NO story summary. `round` carries id, issueKey, mode,
 *    status, timers, risk, and generation only. So the StoryBanner shows the
 *    issue key and tags without a summary. If a later backend task adds
 *    `round.summary`, it is picked up below with no other change.
 *  - `round.risk` is `{ level, flags: [{ code, detail }] }` (the same shape
 *    `getRiskPreview` returns). It is stored on the round when it starts, so
 *    the "Why this needs an alignment" card reads it from the round state and makes
 *    no extra resolver call. With no flags the card is hidden.
 */

/** Plain-language text for each risk flag code. Unknown codes are skipped. */
const RISK_TEXT = {
  VAGUE_WORDS: (detail) => {
    const words = detail && Array.isArray(detail.words) ? detail.words.filter((w) => typeof w === 'string') : [];
    return words.length > 0
      ? `The story uses vague words (${words.slice(0, 5).join(', ')}) that people read differently.`
      : 'The story uses vague words that people read differently.';
  },
  MISSING_ACCEPTANCE_CRITERIA: () => 'The story has no acceptance criteria.',
  PAST_BUGS_IN_COMPONENT: (detail) => {
    const count = detail && Array.isArray(detail.bugKeys) ? detail.bugKeys.length : 0;
    return count > 0
      ? `${count} past bug${count === 1 ? '' : 's'} touched the same area.`
      : 'Past bugs touched the same area.';
  },
};

/** Risk flags as readable sentences. Returns [] when there is nothing to show. */
function riskLines(risk) {
  if (!risk || !Array.isArray(risk.flags)) return [];
  return risk.flags
    .filter((flag) => flag && RISK_TEXT[flag.code])
    .map((flag) => RISK_TEXT[flag.code](flag.detail));
}

/**
 * Round screen for one issue (R-GP-7.x, R-GP-9.8, R-GP-25.19 to 25.22).
 *
 * This container only loads the round, draws the Story Check frame (crumbs,
 * story banner, phase stepper, side column) and chooses which child view to
 * show. The server owns the round state machine: `selectScreen` just names the
 * screen for the status the server returned. The issue key is a lookup hint;
 * the server still checks that the caller is the PM or an invited player.
 *
 * @param {object} props
 * @param {string} props.issueKey already validated by the router
 * @param {(name: string, params?: object) => void} props.navigate
 * @param {(mode: string|null) => void} [props.onRoundMode] tells the app shell
 *   the round's mode, so it can show the "Sandbox" tag for JUDGE rounds
 */
export default function RoundDetailView({ issueKey, navigate, onRoundMode }) {
  const { status, data, error, reload, retry } = useRound(issueKey);
  const announce = useAnnounce();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(null);
  const [staleBusy, setStaleBusy] = useState(null);
  const [staleError, setStaleError] = useState(null);
  const [openError, setOpenError] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [inviteStatus, setInviteStatus] = useState(null); // null | 'accepted' | 'declined'
  const handledInviteRef = useRef('');
  // Account ID -> display name. Stays empty if getUsers fails; labels then
  // fall back to the role (R-GP-10.4).
  const [names, setNames] = useState({});

  // Only the loaded data decides the screen. While loading there is none.
  const state = status === 'data' ? data : null;
  const screen = status === 'loading' ? null : selectScreen(state, status === 'error' ? error : null);
  const round = state && state.round ? state.round : null;
  const roundStatus = round ? round.status : null;
  const roundMode = round ? round.mode : null;

  // Tell screen readers when the round moves to a new status (R-GP-7.6).
  // The first value is not announced: nothing changed yet.
  const lastStatus = useRef(undefined);
  useEffect(() => {
    if (status !== 'data') return;
    const previous = lastStatus.current;
    lastStatus.current = roundStatus;
    if (previous !== undefined && previous !== roundStatus && roundStatus) {
      announce(`Alignment status changed to ${statusLabel(roundStatus)}.`);
    }
  }, [status, roundStatus, announce]);

  // A different issue starts a fresh announcement history.
  useEffect(() => {
    lastStatus.current = undefined;
  }, [issueKey]);

  // Pass the round's mode up to the shell (no extra resolver call: it is
  // already in the round state). Cleared when this screen goes away.
  useEffect(() => {
    if (typeof onRoundMode !== 'function') return undefined;
    onRoundMode(roundMode || null);
    return () => onRoundMode(null);
  }, [roundMode, onRoundMode]);

  // Look up names for the real (non-simulated) players, once per set of IDs.
  const players = useMemo(() => (state && Array.isArray(state.players) ? state.players : []), [state]);
  const idKey = players
    .map((p) => (p && !p.simulated && p.accountId ? p.accountId : ''))
    .filter(Boolean)
    .sort()
    .join(',');
  useEffect(() => {
    if (!idKey) return undefined;
    let cancelled = false;
    getUsers(idKey.split(',')).then((res) => {
      if (cancelled || !res || !res.ok) return;
      const users = Array.isArray(res.result) ? res.result : res.result && res.result.users;
      setNames((prev) => mergeUsers(prev, users));
    });
    return () => {
      cancelled = true;
    };
  }, [idKey]);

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

  async function copyInviteLink() {
    let siteUrl = '';
    let environmentId = '';
    try {
      const ctx = await view.getContext();
      siteUrl = ctx && typeof ctx.siteUrl === 'string' ? ctx.siteUrl : '';
      environmentId = ctx && typeof ctx.environmentId === 'string' ? ctx.environmentId : '';
    } catch (_err) {
      siteUrl = '';
    }
    const appId = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : '';
    const url = buildRoundInviteUrl({ siteUrl, appId, environmentId, issueKey });
    if (!url) return;
    const copied = await copyToClipboard(url);
    if (copied) {
      setLinkCopied(true);
      announce('Alignment invite link copied to clipboard.');
      setTimeout(() => setLinkCopied(false), 3000);
    }
  }

  // Handle ?invite=accept or ?invite=decline from email links.
  useEffect(() => {
    if (!round || !round.id || handledInviteRef.current === round.id) return;
    let action = '';
    try {
      action = new URLSearchParams(window.location.search).get('invite') || '';
    } catch (_err) {
      action = '';
    }
    if (action !== 'accept' && action !== 'decline') return;
    if (action === 'decline' && state && state.isPm) return;
    handledInviteRef.current = round.id;
    const decision = action === 'decline' ? 'DECLINE' : 'ACCEPT';
    respondToInvite(round.id, decision).then((res) => {
      if (res && res.ok) {
        setInviteStatus(decision === 'DECLINE' ? 'declined' : 'accepted');
      }
    });
  }, [round, state]);

  if (inviteStatus === 'declined') {
    return (
      <section className="sy-round">
        <div className="sy-round__not-part">
          <h1>{issueKey}</h1>
          <h2>Invitation declined</h2>
          <p>You declined the invite for {issueKey} and have been removed from this round.</p>
          <Button variant="primary" onClick={() => navigate('home')}>
            Back to my alignments
          </Button>
        </div>
      </section>
    );
  }

  // The caller is not part of the round: show no round data at all.
  if (screen === 'NOT_PART') {
    return (
      <section className="sy-round">
        <div className="sy-round__not-part">
          <h1>{issueKey}</h1>
          <h2>You are not part of this alignment</h2>
          <p>Ask the product manager to invite you if you should take part.</p>
          <Button variant="primary" onClick={() => navigate('home')}>
            Back to my alignments
          </Button>
        </div>
      </section>
    );
  }

  const roles = state && Array.isArray(state.viewerRoles) ? state.viewerRoles : [];
  const isJudge = Boolean(round && round.mode === 'JUDGE');

  // Tags for the story banner: status, the viewer's roles (deduplicated), and sandbox.
  const isPm = Boolean(state && state.isPm === true);
  const tags = [];
  if (roundStatus) tags.push({ text: statusLabel(roundStatus), tone: 'blue' });
  if (isPm) tags.push({ text: 'Product manager', tone: 'ai' });
  roles.forEach((role) => {
    const label = roleLabel(role);
    if (isPm && label === 'Product manager') return;
    tags.push({ text: label, tone: 'grey' });
  });
  if (isJudge) tags.push({ text: 'Sandbox', tone: 'amber' });

  const crumbs = [{ label: 'Intent Alignments', onClick: () => navigate('rounds') }, { label: issueKey }];

  // The side column only exists once a round exists (the START screen has none).
  const hasRound = Boolean(round) && status === 'data';
  // buildParticipants reads only role, done, isYou, simulated and account IDs.
  const participants = buildParticipants(players, names, roundStatus);
  const isStale = Boolean(round && round.stale === true && !isJudge);

  const handleStaleDecision = async (decision) => {
    if (!round) return;
    setStaleBusy(decision);
    setStaleError(null);
    const res = await confirmStaleRound(round.id, decision);
    setStaleBusy(null);
    if (!res.ok) {
      setStaleError(res.error);
      return;
    }
    reload();
  };

  return (
    <section className="sy-round">
      <header className="sy-round__header">
        <Crumbs items={crumbs} />
        <div className="sy-round__title-row">
          <h1 className="sy-sr-only">{`${issueKey} round`}</h1>
          <div className="sy-round__banner">
            <StoryBanner
              issueKey={issueKey}
              summary={round && round.summary ? round.summary : undefined}
              tags={tags}
              readiness={
                round
                  ? round.stale
                    ? { status: 'OUT_OF_DATE' }
                    : round.status === 'DONE'
                      ? { status: 'AGREED' }
                      : { status: 'ROUND_OPEN' }
                  : null
              }
            />
          </div>
          <div className="sy-round__actions">
            {hasRound && !isJudge ? (
              <Button variant="secondary" size="sm" onClick={copyInviteLink}>
                {linkCopied ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                {linkCopied ? 'Link copied' : 'Copy invite link'}
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" onClick={openIssue}>
              Open issue in Jira
            </Button>
            <Button variant="subtle" size="sm" onClick={refresh} loading={refreshing}>
              Refresh
            </Button>
          </div>
        </div>
        {hasRound ? (
          <PhaseStepper
            current={stepFor(roundStatus)}
            doneThrough={roundStatus === 'DONE' ? 4 : undefined}
            currentLabel={roundStatus === 'DONE' ? undefined : stepLabelFor(roundStatus, screen)}
          />
        ) : null}
      </header>

      {isJudge ? (
        <Banner tone="info" title="MindMerge Challenge: sandbox alignment">
          This is a practice alignment. Nothing here changes a real Jira issue.
        </Banner>
      ) : null}
      {isStale ? (
        <Banner
          tone="warning"
          title="The story changed after this alignment started"
          action={
            state && state.isPm ? (
              <div className="sy-round__actions">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={staleBusy === 'RESTART'}
                  disabled={staleBusy !== null}
                  onClick={() => handleStaleDecision('RESTART')}
                >
                  Restart
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  loading={staleBusy === 'CONTINUE'}
                  disabled={staleBusy !== null}
                  onClick={() => handleStaleDecision('CONTINUE')}
                >
                  Continue anyway
                </Button>
              </div>
            ) : null
          }
        >
          {state && state.isPm
            ? 'Review the updated Jira story, then either restart this alignment with fresh questions or continue anyway.'
            : 'Ask the PM who started this alignment to continue anyway or restart it.'}
        </Banner>
      ) : null}
      {staleError ? <ErrorPanel error={staleError} /> : null}
      {inviteStatus === 'accepted' ? (
        <Banner tone="success">You accepted the invitation and joined this alignment.</Banner>
      ) : null}
      {openError ? (
        <Banner tone="warning">Could not open the issue in Jira. Open {issueKey} from Jira directly.</Banner>
      ) : null}
      {refreshError ? <ErrorPanel error={refreshError} onRetry={refresh} /> : null}

      {status === 'loading' ? (
        <div className="sy-round__center">
          <Spinner label="Loading alignment" />
        </div>
      ) : null}

      {status === 'error' ? <ErrorPanel error={error} onRetry={retry} /> : null}

      {status === 'data' ? (
        <div className={hasRound ? 'sy-layout' : 'sy-round__body'}>
          <div className="sy-round__body">{renderScreen(screen, { state, reload, issueKey, navigate })}</div>
          {hasRound ? (
            <aside className="sy-round__side" aria-label="Alignment details">
              {renderSide({ round, participants, screen, state })}
            </aside>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Side column content (310 px, task 13.10).
 *
 * EXTENSION POINT for task 13.13 (Reveal restyle): `renderRevealSide` below
 * returns the extra cards for the Reveal screen ("Alignment score", AI agent
 * card), or null on other screens. Those cards are drawn first, above the common
 * cards. Privacy: nothing in this column may show answer text before the round
 * is REVEALED. Participants carry only name, role, and a status tag.
 */
function renderSide({ round, participants, screen, state }) {
  const lines = riskLines(round.risk);
  // The privacy card is only true before the reveal.
  const beforeReveal = ['DRAFT', 'OPEN', 'CLOSED'].includes(round.status);
  return (
    <>
      {renderRevealSide({ screen, state })}
      {lines.length > 0 ? (
        <SideCard title="Why this needs an alignment" tone="info">
          <ul className="sy-round__why">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </SideCard>
      ) : null}
      <SideCard title="Participants">
        <ParticipantList participants={participants} />
      </SideCard>
      {beforeReveal ? (
        <SideCard title="Private until everyone answers">
          <p className="sy-round__private">
            Answers stay hidden until every player has answered or the alignment closes. Nobody sees another
            person&apos;s answer before then.
          </p>
        </SideCard>
      ) : null}
    </>
  );
}

/**
 * Side cards for the Reveal phase (task 13.13): "Alignment score" and, only
 * when a player has role AI, an AI agent card. Answer text is never used here.
 * `state.reveal` only exists once the server has revealed the round.
 */
function renderRevealSide({ screen, state }) {
  if (screen !== 'REVEAL' || !state || !state.reveal) return null;
  const questions = Array.isArray(state.reveal.questions) ? state.reveal.questions : [];
  const { agreed, total } = alignmentScore(questions);
  const players = Array.isArray(state.players) ? state.players : [];
  const aiPlayers = players.filter((p) => p && p.role === 'AI');
  return (
    <>
      {total > 0 ? (
        <SideCard title="Alignment score">
          <p className="sy-round__score">{`${agreed} of ${total}`}</p>
          <p className="sy-round__private">questions the team agreed on.</p>
        </SideCard>
      ) : null}
      {aiPlayers.length > 0 ? (
        <SideCard title="AI agent" tone="ai">
          <ul className="sy-round__why">
            {aiPlayers.map((p, index) => (
              <li key={`ai-${index}`}>{`${roleLabel('AI')}: ${p.done ? 'answered' : 'did not finish'}`}</li>
            ))}
          </ul>
        </SideCard>
      ) : null}
    </>
  );
}

/** Maps a screen name to its child view. Prop names are fixed by the view stubs. */
function renderScreen(screen, { state, reload, issueKey, navigate }) {
  switch (screen) {
    case 'START':
      return <StartRoundView initialKey={issueKey} navigate={navigate} embedded />;
    case 'REVIEW':
      return <QuestionReviewView state={state} reload={reload} navigate={navigate} />;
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
      return <AgreedExamplesView issueKey={issueKey} state={state} navigate={navigate} />;
    default:
      return (
        <Banner tone="warning" title="Unknown alignment state">
          This alignment is in a state this page does not know. Try Refresh.
        </Banner>
      );
  }
}
