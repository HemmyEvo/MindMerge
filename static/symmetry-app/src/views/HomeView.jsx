import { useEffect, useMemo } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import FeatureCard from '../components/FeatureCard';
import Hero from '../components/Hero';
import MetricTile from '../components/MetricTile';
// Named lucide-react imports only (decorative icons for the cards and tiles).
import { Activity, ClipboardCheck, Eye, FlaskConical, Gavel, Hourglass, PenLine } from 'lucide-react';
import Spinner from '../components/Spinner';
import { listAllMyRounds } from '../api/resolvers';
import { useNow } from '../hooks/useNow';
import { useResolverCall } from '../hooks/useResolverCall';
import { computeHomeMetrics, recentRounds } from '../lib/homeMetrics';
import { formatUpdated } from '../lib/relativeTime';
import { chipFor } from '../lib/roundList';
import '../styles/HomeView.css';

/** Countdown text only needs a coarse refresh (it shows minutes and seconds left). */
const TICK_MS = 30000;

/** How many rounds the "Recent rounds" list shows (R-GP-25.17). */
const RECENT_LIMIT = 5;

/** Short text for the "How it works" card. */
const STEPS = [
  { name: 'Prepare', text: 'The PM picks a story and Mindmerge drafts scenario questions.' },
  { name: 'Answer', text: 'Each player answers privately. Nobody sees other answers yet.' },
  { name: 'Reveal', text: 'Answers are grouped by expected outcome, side by side.' },
  { name: 'Agree', text: 'The team settles differences and the PM approves examples.' },
  { name: 'Verify', text: 'Tests and bugs are checked against the agreed examples.' },
];

/** One recent round as a row. The issue key is the keyboard friendly button. */
function RecentRow({ round, nowMs, onOpen }) {
  const chip = chipFor(round, nowMs);
  const updated = formatUpdated(round.updatedAt, nowMs);
  return (
    <li className="sy-home-recent__row">
      <Button
        variant="subtle"
        className="sy-home-recent__key"
        onClick={() => onOpen(round.issueKey)}
        aria-label={`Open round ${round.issueKey}`}
      >
        {round.issueKey}
      </Button>
      <Chip tone={chip.tone}>{chip.label}</Chip>
      {chip.yourTurn ? (
        <Chip tone="brand" symbol={'\u2605'}>
          Your turn
        </Chip>
      ) : null}
      {updated ? <span className="sy-home-recent__updated">{updated}</span> : null}
    </li>
  );
}

/**
 * Home dashboard (R-GP-25.16 to 25.18): hero with three feature cards,
 * "Team activity" counts, the 5 most recent rounds, and a short
 * "How it works". The full list and filters live on the Rounds page.
 *
 * @param {object} props
 * @param {(name: string, params?: object) => void} props.navigate
 * @param {string} [props.notice] message shown above the hero, e.g. for an unknown route
 */
export default function HomeView({ navigate, notice }) {
  const { status, data, error, run, retry } = useResolverCall(listAllMyRounds);
  // Refreshes "updated x min ago" text twice a minute.
  const now = useNow(TICK_MS);

  // Load on open, and again whenever the tab becomes visible.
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
  const metrics = useMemo(() => computeHomeMetrics(rounds), [rounds]);
  const recent = useMemo(() => recentRounds(rounds, RECENT_LIMIT), [rounds]);

  const openRound = (issueKey) => navigate('round', { issueKey });

  // A reload keeps the old data on screen; the spinner is for the first load.
  const hasData = data !== null && data !== undefined;
  const isLoading = (status === 'idle' || status === 'loading') && !hasData;
  const showError = status === 'error';
  const showData = hasData && !showError;

  // No invented numbers: "-" until real counts exist.
  const value = (n) => (showData ? n : '-');

  return (
    <section>
      {notice ? <Banner tone="info" className="sy-home__banner">{notice}</Banner> : null}

      <Hero title="Mindmerge for Jira" lead="Align intent. Verify execution.">
        <FeatureCard
          icon={ClipboardCheck}
          title="Story Check"
          text="Start a blind round to find hidden disagreements before building."
          onOpen={() => navigate('start')}
        />
        <FeatureCard
          icon={FlaskConical}
          title="Test Check"
          text="Match reported tests against the agreed examples."
          onOpen={() => navigate('testCheck')}
        />
        <FeatureCard
          icon={Gavel}
          title="MindMerge Challenge"
          text="Try a full round in under a minute. Nothing touches real issues."
          onOpen={() => navigate('judge')}
        />
      </Hero>

      <section className="sy-home__section" aria-labelledby="sy-home-activity-title">
        <h2 id="sy-home-activity-title" className="sy-home__section-title">
          Team activity
        </h2>
        <div className="sy-home__metrics">
          <MetricTile icon={Activity} label="In progress" value={value(metrics.inProgress)} />
          <MetricTile icon={PenLine} label="Needs my answer" value={value(metrics.needsMyAnswer)} />
          <MetricTile icon={Eye} label="Ready to review" value={value(metrics.readyToReview)} />
          <MetricTile icon={Hourglass} label="Preparing" value={value(metrics.preparing)} />
        </div>
      </section>

      {showData && truncated ? (
        <Banner tone="warning" title="This data may be incomplete" className="sy-home__banner">
          Some rounds may be missing, so the counts and list can be low. Open the Rounds page to find a round by
          its issue key.
        </Banner>
      ) : null}

      <section className="sy-home__section" aria-labelledby="sy-home-recent-title">
        <div className="sy-home__section-head">
          <h2 id="sy-home-recent-title" className="sy-home__section-title">
            Recent rounds
          </h2>
          <Button variant="subtle" onClick={() => navigate('rounds')}>
            View all rounds
          </Button>
        </div>

        {isLoading ? (
          <div className="sy-home__loading">
            <Spinner label="Loading your rounds" />
          </div>
        ) : null}

        {showError ? <ErrorPanel error={error} onRetry={retry} /> : null}

        {showData && rounds.length === 0 ? (
          <EmptyState
            title="No rounds yet"
            symbol={'\u25C7'}
            action={
              <Button variant="primary" onClick={() => navigate('start')}>
                Start a round
              </Button>
            }
          >
            Rounds you start, or are invited to, appear here.
          </EmptyState>
        ) : null}

        {showData && recent.length > 0 ? (
          <Card as="div" className="sy-home-recent">
            <ul className="sy-home-recent__list" aria-label="Recent rounds">
              {recent.map((round) => (
                <RecentRow key={round.issueKey} round={round} nowMs={now} onOpen={openRound} />
              ))}
            </ul>
          </Card>
        ) : null}
      </section>

      <Card as="section" className="sy-home__how" aria-labelledby="sy-home-how-title">
        <h2 id="sy-home-how-title" className="sy-home__section-title">
          How it works
        </h2>
        <ol className="sy-home__steps">
          {STEPS.map((step) => (
            <li key={step.name} className="sy-home__step">
              <strong className="sy-home__step-name">{step.name}</strong>
              <span className="sy-home__step-text">{step.text}</span>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
