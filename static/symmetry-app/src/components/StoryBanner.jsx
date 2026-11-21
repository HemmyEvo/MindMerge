import '../styles/StoryBanner.css';
import Chip from './Chip';
import { chipToneFor } from '../lib/tagTone';

/**
 * Story banner at the top of the round detail: issue key, summary, tags, and
 * an optional description slot. If the round state has no summary, the parent
 * passes only the key and tags.
 *
 * Props:
 *  - issueKey: shown in the monospace font
 *  - summary: story title (optional)
 *  - tags: [{ text, tone }] shown as chips (tone: blue, green, red, amber, ai, grey)
 *  - children: extra text (optional)
 */
export default function StoryBanner({ issueKey, summary, tags = [], children }) {
  const list = Array.isArray(tags) ? tags.filter((t) => t && t.text) : [];
  return (
    <section className="sy-story" aria-label="Story">
      <div className="sy-story__top">
        <span className="sy-story__key">{issueKey}</span>
        {list.map((tag, index) => (
          <Chip key={`${tag.text}-${index}`} tone={chipToneFor(tag.tone)}>
            {tag.text}
          </Chip>
        ))}
      </div>
      {summary ? <h2 className="sy-story__summary">{summary}</h2> : null}
      {children ? <div className="sy-story__body">{children}</div> : null}
    </section>
  );
}
