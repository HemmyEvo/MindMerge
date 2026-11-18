import { useEffect, useId, useRef } from 'react';

// Selector for controls that can take focus inside the dialog.
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal confirmation dialog built on the native <dialog> element (R-GP-4.8).
 *
 * Why native: showModal() makes the rest of the page inert, traps Tab inside
 * the dialog, and draws the ::backdrop for us.
 *
 * The parent owns the state. This component only mirrors the `open` prop:
 *  - Escape and the Cancel button call `onCancel`; the parent sets open=false.
 *  - A click on the backdrop also calls `onCancel`.
 *  - While `busy` is true, every way of closing is ignored.
 *
 * Props:
 *  open          boolean   whether the dialog is shown
 *  title         string    heading text (also the accessible name)
 *  children      node      body content; may contain form controls
 *  confirmLabel  string    confirm button text (default "Confirm")
 *  cancelLabel   string    cancel button text (default "Cancel")
 *  tone          'default' | 'danger'   danger styles the confirm button red
 *  onConfirm     () => void
 *  onCancel      () => void
 *  busy          boolean   disables both buttons and shows "Working..."
 *
 * Button classes (sy-btn, sy-btn--primary, sy-btn--secondary, sy-btn--danger)
 * are defined in styles/components.css (task 5.2).
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  onConfirm,
  onCancel,
  busy = false,
}) {
  const dialogRef = useRef(null);
  // The element that had focus before the dialog opened, so we can return to it.
  const openerRef = useRef(null);
  const titleId = useId();

  function restoreFocus() {
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
      opener.focus();
    }
  }

  // Keep the native dialog in step with the `open` prop.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
      // Move focus to the first control in the body; fall back to the dialog.
      const first = dialog.querySelector(FOCUSABLE);
      (first || dialog).focus();
    } else if (!open && dialog.open) {
      dialog.close();
      restoreFocus();
    }
  }, [open]);

  // If the component unmounts while open, close and give focus back.
  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
      restoreFocus();
    },
    [],
  );

  // Fired by Escape. Stop the browser from closing it itself so the parent's
  // `open` state stays the single source of truth.
  function handleCancel(event) {
    event.preventDefault();
    if (!busy && onCancel) onCancel();
  }

  // The inner panel fills the visible card, so a click whose target is the
  // <dialog> element itself landed on the backdrop.
  function handleClick(event) {
    if (event.target === dialogRef.current && !busy && onCancel) onCancel();
  }

  const confirmClass =
    tone === 'danger' ? 'sy-btn sy-btn--danger' : 'sy-btn sy-btn--primary';

  return (
    <dialog
      ref={dialogRef}
      className="sy-dialog"
      aria-labelledby={titleId}
      aria-busy={busy ? 'true' : undefined}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      <div className="sy-dialog__panel">
        <h2 id={titleId} className="sy-dialog__title">
          {title}
        </h2>
        <div className="sy-dialog__body">{children}</div>
        <div className="sy-dialog__footer">
          <button
            type="button"
            className="sy-btn sy-btn--secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={confirmClass}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
