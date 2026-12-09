import '../styles/StoryBanner.css';
import Chip from './Chip';
import { chipToneFor } from '../lib/tagTone';

const READINESS_MAP = {
  NEEDS_ROUND: { label: 'Needs a round', tone: 'amber' },
  ROUND_OPEN: { label: 'Round in progress', tone: 'blue' },
  AGREED: { label: 'Agreed · ready to estimate', tone: 'green' },
  NOT_NEEDED: { label: 'Not needed', tone: 'green' },
  SKIPPED: { label: 'Skipped by PM', tone: 'grey' },
  OUT_OF_DATE: { label: 'Out of date', tone: 'red' },
};

/**
 * Story banner at the top of the round detail: issue key, summary, tags,
 * optional Ready check chip, and an optional description slot.
 */
export default function StoryBanner({ issueKey, summary, tags = [], readiness = null, children }) {
  const list = Array.isArray(tags) ? tags.filter((t) => t && t.text) : [];
  const readyMeta = readiness && readiness.status ? READINESS_MAP[readiness.status] : null;
  return (
    <section className="sy-story" aria-label="Story">
      <div className="sy-story__top">
        <span className="sy-story__key">{issueKey}</span>
        {list.map((tag, index) => (
          <Chip key={`${tag.text}-${index}`} tone={chipToneFor(tag.tone)}>
            {tag.text}
          </Chip>
        ))}
        {readyMeta ? (
          <Chip
            tone={chipToneFor(readyMeta.tone)}
            title={readiness.reason ? `Reason: ${readiness.reason}` : undefined}
          >
            {`Ready check: ${readyMeta.label}`}
          </Chip>
        ) : null}
      </div>
      {summary ? <h2 className="sy-story__summary">{summary}</h2> : null}
      {children ? <div className="sy-story__body">{children}</div> : null}
    </section>
  );
}
