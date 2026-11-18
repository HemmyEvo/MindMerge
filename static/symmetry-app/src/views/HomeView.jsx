import { useEffect, useMemo, useState } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import FindByKey from '../components/FindByKey';
import RoundFilters, { EMPTY_FILTERS } from '../components/RoundFilters';
import Spinner from '../components/Spinner';
import { listAllMyRounds } from '../api/resolvers';
import { useNow } from '../hooks/useNow';
import { useResolverCall } from '../hooks/useResolverCall';
import { formatUpdated } from '../lib/relativeTime';
import { chipFor, filterRounds, projectOptions, sortRounds } from '../lib/roundList';
import { roleLabel } from '../shared/helpers';
import '../styles/HomeView.css';

/** Countdown text only needs a coarse refresh (it shows minutes and seconds left). */
const TICK_MS = 30000;

/**
 * Roles to show on a card: PM first (if the viewer is the PM), then the
 * invited player roles, without repeats.
 */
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
      className={['sy-home-card', chip.yourTurn ? 'sy-home-card--your-turn' : ''].filter(Boolean).join(' ')}
    >
      <div className="sy-home-card__top">
        <Button
          variant="subtle"
          className="sy-home-card__key"
          onClick={() => onOpen(round.issueKey)}
          aria-label={`Open round ${round.issueKey}`}
        >
          {round.issueKey}
        </Button>
        <Chip tone={chip.tone}>{chip.label}</Chip>
      </div>

      <ul className="sy-home-card__chips" aria-label="Your involvement">
        {chip.yourTurn ? (
          <li>
            <Chip tone="brand" symbol={'\u2605'} className="sy-home-card__turn">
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
        <p className={['sy-home-card__time', timeIsUp ? 'sy-home-card__time--up' : ''].filter(Boolean).join(' ')}>
          {chip.remainingText}
        </p>
      ) : null}

      {updated ? <p className="sy-home-card__updated">{updated}</p> : null}
    </Card>
  );
}

/**
 * Home / My rounds (R-GP-5.x). Lists every round the viewer is part of,
 * "Your turn" rounds first, with filters, an open-by-key box, and loading,
 * empty and error states (R-GP-4.14).
 *
 * @param {object} props
 * @param {(name: string, params?: object) => void} props.navigate
 * @param {string} [props.notice] message shown above the heading, e.g. for an unknown route
 */
export default function HomeView({ navigate, notice }) {
  const { status, data, error, run, retry } = useResolverCall(listAllMyRounds);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  // Refreshes countdowns and "updated x min ago" text twice a minute.
  const now = useNow(TICK_MS);

  // Load on open, and again whenever the tab becomes visible (R-GP-5.10).
  useEffect(() => {
    run();
    const onVisible = () => {
      if (!document.hidden) run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [run]);

  const rounds = useMemo(() => (data && Array.isArray(data.rounds) ? data.rounds : []), [data]);
  const truncated = Boolean(data && data.truncated === true);
  const projects = useMemo(() => projectOptions(rounds), [rounds]);
  // Filter first, then sort, so "Your turn" rounds are always on top.
  const visible = useMemo(() => sortRounds(filterRounds(rounds, filters)), [rounds, filters]);
  const yourTurnCount = useMemo(() => rounds.filter((r) => chipFor(r, now).yourTurn).length, [rounds, now]);

  const openRound = (issueKey) => navigate('round', { issueKey });
  const startRound = () => navigate('start');

  // A reload keeps the old list on screen; the spinner is for the first load.
  const hasData = data !== null && data !== undefined;
  const isLoading = (status === 'idle' || status === 'loading') && !hasData;
  const showError = status === 'error';
  const showList = hasData && !showError;

  return (
    <section>
      {notice ? <Banner tone="info" className="sy-home__banner">{notice}</Banner> : null}

      <header className="sy-home__hero">
        <h1 className="sy-home__hero-title">My rounds</h1>
        <p className="sy-home__intro">
          Build the right thing, the right way. Answer scenario questions privately, then see where your team
          really agrees.
        </p>
        {showList && rounds.length > 0 ? (
          <p className="sy-home__summary">
            <Chip tone="info" symbol="">
              {rounds.length === 1 ? '1 round' : `${rounds.length} rounds`}
            </Chip>
            {yourTurnCount > 0 ? (
              <Chip tone="brand" symbol={'\u2605'} className="sy-home-card__turn">
                {yourTurnCount === 1 ? '1 needs your answer' : `${yourTurnCount} need your answer`}
              </Chip>
            ) : null}
          </p>
        ) : null}
      </header>

      {isLoading ? (
        <div className="sy-home__loading">
          <Spinner label="Loading your rounds" />
        </div>
      ) : null}

      {showError ? <ErrorPanel error={error} onRetry={retry} /> : null}

      {showList && truncated ? (
        <Banner tone="warning" title="This list may be incomplete" className="sy-home__banner">
          Some rounds may be missing. Use the issue key box below to open a round directly.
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
            <ul className="sy-home__grid" aria-label="Your rounds">
              {visible.map((round) => (
                <RoundCard key={round.issueKey} round={round} nowMs={now} onOpen={openRound} />
              ))}
            </ul>
          ) : (
            <div className="sy-home__no-match">
              <p>No rounds match these filters.</p>
              <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                Clear filters
              </Button>
            </div>
          )}
        </>
      ) : null}

      <section className="sy-home__find" aria-labelledby="sy-home-find-title">
        <h2 id="sy-home-find-title" className="sy-home__find-title">
          Open a round by issue key
        </h2>
        <p className="sy-home__find-text">Use this to reach a finished round or one that is not in the list.</p>
        <FindByKey onOpen={openRound} label="Issue key" />
      </section>
    </section>
  );
}
