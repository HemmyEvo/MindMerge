import { useEffect, useId, useRef } from 'react';
import Button from './Button';
import AgreedExamplesView from '../views/AgreedExamplesView';

/**
 * Wide native <dialog> modal showing a story's saved agreed examples.
 * Supports Escape, backdrop click, and focus restoration.
 */
export default function AgreedExamplesModal({ open, issueKey, navigate, onClose }) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const titleId = useId();

  function restoreFocus() {
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
      opener.focus();
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      restoreFocus();
    }
  }, [open]);

  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog && dialog.open) dialog.close();
      restoreFocus();
    },
    [],
  );

  function handleCancel(event) {
    event.preventDefault();
    if (onClose) onClose();
  }

  function handleClick(event) {
    if (event.target === dialogRef.current && onClose) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="sy-dialog sy-dialog--wide"
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      <div className="sy-dialog__panel">
        <h2 id={titleId} className="sy-dialog__title">
          {issueKey ? `${issueKey} · Agreed examples` : 'Agreed examples'}
        </h2>
        <div className="sy-dialog__body">
          {open && issueKey ? (
            <AgreedExamplesView
              issueKey={issueKey}
              navigate={(route, params) => {
                if (onClose) onClose();
                if (navigate) navigate(route, params);
              }}
            />
          ) : null}
        </div>
        <div className="sy-dialog__footer">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}
