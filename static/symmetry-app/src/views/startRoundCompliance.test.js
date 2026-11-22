// Text-scan checks for Requirement 13 (no Start button when a round exists).
//
// These read the source files as text, so they need no React renderer:
//  - round cards on the Rounds page and the Home list must not offer Start (13.12)
//  - the Start page must read the round summary before it shows a Start button
//  - the old manual key box CSS must stay removed

import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(SRC, ...parts), 'utf8');

/** Source text from `startMarker` up to (not including) `endMarker`. */
function slice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + 1);
  if (start < 0 || end < 0) throw new Error(`markers not found: ${startMarker} / ${endMarker}`);
  return source.slice(start, end);
}

// A card must not start a round: no "Start" label, no startRound, no start route.
const START_PATTERN = /Start\s+(a\s+)?round|startRound|navigate\(\s*['"]start['"]/i;

describe('round cards have no Start button (13.12)', () => {
  test('RoundCard on the Rounds page', () => {
    const card = slice(read('views', 'RoundsView.jsx'), 'function RoundCard(', 'export default function RoundsView');
    expect(card).not.toMatch(START_PATTERN);
  });

  test('RecentRow on the Home page', () => {
    const row = slice(read('views', 'HomeView.jsx'), 'function RecentRow(', 'export default function HomeView');
    expect(row).not.toMatch(START_PATTERN);
  });

  test('the scan can fail: a card with a Start button is caught', () => {
    expect('<Button>Start round</Button>').toMatch(START_PATTERN);
    expect("onClick={() => navigate('start')}").toMatch(START_PATTERN);
  });
});

describe('Start page (13.1, 13.8)', () => {
  const source = read('views', 'StartRoundView.jsx');

  test('reads the round summary and uses startControls', () => {
    expect(source).toContain('getStoryRoundSummary');
    expect(source).toContain('startControls');
  });

  test('the one Start button label sits inside the controls.showStart guard', () => {
    const labels = source.match(/>\s*Start round\s*</g) || [];
    expect(labels).toHaveLength(1);
    const guard = source.indexOf('{controls.showStart ?');
    const label = source.search(/>\s*Start round\s*</);
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(label);
  });

  test('has Open round and View agreed examples controls', () => {
    expect(source).toContain('Open round');
    expect(source).toContain('View agreed examples');
  });

  test('the typed key box CSS is gone', () => {
    const css = read('styles', 'StartRoundView.css');
    expect(css).not.toContain('sy-start__form');
    expect(css).not.toContain('sy-start__divider');
    expect(source).not.toContain('sy-start__form');
    expect(source).not.toContain('sy-start__divider');
  });
});

describe('embedded start block (13.11)', () => {
  test('RoundDetailView renders the same StartRoundView component', () => {
    const detail = read('views', 'RoundDetailView.jsx');
    expect(detail).toMatch(/<StartRoundView[^>]*embedded/);
  });
});
