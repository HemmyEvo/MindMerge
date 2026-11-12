/**
 * Helpers for Atlassian Document Format (ADF), the JSON format Jira Cloud
 * uses for rich-text fields such as `description`.
 *
 * We only need plain text: it feeds the deterministic risk rules and, later,
 * the AI prompts (as untrusted data). Formatting is intentionally dropped.
 */

const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'tableRow', 'panel', 'rule',
]);

/** Returns the plain text of one ADF node and its children. */
function nodeText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return (node.attrs && node.attrs.text) || '';
  const inner = Array.isArray(node.content) ? node.content.map(nodeText).join('') : '';
  return BLOCK_TYPES.has(node.type) ? `${inner}\n` : inner;
}

/** Converts an ADF document (or a plain string) to trimmed plain text. */
export function adfToText(doc) {
  if (!doc) return '';
  if (typeof doc === 'string') return doc.trim();
  return nodeText(doc).replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Splits an ADF description into the story text and the acceptance criteria.
 *
 * Teams usually write acceptance criteria under a heading such as
 * "Acceptance criteria" or "AC". Everything after that heading, up to the
 * next heading of the same or higher level, is treated as the criteria.
 *
 * @returns {{ storyText: string, acceptanceCriteria: string }}
 */
export function splitAcceptanceCriteria(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.content)) {
    return { storyText: adfToText(doc), acceptanceCriteria: '' };
  }

  const isAcHeading = (node) =>
    node.type === 'heading' && /^\s*(acceptance criteria|ac)\s*:?\s*$/i.test(nodeText(node).trim());

  const story = [];
  const criteria = [];
  let inCriteria = false;
  let criteriaLevel = 0;

  for (const node of doc.content) {
    if (isAcHeading(node)) {
      inCriteria = true;
      criteriaLevel = (node.attrs && node.attrs.level) || 1;
      continue;
    }
    if (inCriteria && node.type === 'heading' && ((node.attrs && node.attrs.level) || 1) <= criteriaLevel) {
      inCriteria = false;
    }
    (inCriteria ? criteria : story).push(node);
  }

  return {
    storyText: adfToText({ type: 'doc', content: story }),
    acceptanceCriteria: adfToText({ type: 'doc', content: criteria }),
  };
}

/** Strips HTML/XML tags (used for Confluence storage-format bodies). */
export function stripMarkup(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}
