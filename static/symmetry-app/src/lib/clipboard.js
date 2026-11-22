// Copy text to the clipboard. Resolves true on success and false on failure.
// It never throws, so a blocked clipboard cannot break the page.

/**
 * Tries the modern async clipboard API first. In a sandboxed iframe that API
 * can be blocked, so it falls back to a hidden textarea and execCommand('copy').
 * The textarea is hidden by a CSS class, not an inline style.
 */
export async function copyToClipboard(text) {
  const value = typeof text === 'string' ? text : '';

  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (e) {
    // Fall through to the older method below.
  }

  let area = null;
  try {
    if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
      return false;
    }
    area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.setAttribute('aria-hidden', 'true');
    area.className = 'sy-visually-hidden-copy';
    document.body.appendChild(area);
    area.select();
    return document.execCommand('copy') === true;
  } catch (e) {
    return false;
  } finally {
    try {
      if (area && area.parentNode) area.parentNode.removeChild(area);
    } catch (e) {
      // Ignore cleanup errors.
    }
  }
}
