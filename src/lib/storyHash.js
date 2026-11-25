/**
 * Deterministic SHA-256 hash for story change detection (Task 3.3).
 *
 * Hashing only normalized story content (summary, description text, and
 * acceptance criteria) ensures a round's snapshot can be reliably compared
 * with the live Jira story even if unrelated Jira metadata changes.
 */
import { createHash } from 'crypto';

function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim();
}

/**
 * Computes a hex SHA-256 digest of a story's summary, text, and acceptanceCriteria.
 * Returns null if `story` is missing.
 */
export function computeStoryHash(story) {
  if (!story || typeof story !== 'object') return null;
  const payload = JSON.stringify({
    summary: normalizeText(story.summary),
    text: normalizeText(story.text),
    acceptanceCriteria: normalizeText(story.acceptanceCriteria),
  });
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Returns true only when both hashes exist and differ, so legacy rounds stored
 * before storyHash existed are never falsely flagged as stale.
 */
export function hasStoryChanged(savedHash, currentStory) {
  if (typeof savedHash !== 'string' || !savedHash) return false;
  const currentHash = computeStoryHash(currentStory);
  if (!currentHash) return false;
  return savedHash !== currentHash;
}
