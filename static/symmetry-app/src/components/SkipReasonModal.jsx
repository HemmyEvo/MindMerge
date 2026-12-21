import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import '../styles/SkipReasonModal.css';

export const SKIP_REASONS = Object.freeze([
  'Already discussed in refinement',
  'Low business risk',
  'Covered by existing tests',
  'Urgent fix, agreed in person',
  'Spike or research story',
]);

const CUSTOM_VALUE = '__CUSTOM__';

/**
 * Modal dialog for picking a PM skip reason (shared by RoundsView table and StartRoundView).
 */
export default function SkipReasonModal({ open, issueKey, busy = false, onConfirm, onCancel }) {
  const [selected, setSelected] = useState(SKIP_REASONS[0]);
  const [customText, setCustomText] = useState('');

  useEffect(() => {
    if (open) {
      setSelected(SKIP_REASONS[0]);
      setCustomText('');
    }
  }, [open, issueKey]);

  const reason = selected === CUSTOM_VALUE ? customText.trim() : selected;
  const canConfirm = Boolean(reason);

  return (
    <ConfirmDialog
      open={open}
      title={issueKey ? `Skip intent alignment for ${issueKey}` : 'Skip intent alignment'}
      confirmLabel="Skip intent alignment"
      cancelLabel="Cancel"
      busy={busy}
      onCancel={onCancel}
      onConfirm={() => {
        if (canConfirm && typeof onConfirm === 'function') {
          onConfirm(reason);
        }
      }}
    >
      <div className="sy-skip-modal">
        <p className="sy-skip-modal__lead">
          Select why this story does not need an intent alignment right now:
        </p>
        <fieldset className="sy-skip-modal__list" disabled={busy}>
          <legend className="sy-sr-only">Skip reason</legend>
          {SKIP_REASONS.map((item) => {
            const checked = selected === item;
            return (
              <label
                key={item}
                className={checked ? 'sy-skip-modal__option sy-skip-modal__option--checked' : 'sy-skip-modal__option'}
              >
                <input
                  type="radio"
                  className="sy-sr-only"
                  name="sy-skip-reason"
                  value={item}
                  checked={checked}
                  onChange={() => setSelected(item)}
                />
                <span
                  className={checked ? 'sy-skip-modal__check sy-skip-modal__check--on' : 'sy-skip-modal__check'}
                  aria-hidden="true"
                >
                  {checked ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                </span>
                <span>{item}</span>
              </label>
            );
          })}

          <label
            className={
              selected === CUSTOM_VALUE
                ? 'sy-skip-modal__option sy-skip-modal__option--checked'
                : 'sy-skip-modal__option'
            }
          >
            <input
              type="radio"
              className="sy-sr-only"
              name="sy-skip-reason"
              value={CUSTOM_VALUE}
              checked={selected === CUSTOM_VALUE}
              onChange={() => setSelected(CUSTOM_VALUE)}
            />
            <span
              className={
                selected === CUSTOM_VALUE ? 'sy-skip-modal__check sy-skip-modal__check--on' : 'sy-skip-modal__check'
              }
              aria-hidden="true"
            >
              {selected === CUSTOM_VALUE ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
            </span>
            <span>Other (write your own reason)</span>
          </label>
        </fieldset>

        {selected === CUSTOM_VALUE ? (
          <textarea
            className="sy-skip-modal__custom"
            rows={2}
            maxLength={200}
            disabled={busy}
            placeholder="Enter the reason for skipping this alignment..."
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
          />
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
