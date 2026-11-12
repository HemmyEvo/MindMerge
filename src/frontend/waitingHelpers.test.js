import fs from 'fs';
import path from 'path';
import { countDone, progressValue } from './waitingHelpers';

describe('countDone', () => {
  test('counts finished players', () => {
    const players = [{ done: true }, { done: false }, { done: true }];
    expect(countDone(players)).toEqual({ done: 2, total: 3 });
  });

  test('handles missing or empty input', () => {
    expect(countDone(undefined)).toEqual({ done: 0, total: 0 });
    expect(countDone([])).toEqual({ done: 0, total: 0 });
  });
});

describe('progressValue', () => {
  test('is between 0 and 1', () => {
    expect(progressValue([{ done: true }, { done: false }])).toBe(0.5);
    expect(progressValue([])).toBe(0);
    expect(progressValue([{ done: true }])).toBe(1);
  });
});

describe('privacy (R-RE-5.5)', () => {
  test('waiting view sources never reference answer text', () => {
    const files = ['views/WaitingView.jsx', 'waitingHelpers.js'];
    for (const f of files) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      expect(src).not.toMatch(/\.answers\b/);
      expect(src).not.toMatch(/answer\.text/);
      expect(src).not.toMatch(/\banswers\b\s*[:}=,]/);
    }
  });
});
