import { useEffect, useId, useRef } from 'react';
import { router } from '@forge/bridge';
import Button from './Button';
import Chip from './Chip';
import { statusTagOf } from '../lib/storyStatus';

/**
 * Details of one story from the Rounds tables: everything that does not fit
 * in a table row (risk reasons with points, skip reason, sprint, DoR) plus
 * every action. Built on the native <dialog> like ConfirmDialog, so Escape,
 * the backdrop, focus trapping and inert page come for free.
 *
 * Props:
 *  - story: the story row, or null when closed
 *  - group: optional { label, tone } DoR state (Sprint readiness tab)
 *  - actions: optional buttons for this story (Start round, Skip, Open...)
 *  - onClose: () => void
 */
export default function StoryDetailsDialog({ story, group, canDismiss = false, onDismissAiSuggestion, onClose }) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const titleId = useId();
  const open = Boolean(story);

  // Keep the native dialog in step with `open`, and return focus on close.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
      dialog.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    }
  }, [open]);

  // If the page unmounts while open (e.g. an action navigated away), close it.
  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
    },
    [],
  );

  const reasons = story && Array.isArray(story.reasons) ? story.reasons : [];
  const tag = story ? statusTagOf(story) : null;
  const skipReason =
    story && story.readiness && story.readiness.status === 'SKIPPED' ? story.readiness.reason : '';

  return (
    <dialog
      ref={dialogRef}
      className="sy-dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(event) => {
        // Escape: let the parent's state decide, so it stays the single source of truth.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose(); // backdrop click
      }}
    >
      {story ? (
        <div className="sy-dialog__panel">
          <h2 id={titleId} className="sy-dialog__title">
            {`${story.key} · ${story.title}`}
          </h2>
          <div className="sy-dialog__body sy-story-details">
            <dl className="sy-story-details__facts">
              <div>
                <dt>Risk score</dt>
                <dd>{story.score}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <Chip tone={tag.tone} symbol="">
                    {tag.label}
                  </Chip>
                </dd>
              </div>
              {group ? (
                <div>
                  <dt>Definition of Ready</dt>
                  <dd>
                    <Chip tone={group.tone} symbol="">
                      {group.label}
                    </Chip>
                  </dd>
                </div>
              ) : null}
            </dl>

            <h3 className="sy-story-details__heading">Why it scored this</h3>
            {reasons.length > 0 ? (
              <ul className="sy-story-details__reasons">
                {reasons.map((r) => (
                  <li key={r.code}>
                    <span>{r.label}</span>
                    <strong>{`+${r.points}`}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No warning signs found.</p>
            )}

            {Array.isArray(story.aiSuggestions) && story.aiSuggestions.length > 0 ? (
              <div className="sy-ai-suggestions">
                {story.score < story.threshold ? (
                  <p className="sy-story-table__ai-amber">
                    Rules didn&apos;t flag this story. AI found possible gaps.
                  </p>
                ) : null}
                {story.aiSuggestions.map((ai) => (
                  <div key={ai.index} className="sy-ai-suggestion">
                    <div className="sy-ai-suggestion__head">
                      <span className="sy-ai-suggestion__badge">AI suggestion</span>
                      <strong className="sy-ai-suggestion__label">{ai.label}</strong>
                      {canDismiss && onDismissAiSuggestion ? (
                        <button
                          type="button"
                          className="sy-ai-suggestion__dismiss"
                          onClick={() => onDismissAiSuggestion(story.key, ai.index)}
                        >
                          Dismiss
                        </button>
                      ) : null}
                    </div>
                    <p className="sy-ai-suggestion__reason">{ai.reason}</p>
                    <p className="sy-ai-suggestion__note">Advice only · doesn&apos;t change the risk score</p>
                  </div>
                ))}
              </div>
            ) : null}

            {skipReason ? (
              <>
                <h3 className="sy-story-details__heading">PM&apos;s reason for skipping</h3>
                <p>{skipReason}</p>
              </>
            ) : null}

            {story.readiness && story.readiness.status === 'OUT_OF_DATE' ? (
              <p className="sy-story-details__note">
                The story changed after the team agreed, so MindMerge marked the earlier agreement as stale. Run a
                new alignment before relying on it.
              </p>
            ) : null}
          </div>
          <div className="sy-dialog__footer">
            {story.key ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  try {
                    Promise.resolve(router.open({ target: 'issue', issueKey: story.key })).catch(() => {});
                  } catch (_err) {
                    // Ignore navigation errors in preview/non-Jira contexts.
                  }
                }}
              >
                Open issue in Jira
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
