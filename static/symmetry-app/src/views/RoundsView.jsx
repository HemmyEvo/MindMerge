import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import Chip from '../components/Chip';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import PageHead from '../components/PageHead';
import SkipReasonModal from '../components/SkipReasonModal';
import Spinner from '../components/Spinner';
import StoryTable from '../components/StoryTable';
import { dismissAiSuggestion, listRiskyStories, skipRound, unskipRound } from '../api/resolvers';
import { useResolverCall } from '../hooks/useResolverCall';
import '../styles/RoundsView.css';

/** Number of stories fetched per batch. */
const RISKY_BATCH_SIZE = 25;

/**
 * Module-level stale-while-revalidate cache for the Rounds page.
 * Returning to Rounds renders cached stories immediately (0 ms) while
 * refreshing silently in the background.
 */
let cachedRoundsData = null;
let cachedExtraStories = [];
let cachedExtraToken = undefined;

/**
 * Rounds page ("Stories worth a round"): scores open Jira stories with
 * simple rules, surfaces AI-spotted gaps without changing scores, and lets
 * the PM start, open, or skip a round.
 *
 * @param {object} props
 * @param {(name: string, params?: object) => void} props.navigate
 */
export default function RoundsView({ navigate }) {
  const riskyCall = useResolverCall(listRiskyStories);
  const [skipBusy, setSkipBusy] = useState('');
  const [skipError, setSkipError] = useState(null);
  const [skipTarget, setSkipTarget] = useState('');
  const [extraStories, setExtraStories] = useState(() => cachedExtraStories);
  const [extraToken, setExtraToken] = useState(() => cachedExtraToken);
  const [loadingMore, setLoadingMore] = useState(false);

  const { run: runRisky } = riskyCall;

  // Keep module-level cache in sync with the latest server response.
  useEffect(() => {
    if (riskyCall.data) {
      cachedRoundsData = riskyCall.data;
    }
  }, [riskyCall.data]);

  useEffect(() => {
    cachedExtraStories = extraStories;
    cachedExtraToken = extraToken;
  }, [extraStories, extraToken]);

  // Load first 25 stories on open, and refresh on tab visibility.
  useEffect(() => {
    runRisky({ limit: RISKY_BATCH_SIZE });
    const onVisible = () => {
      if (!document.hidden) {
        setExtraStories([]);
        setExtraToken(undefined);
        runRisky({ limit: RISKY_BATCH_SIZE });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [runRisky]);

  const effectiveData = riskyCall.data || cachedRoundsData;

  const riskyStories = useMemo(() => {
    const firstBatch = effectiveData && Array.isArray(effectiveData.stories) ? effectiveData.stories : [];
    if (extraStories.length === 0) return firstBatch;
    const byKey = new Map();
    for (const s of firstBatch) byKey.set(s.key, s);
    for (const s of extraStories) byKey.set(s.key, s);
    return [...byKey.values()].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  }, [effectiveData, extraStories]);

  const nextPageToken =
    extraToken !== undefined ? extraToken : (effectiveData && effectiveData.nextPageToken) || null;
  const threshold = (effectiveData && effectiveData.threshold) || 6;

  async function handleLoadMore() {
    if (!nextPageToken || loadingMore) return;
    setLoadingMore(true);
    const res = await listRiskyStories({ limit: RISKY_BATCH_SIZE, pageToken: nextPageToken });
    setLoadingMore(false);
    if (res.ok && res.result) {
      const batch = Array.isArray(res.result.stories) ? res.result.stories : [];
      setExtraStories((prev) => [...prev, ...batch]);
      setExtraToken(res.result.nextPageToken || null);
    }
  }

  const truncatedNotice = (
    <Banner tone="info" title="Review Coverage & Scope" className="sy-rounds__banner">
      {`Showing ${riskyStories.length} recently updated open ${riskyStories.length === 1 ? 'issue' : 'issues'}${
        nextPageToken ? ' (loaded in batches of 25). Click "Load 25 more" below for older stories.' : '.'
      }`}
    </Banner>
  );

  // Table filters. Memoized so the table's per-filter counts are not
  // recomputed on every render.
  const worthFilters = useMemo(
    () => [
      { value: 'all', label: 'All stories', test: () => true },
      { value: 'worth', label: 'Worth a round', test: (s) => s.score >= threshold || Boolean(s.roundId) },
      { value: 'low', label: 'Not needed', test: (s) => !(s.score >= threshold || Boolean(s.roundId)) },
      { value: 'skipped', label: 'Skipped by PM', test: (s) => s.readiness && s.readiness.status === 'SKIPPED' },
    ],
    [threshold],
  );

  const openRound = (issueKey) => navigate('round', { issueKey });
  const startRound = (issueKey) => navigate('start', issueKey ? { issue: issueKey } : undefined);

  const renderWorthActions = (s, { closeDetails } = {}) => {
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
        </>
      );
    }
    return (
      <Button variant="secondary" size="sm" onClick={() => startRound(s.key)}>
        Start anyway
      </Button>
    );
  };

  function refreshRisky() {
    setExtraStories([]);
    setExtraToken(undefined);
    runRisky({ limit: RISKY_BATCH_SIZE });
  }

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
    refreshRisky();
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
    refreshRisky();
  }

  async function handleDismissAiSuggestion(issueKey, index) {
    const res = await dismissAiSuggestion(issueKey, index);
    if (res.ok) {
      refreshRisky();
    }
  }

  const riskyHasData = effectiveData !== null && effectiveData !== undefined;
  const riskyLoading = (riskyCall.status === 'idle' || riskyCall.status === 'loading') && !riskyHasData;
  const riskyError = riskyCall.status === 'error' && !riskyHasData;

  const roundCloses = (effectiveData && effectiveData.roundCloses) || 'BEFORE_ESTIMATION';
  const discoverEyebrow =
    roundCloses === 'BEFORE_SPRINT_PLANNING'
      ? 'Discover · before sprint planning'
      : 'Discover · before estimation';

  return (
    <section>
      <PageHead
        eyebrow={discoverEyebrow}
        title="Stories worth a round"
        subtitle="Identify stories that need alignment, run rounds with your team, and confirm they meet the Definition of Ready before sprint planning. AI may point out gaps the rules miss, but it never changes a score."
      >
        <Button variant="secondary" onClick={() => navigate('settings')}>
          View risk rules
        </Button>
        <Button variant="primary" onClick={() => startRound()}>
          Start a round
        </Button>
      </PageHead>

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
              <h2>{`${riskyStories.length} open ${riskyStories.length === 1 ? 'story' : 'stories'} ranked by risk`}</h2>
              <Chip tone="warning" symbol="">{`Score ${threshold}+ recommends a round`}</Chip>
            </div>
            <StoryTable
              stories={riskyStories}
              filters={worthFilters}
              renderActions={renderWorthActions}
              canDismiss={Boolean(effectiveData && effectiveData.canDismiss)}
              onDismissAiSuggestion={handleDismissAiSuggestion}
              caption="Open stories ranked by risk score"
              emptyText="No stories match this filter."
            />
            {nextPageToken ? (
              <div className="sy-rounds__load-more">
                <Button variant="secondary" loading={loadingMore} onClick={handleLoadMore}>
                  Load 25 more
                </Button>
              </div>
            ) : null}
          </Card>
        </>
      ) : null}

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
