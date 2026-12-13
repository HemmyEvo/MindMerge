import { JUDGE_ISSUE_KEY, SAMPLE_PAGES, SAMPLE_PAST_BUGS, buildSampleStory } from './sampleStory';

/**
 * Bundled sample context for Judge Mode (R-RE-2.7).
 *
 * HOOK POINT: contextService.getContext() returns this object when
 * mode === 'JUDGE', so Judge Mode needs zero Jira setup and never touches
 * Jira or Confluence. The data lives in sampleStory.js; the SHAPE must stay
 * identical to buildContext()'s output:
 * { story, pages, pastBugs, warnings, source, source_ref }.
 */
export function getJudgeSampleContext() {
  return {
    story: buildSampleStory(),
    pages: SAMPLE_PAGES.map((p) => ({ ...p })),
    // Copies, so callers can never mutate the shared sample data.
    pastBugs: SAMPLE_PAST_BUGS.map((bug) => ({ ...bug, components: [...bug.components], labels: [...bug.labels] })),
    warnings: [],
    source: 'SAMPLE',
    source_ref: JUDGE_ISSUE_KEY,
  };
}
