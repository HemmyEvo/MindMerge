import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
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
import { statusLabel } from '../shared/helpers';
import { statusTagOf } from '../lib/storyStatus';
import '../styles/RoundsView.css';

/** Number of stories fetched per batch. */
const RISKY_BATCH_SIZE = 25;
/** Cap for automatic background loading. */
const MAX_AUTO_STORIES = 200;

/**
 * Module-level stale-while-revalidate cache for the Rounds page.
 * Returning to Rounds renders cached stories immediately (0 ms) while
 * refreshing silently in the background.
 */
let cachedRoundsData = null;
let cachedExtraStories = [];
let cachedExtraToken = undefined;
let cachedFetchedAt = 0;
const STALE_MS = 60_000;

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

  const { run: runRisky } = riskyCall;

  // Keep module-level cache in sync with the latest server response.
  useEffect(() => {
    if (riskyCall.data) {
      cachedRoundsData = riskyCall.data;
      cachedFetchedAt = Date.now();
    }
  }, [riskyCall.data]);

  useEffect(() => {
    cachedExtraStories = extraStories;
    cachedExtraToken = extraToken;
  }, [extraStories, extraToken]);

  // Load first 25 stories on open if cache is empty/stale.
  // Never wipe already-loaded batches on tab focus so highest-risk stories stay at the top.
  useEffect(() => {
    if (!cachedRoundsData || Date.now() - cachedFetchedAt > STALE_MS) {
      runRisky({ limit: RISKY_BATCH_SIZE });
    }
    const onVisible = () => {
      if (!document.hidden && Date.now() - cachedFetchedAt > STALE_MS) {
        runRisky({ limit: RISKY_BATCH_SIZE });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [runRisky]);

  const effectiveData = riskyCall.data || cachedRoundsData;

  const riskyStories = useMemo(() => {
    const firstBatch = effectiveData && Array.isArray(effectiveData.stories) ? effectiveData.stories : [];
    const byKey = new Map();
    for (const s of extraStories) byKey.set(s.key, s);
    for (const s of firstBatch) byKey.set(s.key, s);
    return [...byKey.values()].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  }, [effectiveData, extraStories]);

  const nextPageToken =
    extraToken !== undefined ? extraToken : (effectiveData && effectiveData.nextPageToken) || null;
  const threshold = (effectiveData && effectiveData.threshold) || 6;

  // Automatically fetch remaining 25-story batches in the background (up to MAX_AUTO_STORIES)
  // so the user never has to click "Load more".
  useEffect(() => {
    if (!nextPageToken || riskyStories.length >= MAX_AUTO_STORIES) return undefined;
    let cancelled = false;
    listRiskyStories({ limit: RISKY_BATCH_SIZE, pageToken: nextPageToken }).then((res) => {
      if (cancelled) return;
      if (res.ok && res.result) {
        const batch = Array.isArray(res.result.stories) ? res.result.stories : [];
        setExtraStories((prev) => [...prev, ...batch]);
        setExtraToken(res.result.nextPageToken || null);
      } else {
        setExtraToken(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [nextPageToken, riskyStories.length]);

  // Table filters. Memoized so the table's per-filter counts are not
  // recomputed on every render.
  const worthFilters = useMemo(
    () => [
      { value: 'all', label: 'All stories', test: () => true },
      { value: 'worth', label: 'Needs alignment', test: (s) => s.score >= threshold || Boolean(s.roundId) },
      { value: 'low', label: 'Not needed', test: (s) => !(s.score >= threshold || Boolean(s.roundId)) },
      { value: 'skipped', label: 'Alignment skipped', test: (s) => s.readiness && s.readiness.status === 'SKIPPED' },
    ],
    [threshold],
  );

  const openRound = (issueKey) => navigate('round', { issueKey });
  const startRound = (issueKey) => navigate('start', issueKey ? { issue: issueKey } : undefined);

  const renderWorthActions = (s, { closeDetails } = {}) => {
    const busy = skipBusy === s.key;
    if (s.roundId) {
      const label = s.roundStatus ? statusLabel(s.roundStatus) : statusTagOf(s).label;
      return (
        <Button variant="primary" size="sm" onClick={() => openRound(s.key)}>
          {label} <ArrowRight size={14} aria-hidden="true" />
        </Button>
      );
    }
    if (s.readiness && s.readiness.status === 'SKIPPED') {
      return (
        <Button variant="primary" size="sm" loading={busy} onClick={() => handleUnskip(s.key)}>
          Undo skip
        </Button>
      );
    }
    if (s.needsRound) {
      return (
        <>
          <Button variant="primary" size="sm" onClick={() => startRound(s.key)}>
            Start alignment <ArrowRight size={14} aria-hidden="true" />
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
      <Button variant="primary" size="sm" onClick={() => startRound(s.key)}>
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
        title="Stories to align"
        subtitle="Identify stories that need alignment, run intent alignments with your team, and confirm they meet the Definition of Ready before sprint planning. AI may point out gaps the rules miss, but it never changes a score."
      >
        <Button variant="secondary" onClick={() => navigate('settings')}>
          View risk rules
        </Button>
        <Button variant="primary" onClick={() => startRound()}>
          Start alignment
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
              Start alignment
            </Button>
          }
        >
          Open Jira stories appear here ranked by risk score.
        </EmptyState>
      ) : null}
      {riskyHasData && !riskyError && riskyStories.length > 0 ? (
        <Card className="sy-rounds__group">
          <div className="sy-rounds__group-head">
            <h2>Open stories ranked by risk</h2>
            <div className="sy-rounds__group-meta">
              {nextPageToken && riskyStories.length < MAX_AUTO_STORIES ? (
                <Chip tone="neutral" symbol="">Loading more stories…</Chip>
              ) : null}
              <Chip tone="warning" symbol="">{`Score ${threshold}+ recommends an alignment`}</Chip>
            </div>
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
        </Card>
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
