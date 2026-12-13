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
import StoryTable from '../components/StoryTable';
import { dismissAiSuggestion, listAllMyRounds, listRiskyStories, skipRound, unskipRound } from '../api/resolvers';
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

  // The server lists a capped number of the most recently updated open
  // stories; say so, so a missing story is not a mystery.
  const riskyTruncated = Boolean(riskyCall.data && riskyCall.data.truncated);
  const riskyLimit = (riskyCall.data && riskyCall.data.limit) || riskyStories.length;
  // Always shown, so the scope of the list is never a mystery; the warning
  // tone is used only when Jira really had more issues than the cap.
  const truncatedNotice = (
    <Banner tone={riskyTruncated ? 'warning' : 'info'} title="Review Coverage & Scope" className="sy-rounds__banner">
      {`Covers up to ${riskyTruncated ? riskyLimit : 200} recently updated open issues. Older stories can be reviewed separately through Story Check.`}
    </Banner>
  );

  // Sprint planning (flow step 8). `ready` and `sprint` come from the server,
  // so the Definition of Ready is decided in one place (readinessService).
  const sprintsAvailable = !(riskyCall.data && riskyCall.data.sprintsAvailable === false);

  // Table filters. Memoized so the table's per-filter counts are not
  // recomputed on every render (the `test` functions would be new each time).
  const worthFilters = useMemo(
    () => [
      { value: 'all', label: 'All stories', test: () => true },
      { value: 'worth', label: 'Worth a round', test: (s) => s.score >= threshold || Boolean(s.roundId) },
      { value: 'low', label: 'Not needed', test: (s) => !(s.score >= threshold || Boolean(s.roundId)) },
      { value: 'skipped', label: 'Skipped by PM', test: (s) => s.readiness && s.readiness.status === 'SKIPPED' },
      { value: 'agreed', label: 'Agreed', test: (s) => s.readiness && s.readiness.status === 'AGREED' },
      { value: 'stale', label: 'Stale – story changed', test: (s) => s.readiness && s.readiness.status === 'OUT_OF_DATE' },
    ],
    [threshold],
  );
  // Sprint readiness shows sprint stories by default: those are the ones a
  // team is about to build. The backlog is one click away (card or filter).
  const sprintFilters = useMemo(
    () => [
      { value: 'inSprint', label: 'Stories in a sprint', test: (s) => Boolean(s.sprint) },
      { value: 'notMet', label: 'In a sprint, DoR not met', test: (s) => Boolean(s.sprint) && s.ready !== true },
      { value: 'active', label: 'Current sprint', test: (s) => s.sprint === 'ACTIVE' },
      { value: 'future', label: 'Upcoming sprint', test: (s) => s.sprint === 'FUTURE' },
      { value: 'backlog', label: 'Backlog (not in a sprint)', test: (s) => !s.sprint },
      { value: 'all', label: 'All stories', test: () => true },
    ],
    [],
  );
  const [sprintFilter, setSprintFilter] = useState('inSprint');

  /** Summary card numbers: total, DoR met and not met per sprint bucket. */
  const sprintSummary = useMemo(() => {
    const bucket = () => ({ total: 0, met: 0, notMet: 0 });
    const out = { active: bucket(), future: bucket(), backlog: bucket() };
    for (const s of riskyStories) {
      const b = s.sprint === 'ACTIVE' ? out.active : s.sprint === 'FUTURE' ? out.future : out.backlog;
      b.total += 1;
      if (s.ready === true) b.met += 1;
      else b.notMet += 1;
    }
    return out;
  }, [riskyStories]);

  /** Definition of Ready state of one story, shown in the table's DoR column. */
  const sprintGroupOf = (s) => {
    if (s.sprint && s.ready !== true) return { label: 'DoR not met – in sprint', tone: 'danger' };
    if (s.ready === true) return { label: 'DoR met', tone: 'success' };
    return { label: 'In progress – DoR review', tone: 'warning' };
  };

  const openRound = (issueKey) => navigate('round', { issueKey });
  const startRound = (issueKey) => navigate('start', issueKey ? { issue: issueKey } : undefined);

  /**
   * Actions for one row on the "Worth a round" tab:
   *  - a round exists            -> Open
   *  - PM skipped it             -> Undo skip
   *  - recommended (score >= T)  -> Start round + Skip (with a reason)
   *  - not recommended           -> Start anyway (the PM override)
   */
  // `compact` (table row): only the main action, so rows stay narrow. The
  // Details dialog (compact = false) also offers Skip. Skip closes the
  // Details dialog first, because the skip-reason dialog opens on top.
  const renderWorthActions = (s, { compact = false, closeDetails } = {}) => {
    const busy = skipBusy === s.key;
    if (s.roundId) {
      return (
        <Button variant="secondary" size="sm" onClick={() => openRound(s.key)}>
          Open <ArrowRight size={14} aria-hidden="true" />
        </Button>
      );
    }
    if (s.readiness && s.readiness.status === 'SKIPPED') {
      return (
        <Button variant="secondary" size="sm" loading={busy} onClick={() => handleUnskip(s.key)}>
          Undo skip
        </Button>
      );
    }
    if (s.needsRound) {
      return (
        <>
          <Button variant="primary" size="sm" onClick={() => startRound(s.key)}>
            Start round <ArrowRight size={14} aria-hidden="true" />
          </Button>
          {compact ? null : (
            <Button
              variant="secondary"
              size="sm"
              loading={busy}
              onClick={() => {
                if (closeDetails) closeDetails();
                setSkipError(null);
                setSkipTarget(s.key);
              }}
            >
              Skip
            </Button>
          )}
        </>
      );
    }
    return (
      <Button variant="secondary" size="sm" onClick={() => startRound(s.key)}>
        Start anyway
      </Button>
    );
  };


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

  async function handleDismissAiSuggestion(issueKey, index) {
    const res = await dismissAiSuggestion(issueKey, index);
    if (res.ok) {
      runRisky();
    }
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
        title="Rounds"
        subtitle="Find stories that need alignment, run rounds with your team, and confirm they meet the Definition of Ready before sprint planning. AI may point out gaps the rules miss, but it never changes a score."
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
          Discover
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'my'}
          className={tab === 'my' ? 'sy-rounds__tab sy-rounds__tab--active' : 'sy-rounds__tab'}
          onClick={() => setTab('my')}
        >
          {`Active rounds (${rounds.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sprint'}
          className={tab === 'sprint' ? 'sy-rounds__tab sy-rounds__tab--active' : 'sy-rounds__tab'}
          onClick={() => setTab('sprint')}
        >
          Sprint readiness
        </button>
      </div>

      {tab === 'sprint' ? (
        <div role="tabpanel">
          {riskyLoading ? (
            <div className="sy-rounds__loading">
              <Spinner label="Checking sprint readiness" />
            </div>
          ) : null}
          {riskyError ? <ErrorPanel error={riskyCall.error} onRetry={riskyCall.retry} /> : null}
          {riskyHasData && !riskyError ? (
            <>
              <Banner tone="info" title="DoR Compliance" className="sy-rounds__banner">
                DoR met when team-agreed, risk-cleared, or a PM-approved rationale for skipping the review round is
                documented. If the story changes later, MindMerge marks the earlier agreement as stale so outdated
                intent is not silently reused.
              </Banner>
              {truncatedNotice}
              {!sprintsAvailable ? (
                <Banner tone="warning" title="Sprint data is not available" className="sy-rounds__banner">
                  Jira did not return sprint information. This usually means these projects have no Scrum board.
                  Readiness is still shown below.
                </Banner>
              ) : null}
              {/* Summary first: the PM sees sprint health at a glance. Each card
                  filters the table below; the selected one is highlighted. */}
              <div className="sy-sprint-cards" role="group" aria-label="Sprint readiness summary">
                {[
                  { key: 'active', title: 'Current sprint', data: sprintSummary.active },
                  { key: 'future', title: 'Upcoming sprint', data: sprintSummary.future },
                  { key: 'backlog', title: 'Backlog', data: sprintSummary.backlog },
                ].map((card) => (
                  <button
                    key={card.key}
                    type="button"
                    aria-pressed={sprintFilter === card.key}
                    className={sprintFilter === card.key ? 'sy-sprint-card sy-sprint-card--active' : 'sy-sprint-card'}
                    onClick={() => setSprintFilter(card.key)}
                  >
                    <span className="sy-sprint-card__title">{card.title}</span>
                    <span className="sy-sprint-card__count">
                      {`${card.data.total} ${card.data.total === 1 ? 'story' : 'stories'}`}
                    </span>
                    <span className="sy-sprint-card__split">
                      {`${card.data.met} DoR met · `}
                      {card.data.notMet > 0 ? <strong>{`${card.data.notMet} not met`}</strong> : '0 not met'}
                    </span>
                  </button>
                ))}
              </div>
              <Card className="sy-rounds__group">
                <div className="sy-rounds__group-head">
                  <h2>Definition of Ready by story</h2>
                </div>
                <StoryTable
                  stories={riskyStories}
                  filters={sprintFilters}
                  filterValue={sprintFilter}
                  onFilterChange={setSprintFilter}
                  groupOf={sprintGroupOf}
                  caption="Stories with their sprint and Definition of Ready"
                  emptyText={
                    sprintFilter === 'backlog'
                      ? 'No backlog stories.'
                      : 'No stories in a sprint match this filter. Choose Backlog to see stories not yet planned.'
                  }
                />
              </Card>
            </>
          ) : null}
        </div>
      ) : tab === 'worth' ? (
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
              {truncatedNotice}
              <Card className="sy-rounds__group">
                <div className="sy-rounds__group-head">
                  {/* The count moved here from the old page subtitle. Scoring uses simple rules, no AI. */}
                  <h2>{`${riskyStories.length} open ${riskyStories.length === 1 ? 'story' : 'stories'} ranked by risk`}</h2>
                  <Chip tone="warning" symbol="">{`Score ${threshold}+ recommends a round`}</Chip>
                </div>
                <StoryTable
                  stories={riskyStories}
                  filters={worthFilters}
                  renderActions={renderWorthActions}
                  canDismiss={Boolean(riskyCall.data && riskyCall.data.canDismiss)}
                  onDismissAiSuggestion={handleDismissAiSuggestion}
                  caption="Open stories ranked by risk score"
                  emptyText="No stories match this filter."
                />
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
