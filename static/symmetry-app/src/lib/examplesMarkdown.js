/**
 * Turns agreed examples into Markdown text for the "Copy as Markdown" button
 * (R-GP-12.4). Pure function: no React, no clipboard, no Forge.
 *
 * Input rows use the shape that `buildRows` (agreedExamplesHelpers.js) returns:
 *   { id, question, given, when, then }
 *
 * Output layout (one section per question, in order of first appearance):
 *
 *   ## <question text>
 *
 *   - Given: <given>
 *   - When: <when>
 *   - Then: <then>
 *
 * Text from Jira, the AI judge, or players is copied as-is. It is NOT escaped:
 * the result is plain text that goes to the clipboard, never rendered as HTML.
 */

/** Collapses line breaks so one value cannot break the list layout. */
function oneLine(value) {
  return String(value == null ? '' : value).replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

/**
 * @param {{ question: string, given: string, when: string, then: string }[]} rows
 * @returns {string} Markdown, or '' when there are no rows.
 */
export function examplesToMarkdown(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';

  // Group rows by question text. A Map keeps first-appearance order.
  const groups = new Map();
  rows.forEach((row) => {
    if (!row) return;
    const title = oneLine(row.question) || 'Question';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(row);
  });
  if (groups.size === 0) return '';

  const sections = [];
  groups.forEach((groupRows, title) => {
    // Several examples under one question are separated by a blank line.
    const blocks = groupRows.map((row) =>
      [
        `- Given: ${oneLine(row.given)}`,
        `- When: ${oneLine(row.when)}`,
        `- Then: ${oneLine(row.then)}`,
      ].join('\n')
    );
    sections.push(`## ${title}\n\n${blocks.join('\n\n')}`);
  });

  return `${sections.join('\n\n')}\n`;
}
