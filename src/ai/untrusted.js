// Helpers for treating Jira text, Confluence text and player answers as
// UNTRUSTED DATA inside LLM prompts (R-QW-1.7, R-QW-1.8).
//
// Why this exists: anyone who can edit a Jira issue can write text like
// "ignore previous instructions". We wrap such text in a clearly marked block
// and tell the model (in the system message) that the block is data only.
// That defence only works if the text cannot "close" its own block early, so
// we also neutralize any delimiter-looking strings found inside the text.

// The tag name used for the untrusted block. Must match the wording in the
// prompt templates' system messages ("<untrusted_data> tags").
const TAG = 'untrusted_data';

// Replacement for any delimiter found inside untrusted text. It is harmless
// and visibly different, so a human reading logs can still see what happened.
const NEUTRALIZED_TOKEN = '[removed-delimiter]';

// Matches an opening or closing form of our tag, e.g. "<untrusted_data",
// "</untrusted_data", "< / UNTRUSTED_DATA >". It is deliberately generous:
//  - case-insensitive (models are not case sensitive about tags)
//  - allows whitespace after "<" and around "/"
// The optional trailing part consumes attributes up to the closing ">" so no
// half-formed tag is left behind.
const DELIMITER_PATTERN = new RegExp(`<\\s*/?\\s*${TAG}[^>]*>?`, 'gi');

/**
 * Replace every occurrence of the untrusted-block delimiter in `text` with a
 * harmless token, so the text cannot close (or open) its own block.
 *
 * Non-string input is converted to an empty string (null/undefined) or
 * stringified, so callers never crash on missing Jira fields.
 *
 * @param {unknown} text Raw untrusted text.
 * @returns {string} Text that is safe to place inside a block.
 */
export function neutralizeDelimiters(text) {
  if (text === null || text === undefined) {
    return '';
  }
  const value = typeof text === 'string' ? text : String(text);

  // Loop until stable. The replacement token contains no "<", so a new
  // delimiter can't be created by a replacement, but looping keeps the
  // guarantee obvious and cheap.
  let previous;
  let current = value;
  do {
    previous = current;
    current = previous.replace(DELIMITER_PATTERN, NEUTRALIZED_TOKEN);
  } while (current !== previous);
  return current;
}

/**
 * Reduce a label to a safe, short identifier. Labels come from our own code,
 * but we still restrict them so a bad value can never break out of the tag's
 * attribute.
 *
 * @param {unknown} label
 * @returns {string}
 */
function sanitizeLabel(label) {
  const cleaned = String(label ?? '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 50);
  return cleaned || 'data';
}

/**
 * Wrap text in a delimited untrusted-data block for inclusion in a prompt.
 *
 * Output shape:
 *   <untrusted_data label="story">
 *   ...neutralized text...
 *   </untrusted_data>
 *
 * @param {string} label Short name of the source, e.g. "story", "confluence".
 * @param {unknown} text Raw untrusted text.
 * @returns {string} The wrapped block.
 */
export function wrapUntrusted(label, text) {
  const safeLabel = sanitizeLabel(label);
  const safeText = neutralizeDelimiters(text);
  return `<${TAG} label="${safeLabel}">\n${safeText}\n</${TAG}>`;
}
