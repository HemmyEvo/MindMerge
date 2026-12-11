import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import PageHead from '../components/PageHead';
import RoundFilters, { EMPTY_FILTERS } from '../components/RoundFilters';
import SkipReasonModal from '../components/SkipReasonModal';
import Spinner from '../components/Spinner';
import { listAllMyRounds, listRiskyStories, skipRound, unskipRound } from '../api/resolvers';
import { useNow } from '../hooks/useNow';
import { useResolverCall } from '../hooks/useResolverCall';
import { formatUpdated } from '../lib/relativeTime';
import { chipFor, filterRounds, projectOptions, sortRounds } from '../lib/roundList';
import { roleLabel } from '../shared/helpers';
import '../styles/RoundsView.css';

/** Countdown text only needs a coarse refresh (it shows minutes and seconds left). */
const TICK_MS = 30000;

/** Roles to show on a card: PM first (if the viewer is the PM), then invited roles, no repeats. */
function rolesOf(round) {
  const roles = [];
  if (round.isPm === true) roles.push('PM');
  if (Array.isArray(round.viewerRoles)) {
    for (const role of round.viewerRoles) {
      if (!roles.includes(role)) roles.push(role);
    }
  }
  return roles;
}

/** One round as a card. The issue key is the main (keyboard friendly) button. */
const READINESS_TAG = {
  NEEDS_ROUND: { label: 'Needs a round', tone: 'warning' },
  ROUND_OPEN: { label: 'Round in progress', tone: 'info' },
  AGREED: { label: 'Agreed', tone: 'success' },
  NOT_NEEDED: { label: 'Not needed', tone: 'success' },
  SKIPPED: { label: 'Skipped by PM', tone: 'neutral' },
  OUT_OF_DATE: { label: 'Out of date', tone: 'danger' },
};

function RiskyStoryRow({ story, busyKey, onStart, onOpen, onSkip, onUnskip }) {
  const ready = story.readiness || { status: story.needsRound ? 'NEEDS_ROUND' : 'NOT_NEEDED' };
  const tag = READINESS_TAG[ready.status] || { label: ready.status, tone: 'neutral' };
  const busy = busyKey === story.key;
  const hasRound = Boolean(story.roundId);
  const reasons = Array.isArray(story.reasons) ? story.reasons : [];

  return (
    <li className="sy-backlog-row">
      <div className="sy-backlog-row__main">
        <div className="sy-backlog-row__title">
          <span className="sy-rounds-card__key">{story.key}</span>
          <span>{story.title}</span>
        </div>
        <p className="sy-backlog-row__reasons">
          {reasons.length > 0
            ? reasons.map((r) => `${r.label} +${r.points}`).join(' · ')
            : 'No warning signs found'}
          {ready.reason ? ` · Reason: ${ready.reason}` : ''}
        </p>
      </div>
      <span className={story.score >= story.threshold ? 'sy-rscore sy-rscore--hi' : 'sy-rscore'}>{story.score}</span>
      <Chip tone={tag.tone} symbol="">
        {tag.label}
      </Chip>
      <div className="sy-backlog-row__actions">
        {hasRound ? (
          <Button variant="secondary" size="sm" onClick={() => onOpen(story.key)}>
            Open <ArrowRight size={14} aria-hidden="true" />
          </Button>
        ) : ready.status === 'SKIPPED' ? (
          <Button variant="secondary" size="sm" loading={busy} onClick={() => onUnskip(story.key)}>
            Undo skip
          </Button>
        ) : story.needsRound ? (
          <>
            <Button variant="primary" size="sm" onClick={() => onStart(story.key)}>
              Start round <ArrowRight size={14} aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={busy}
              onClick={() => onSkip(story.key)}
            >
              Skip
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => onStart(story.key)}>
            Start anyway
          </Button>
        )}
      </div>
    </li>
  );
}

function RoundCard({ round, nowMs, onOpen }) {
  const chip = chipFor(round, nowMs);
  const roles = rolesOf(round);
  const updated = formatUpdated(round.updatedAt, nowMs);
  const timeIsUp = chip.remainingText === 'Time is up';

  return (
    <Card
      as="li"
      className={['sy-rounds-card', chip.yourTurn ? 'sy-rounds-card--your-turn' : ''].filter(Boolean).join(' ')}
    >
      <div className="sy-rounds-card__top">
        <Button
          variant="subtle"
          className="sy-rounds-card__key"
          onClick={() => onOpen(round.issueKey)}
          aria-label={`Open round ${round.issueKey}`}
        >
          {round.issueKey}
        </Button>
        <Chip tone={chip.tone}>{chip.label}</Chip>
      </div>

      <ul className="sy-rounds-card__chips" aria-label="Your involvement">
        {chip.yourTurn ? (
          <li>
            <Chip tone="brand" symbol={'\u2605'} className="sy-rounds-card__turn">
              Your turn
            </Chip>
          </li>
        ) : null}
        {roles.map((role) => (
          <li key={role}>
            <Chip tone="neutral" symbol="">
              {roleLabel(role)}
            </Chip>
          </li>
        ))}
      </ul>

      {chip.remainingText ? (
        <p className={['sy-rounds-card__time', timeIsUp ? 'sy-rounds-card__time--up' : ''].filter(Boolean).join(' ')}>
          {chip.remainingText}
        </p>
      ) : null}

      {updated ? <p className="sy-rounds-card__updated">{updated}</p> : null}
    </Card>
  );
}

/**
 * Rounds page (R-GP-25.18): the full list of rounds the viewer is part of,
 * with filters, open-by-key, and loading, empty and error states.
 * Same resolver call and behavior as the Home list.
 *
 * @param {object} props
 * @param {(name: string, params?: object) => void} props.navigate
 */
export default function RoundsView({ navigate }) {
  const [tab, setTab] = useState('worth');
  const { status, data, error, run, retry } = useResolverCall(listAllMyRounds);
  const riskyCall = useResolverCall(listRiskyStories);
  const [skipBusy, setSkipBusy] = useState('');
  const [skipError, setSkipError] = useState(null);
  const [skipTarget, setSkipTarget] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const now = useNow(TICK_MS);

  const { run: runRisky } = riskyCall;

  // Load both lists on open, and refresh on tab visibility.
  useEffect(() => {
    run();
    runRisky();
    const onVisible = () => {
      if (!document.hidden) {
        run();
        runRisky();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [run, runRisky]);

  const rounds = useMemo(() => (data && Array.isArray(data.rounds) ? data.rounds : []), [data]);
  const truncated = Boolean(data && data.truncated === true);
  const projects = useMemo(() => projectOptions(rounds), [rounds]);
  // Filter first, then sort, so "Your turn" rounds are always on top.
  const visible = useMemo(() => sortRounds(filterRounds(rounds, filters)), [rounds, filters]);
  const yourTurnCount = useMemo(() => rounds.filter((r) => chipFor(r, now).yourTurn).length, [rounds, now]);

  const riskyStories = useMemo(
    () => (riskyCall.data && Array.isArray(riskyCall.data.stories) ? riskyCall.data.stories : []),
    [riskyCall.data],
  );
  const threshold = (riskyCall.data && riskyCall.data.threshold) || 6;
  const worthStories = useMemo(() => riskyStories.filter((s) => s.score >= threshold), [riskyStories, threshold]);
  const lowStories = useMemo(() => riskyStories.filter((s) => s.score < threshold), [riskyStories, threshold]);

  const openRound = (issueKey) => navigate('round', { issueKey });
  const startRound = (issueKey) => navigate('start', issueKey ? { issue: issueKey } : undefined);

  async function handleSkip(issueKey, reason) {
    setSkipBusy(issueKey);
    setSkipError(null);
    const res = await skipRound(issueKey, reason);
    setSkipBusy('');
    if (!res.ok) {
      setSkipError(res.error);
      return;
    }
    setSkipTarget('');
    runRisky();
  }

  async function handleUnskip(issueKey) {
    setSkipBusy(issueKey);
    setSkipError(null);
    const res = await unskipRound(issueKey);
    setSkipBusy('');
    if (!res.ok) {
      setSkipError(res.error);
      return;
    }
    runRisky();
  }

  // A reload keeps the old list on screen; the spinner is for the first load.
  const hasData = data !== null && data !== undefined;
  const isLoading = (status === 'idle' || status === 'loading') && !hasData;
  const showError = status === 'error';
  const showList = hasData && !showError;

  const riskyHasData = riskyCall.data !== null && riskyCall.data !== undefined;
  const riskyLoading = (riskyCall.status === 'idle' || riskyCall.status === 'loading') && !riskyHasData;
  const riskyError = riskyCall.status === 'error';

  const roundCloses = (riskyCall.data && riskyCall.data.roundCloses) || 'BEFORE_ESTIMATION';
  const discoverEyebrow =
    roundCloses === 'BEFORE_SPRINT_PLANNING'
      ? 'Discover · before sprint planning'
      : 'Discover · before estimation';

  return (
    <section>
      <PageHead
        eyebrow={discoverEyebrow}
        title="Stories worth a round"
        subtitle={`MindMerge scored ${riskyStories.length} Ready ${riskyStories.length === 1 ? 'story' : 'stories'} with simple rules, no AI. Scores of ${threshold} or more recommend a round. The PM can select any critical story or skip a recommendation with a reason.`}
      >
        <Button variant="secondary" onClick={() => navigate('settings')}>
          View risk rules
        </Button>
        <Button variant="primary" onClick={() => startRound()}>
          Start a round
        </Button>
      </PageHead>

      <div className="sy-rounds__tabs" role="tablist" aria-label="Rounds views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'worth'}
          className={tab === 'worth' ? 'sy-rounds__tab sy-rounds__tab--active' : 'sy-rounds__tab'}
          onClick={() => setTab('worth')}
        >
          Worth a round
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'my'}
          className={tab === 'my' ? 'sy-rounds__tab sy-rounds__tab--active' : 'sy-rounds__tab'}
          onClick={() => setTab('my')}
        >
          {`My rounds (${rounds.length})`}
        </button>
      </div>

      {tab === 'worth' ? (
        <div role="tabpanel">
          {skipError ? <ErrorPanel error={skipError} /> : null}
          {riskyLoading ? (
            <div className="sy-rounds__loading">
              <Spinner label="Scoring project stories" />
            </div>
          ) : null}
          {riskyError ? <ErrorPanel error={riskyCall.error} onRetry={riskyCall.retry} /> : null}
          {riskyHasData && !riskyError && riskyStories.length === 0 ? (
            <EmptyState
              title="No open stories found"
              symbol={'\u25C7'}
              action={
                <Button variant="primary" onClick={() => startRound()}>
                  Start a round
                </Button>
              }
            >
              Open Jira stories appear here ranked by risk score.
            </EmptyState>
          ) : null}
          {riskyHasData && !riskyError && riskyStories.length > 0 ? (
            <>
              <Card className="sy-rounds__group">
                <div className="sy-rounds__group-head">
                  <h2>{`Worth a round (${worthStories.length})`}</h2>
                  <Chip tone="warning" symbol="">{`Score ${threshold}+`}</Chip>
                </div>
                {worthStories.length === 0 ? (
                  <p className="sy-rounds__group-empty">No stories scored {threshold} or higher.</p>
                ) : (
                  <ul className="sy-backlog-list">
                    {worthStories.map((s) => (
                      <RiskyStoryRow
                        key={s.key}
                        story={s}
                        busyKey={skipBusy}
                        onStart={startRound}
                        onOpen={openRound}
                        onSkip={(issueKey) => {
                          setSkipError(null);
                          setSkipTarget(issueKey);
                        }}
                        onUnskip={handleUnskip}
                      />
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="sy-rounds__group">
                <div className="sy-rounds__group-head">
                  <h2>{`Not needed (${lowStories.length})`}</h2>
                  <Chip tone="success" symbol="">Go straight to estimation</Chip>
                </div>
                {lowStories.length === 0 ? (
                  <p className="sy-rounds__group-empty">Every open story scored {threshold} or higher.</p>
                ) : (
                  <ul className="sy-backlog-list">
                    {lowStories.map((s) => (
                      <RiskyStoryRow
                        key={s.key}
                        story={s}
                        busyKey={skipBusy}
                        onStart={startRound}
                        onOpen={openRound}
                        onSkip={(issueKey) => {
                          setSkipError(null);
                          setSkipTarget(issueKey);
                        }}
                        onUnskip={handleUnskip}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </>
          ) : null}
        </div>
      ) : (
        <div role="tabpanel">

      {showList && rounds.length > 0 ? (
        <p className="sy-rounds__summary">
          <Chip tone="info" symbol="">
            {rounds.length === 1 ? '1 round' : `${rounds.length} rounds`}
          </Chip>
          {yourTurnCount > 0 ? (
            <Chip tone="brand" symbol={'\u2605'} className="sy-rounds-card__turn">
              {yourTurnCount === 1 ? '1 needs your answer' : `${yourTurnCount} need your answer`}
            </Chip>
          ) : null}
        </p>
      ) : null}

      {isLoading ? (
        <div className="sy-rounds__loading">
          <Spinner label="Loading your rounds" />
        </div>
      ) : null}

      {showError ? <ErrorPanel error={error} onRetry={retry} /> : null}

      {showList && truncated ? (
        <Banner tone="warning" title="This list may be incomplete" className="sy-rounds__banner">
          Some rounds may be missing. Use the filters below to narrow down the list.
        </Banner>
      ) : null}

      {showList && rounds.length === 0 ? (
        <EmptyState
          title="No rounds yet"
          symbol={'\u25C7'}
          action={
            <Button variant="primary" onClick={startRound}>
              Start a round
            </Button>
          }
        >
          Rounds you start, or are invited to, appear here.
        </EmptyState>
      ) : null}

      {showList && rounds.length > 0 ? (
        <>
          <RoundFilters filters={filters} projects={projects} onChange={setFilters} />
          {visible.length > 0 ? (
            <ul className="sy-rounds__grid" aria-label="Your rounds">
              {visible.map((round) => (
                <RoundCard key={round.issueKey} round={round} nowMs={now} onOpen={openRound} />
              ))}
            </ul>
          ) : (
            <div className="sy-rounds__no-match">
              <p>No rounds match these filters.</p>
              <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                Clear filters
              </Button>
            </div>
          )}
        </>
      ) : null}
        </div>
      )}

      <SkipReasonModal
        open={Boolean(skipTarget)}
        issueKey={skipTarget}
        busy={Boolean(skipTarget && skipBusy === skipTarget)}
        onConfirm={(reason) => handleSkip(skipTarget, reason)}
        onCancel={() => {
          if (!skipBusy) setSkipTarget('');
        }}
      />
    </section>
  );
}
