import { useEffect, useMemo } from 'react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import FeatureCard from '../components/FeatureCard';
import MetricTile from '../components/MetricTile';
// Named lucide-react imports only (decorative icons for the cards and tiles).
import { Activity, ArrowRight, ClipboardCheck, Eye, FlaskConical, Hourglass, PenLine } from 'lucide-react';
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

/** Target Atlassian integrations shown in the Home card (v19). */
const INTEGRATIONS = ['Forge', 'Jira', 'Rovo agent', 'MCP tools', 'Confluence linked pages', 'Teamwork Graph'];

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

      <section className="sy-hero sy-hero--flagship" aria-labelledby="sy-home-hero-title">
        <div>
          <span className="sy-hero__eyebrow">For teams building with AI coding agents</span>
          <h1 id="sy-home-hero-title" className="sy-hero__headline">
            Different minds.
            <br />
            <span className="sy-hero__accent">One intent.</span>
          </h1>
          <p className="sy-hero__lead">
            The Human-AI Intent Guardrail. Uncover hidden misunderstandings before they become costly defects.
          </p>
          <p className="sy-hero__promise">
            AI makes software development faster. MindMerge makes sure we’re building the right thing.
          </p>
          <div className="sy-hero__actions">
            <Button variant="primary" onClick={() => navigate('rounds')}>
              See stories to align <ArrowRight size={16} aria-hidden="true" />
            </Button>
            <Button variant="secondary" onClick={() => navigate('judge')}>
              Try the 60-second challenge
            </Button>
          </div>
        </div>

        <div className="sy-merge-hero">
          <span className="sy-merge-hero__label">How MindMerge works</span>
          <div className="sy-mind-grid">
            <div className="sy-mind-grid__item">
              <span className="sy-mind-grid__badge">PM</span>
              Product
            </div>
            <div className="sy-mind-grid__item">
              <span className="sy-mind-grid__badge">DEV</span>
              Engineering
            </div>
            <div className="sy-mind-grid__item">
              <span className="sy-mind-grid__badge">QA</span>
              Quality
            </div>
            <div className="sy-mind-grid__item sy-mind-grid__item--ai">
              <span className="sy-mind-grid__badge">AI</span>
              Coding agent
            </div>
          </div>
          <svg viewBox="0 0 400 72" preserveAspectRatio="none" className="sy-merge-lines" aria-hidden="true">
            <path
              d="M50 0V16Q50 28 65 28H185Q200 28 200 48M150 0V12Q150 22 165 22H185Q200 22 200 48M250 0V12Q250 22 235 22H215Q200 22 200 48M350 0V16Q350 28 335 28H215Q200 28 200 48"
              fill="none"
              stroke="#91A9E6"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
            />
            <path d="M200 48V72" stroke="#087F8C" strokeWidth="3" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="sy-merge-result">
            <small className="inline-flex items-center gap-1">
              REVEAL <ArrowRight size={12} aria-hidden="true" /> MERGE
            </small>
            <strong>One approved intent</strong>
            <span>Approved by the PM · saved to the story, versioned</span>
          </div>
        </div>
      </section>

      <section className="sy-home__section" aria-labelledby="sy-home-steps-title">
        <h2 id="sy-home-steps-title" className="sy-home__section-title">
          From story to tests, in three steps
        </h2>
        <div className="sy-home__steps-grid">
          <FeatureCard
            icon={ClipboardCheck}
            title="01 · Discover"
            text="Scores Ready stories, suggests the risky ones, points out gaps the rules miss, and asks the questions nobody asked."
            onOpen={() => navigate('rounds')}
          />
          <FeatureCard
            icon={Eye}
            title="02 · Answer, reveal, merge"
            text="Before estimation, everyone answers privately. See where you differ, then the PM approves one agreement."
            onOpen={() => navigate('start')}
          />
          <FeatureCard
            icon={FlaskConical}
            title="03 · Verify"
            text="After coding, flags the AI agent’s tests that don’t match what the team agreed."
            onOpen={() => navigate('testCheck')}
          />
        </div>
      </section>

      <section className="sy-home__section" aria-labelledby="sy-home-activity-title">
        <h2 id="sy-home-activity-title" className="sy-home__section-title">
          Team activity
        </h2>
        <div className="sy-home__metrics">
          <MetricTile icon={Activity} label="Answering" value={value(metrics.inProgress)} />
          <MetricTile icon={PenLine} label="Your turn" value={value(metrics.needsMyAnswer)} />
          <MetricTile icon={Eye} label="Ready to reveal" value={value(metrics.readyToReview)} />
          <MetricTile icon={Hourglass} label="Preparing" value={value(metrics.preparing)} />
        </div>
      </section>

      {showData && truncated ? (
        <Banner tone="warning" title="This data may be incomplete" className="sy-home__banner">
          Some intent alignments may be missing, so the counts and list can be low. Open the Intent Alignments page to find an alignment by
          its issue key.
        </Banner>
      ) : null}

      <section className="sy-home__section" aria-labelledby="sy-home-recent-title">
        <div className="sy-home__section-head">
          <h2 id="sy-home-recent-title" className="sy-home__section-title">
            Recent alignments
          </h2>
          <Button variant="subtle" onClick={() => navigate('rounds')}>
            View all alignments
          </Button>
        </div>

        {isLoading ? (
          <div className="sy-home__loading">
            <Spinner label="Loading your alignments" />
          </div>
        ) : null}

        {showError ? <ErrorPanel error={error} onRetry={retry} /> : null}

        {showData && rounds.length === 0 ? (
          <EmptyState
            title="No alignments yet"
            symbol={'\u25C7'}
            action={
              <Button variant="primary" onClick={() => navigate('start')}>
                Start intent alignment
              </Button>
            }
          >
            Intent alignments you start, or are invited to, appear here.
          </EmptyState>
        ) : null}

        {showData && recent.length > 0 ? (
          <Card as="div" className="sy-home-recent">
            <ul className="sy-home-recent__list" aria-label="Recent alignments">
              {recent.map((round) => (
                <RecentRow key={round.issueKey} round={round} nowMs={now} onOpen={openRound} />
              ))}
            </ul>
          </Card>
        ) : null}
      </section>

      <Card as="section" className="sy-home__how" aria-labelledby="sy-home-how-title">
        <h2 id="sy-home-how-title" className="sy-home__section-title">
          Atlassian integrations
        </h2>
        <div className="sy-home__integrations">
          {INTEGRATIONS.map((name) => (
            <Chip key={name} tone="grey" symbol="">
              {name}
            </Chip>
          ))}
        </div>
        <p className="sy-home__integrations-note">
          Explore a Jira story alignment, or take the 90-second MindMerge Challenge yourself.
        </p>
      </Card>
    </section>
  );
}
