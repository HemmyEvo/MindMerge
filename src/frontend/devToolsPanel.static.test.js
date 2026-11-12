/**
 * Static checks for the dev-tools panel (R-RE-7.5, 7.7, 7.12).
 */
const fs = require('fs');
const path = require('path');

const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('DevToolsPanel', () => {
  const panel = strip(read('views/DevToolsPanel.jsx'));

  test('never reads answer text from state', () => {
    expect(panel).not.toMatch(/state\.answers/);
    expect(panel).not.toMatch(/\.answers\b/);
    expect(panel).not.toMatch(/\{\s*[^}]*\banswers\b[^}]*\}\s*=\s*state/);
  });

  test('labels simulated players', () => {
    expect(panel).toContain('(simulated)');
  });

  test('is rendered by index.jsx only under the devTools flag', () => {
    const index = strip(read('index.jsx'));
    const uses = index.match(/<DevToolsPanel/g) || [];
    expect(uses).toHaveLength(1);
    expect(index).toMatch(/devTools === true/);
    expect(index.indexOf('devTools === true')).toBeLessThan(index.indexOf('<DevToolsPanel'));
  });
});
