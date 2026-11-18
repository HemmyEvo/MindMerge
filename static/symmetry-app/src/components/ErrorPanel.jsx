import '../styles/components.css';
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
    <div className={['sy-error-panel', className].filter(Boolean).join(' ')} role="alert">
      <span className="sy-error-panel__symbol" aria-hidden="true">
        {'\u2715'}
      </span>
      <div className="sy-error-panel__content">
        <h2 className="sy-error-panel__title">{display.title}</h2>
        <p className="sy-error-panel__message">{display.message}</p>
        {details.length > 0 ? (
          <ul className="sy-error-panel__details">
            {details.map((detail, index) => (
              <li key={`${index}-${detail}`}>{detail}</li>
            ))}
          </ul>
        ) : null}
        {showRetry ? (
          <div className="sy-error-panel__actions">
            <Button variant="secondary" onClick={onRetry}>
              {retryLabel}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
