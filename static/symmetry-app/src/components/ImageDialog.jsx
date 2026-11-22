import { useEffect, useRef } from 'react';
import Button from './Button';
import '../styles/KiroGuide.css';

/**
 * Full-size view of a guide illustration (R-GP-10.17).
 *
 * It uses the browser's native <dialog> opened with showModal(), so the browser
 * already traps focus and closes it on Escape. We only report the close to the
 * parent and give focus back to the element that opened it.
 *
 * Props:
 *  - open: boolean, whether the dialog is shown
 *  - src, alt: the image (a local path under ./kiro-guide/)
 *  - onClose(): called when the dialog closed (Escape or Close button)
 *  - returnFocusRef: ref of the element that gets focus back
 */
export default function ImageDialog({ open, src, alt, onClose, returnFocusRef }) {
  const dialogRef = useRef(null);

  // Open or close the native dialog to match the `open` prop.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else if (!open && dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [open]);

  // The browser fires "close" for Escape and for dialog.close().
  function handleClose() {
    if (returnFocusRef && returnFocusRef.current && typeof returnFocusRef.current.focus === 'function') {
      returnFocusRef.current.focus();
    }
    if (open && typeof onClose === 'function') onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="sy-image-dialog"
      aria-label="Full-size illustration"
      onClose={handleClose}
    >
      {open ? (
        <div className="sy-image-dialog__inner">
          <img className="sy-image-dialog__img" src={src} alt={alt} />
          <p className="sy-image-dialog__label">Illustration</p>
          <Button size="sm" variant="primary" onClick={() => dialogRef.current && dialogRef.current.close()}>
            Close
          </Button>
        </div>
      ) : null}
    </dialog>
  );
}
