import { toDisplayError } from '../shared/helpers';
import Button from './Button';

/**
 * Error state for any screen that loads data (R-GP-3.7, R-GP-4.14).
 *
 * It never prints raw error text. `toDisplayError` turns any failure (a
 * resolver response, an Error, a string, nothing) into a safe title and
 * message, and says whether trying again might help.
 *
 * Props:
 *  - error: any failure value (required in practice)
 *  - onRetry: function. The "Try again" button shows only when the error is
 *    retryable and this is provided.
 *  - retryLabel: button text (default 'Try again')
 *  - className: extra classes
 */
export default function ErrorPanel({ error, onRetry, retryLabel = 'Try again', className = '' }) {
  const display = toDisplayError(error);
  const details = Array.isArray(display.details) ? display.details : [];
  const showRetry = Boolean(display.retryable && typeof onRetry === 'function');

  return (
    <div
      className={[
        'sy-error-panel',
        'flex items-start gap-3 rounded-[var(--sy-radius-card)] border border-l-4 border-[color:var(--sy-danger-border)] bg-[var(--sy-danger-bg)] p-4 shadow-[var(--sy-shadow-card)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      role="alert"
    >
      <span
        className="grid size-7 flex-none place-items-center rounded-full bg-[var(--sy-danger-text)] font-bold leading-none text-[color:var(--sy-surface)]"
        aria-hidden="true"
      >
        {'\u2715'}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="mb-1 text-[length:var(--sy-text-md)] text-[color:var(--sy-danger-text)]">
          {display.title}
        </h2>
        <p className="m-0">{display.message}</p>
        {details.length > 0 ? (
          <ul className="mt-2 pl-6">
            {details.map((detail, index) => (
              <li key={`${index}-${detail}`}>{detail}</li>
            ))}
          </ul>
        ) : null}
        {showRetry ? (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" onClick={onRetry}>
              {retryLabel}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
