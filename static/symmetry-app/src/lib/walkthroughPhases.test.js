/**
 * Example tests for the demo walkthrough content (R-GP-15.2 to 15.8).
 * The files are plain data, so the tests need no browser.
 */
const fs = require('fs');
const path = require('path');
import {
  AVATAR_STATES,
  BEATS,
  PHASES,
  SCENE_IDS,
  SCENE_PARTS,
  firstBeatOfNextPhase,
  firstBeatOfPhase,
  positionOf,
} from './walkthroughPhases';
import { validateSteps } from './tourEngine';

const DEMO_DIR = path.resolve(__dirname, '..', 'components', 'demo');
const demoText = fs
  .readdirSync(DEMO_DIR)
  .map((name) => fs.readFileSync(path.join(DEMO_DIR, name), 'utf8'))
  .join('\n');

const phaseText = (id) =>
  PHASES.find((p) => p.id === id)
    .beats.map((b) => `${b.title} ${b.text}`)
    .join(' ');

describe('phases and beats', () => {
  test('six phases in the agreed order, 3 to 5 beats each, at most 20 beats', () => {
    expect(PHASES.map((p) => p.id)).toEqual(['welcome', 'start', 'answer', 'approve', 'checks', 'connect']);
    PHASES.forEach((p) => {
      expect(p.beats.length).toBeGreaterThanOrEqual(3);
      expect(p.beats.length).toBeLessThanOrEqual(5);
    });
    expect(BEATS.length).toBeLessThanOrEqual(20);
    expect(BEATS).toHaveLength(PHASES.reduce((sum, p) => sum + p.beats.length, 0));
  });

  test('beat ids and phase ids are unique, and the beats pass validateSteps', () => {
    expect(new Set(BEATS.map((b) => b.id)).size).toBe(BEATS.length);
    expect(new Set(PHASES.map((p) => p.id)).size).toBe(PHASES.length);
    expect(validateSteps(BEATS)).toEqual([]);
  });

  test('every beat names an existing scene, a highlight that scene has, and a known pose', () => {
    BEATS.forEach((b) => {
      expect(SCENE_IDS).toContain(b.scene);
      expect(SCENE_PARTS[b.scene]).toContain(b.highlight);
      expect(AVATAR_STATES).toContain(b.avatar);
      expect(b.avatar).not.toBe('talking');
    });
  });

  test('the demo files draw every scene and every highlightable part', () => {
    const registry = fs.readFileSync(path.join(DEMO_DIR, 'DemoScene.jsx'), 'utf8');
    SCENE_IDS.forEach((id) => {
      const key = /^[a-z]+$/.test(id) ? `${id}:` : `'${id}':`;
      expect(registry).toContain(key);
    });
    Object.values(SCENE_PARTS)
      .flat()
      .forEach((part) => expect(demoText).toContain(`name="${part}"`));
  });

  test('narration is short, friendly and never contains a URL or an account id', () => {
    BEATS.forEach((b) => {
      expect(b.text.length).toBeGreaterThan(40);
      expect(b.text.length).toBeLessThanOrEqual(320);
      expect(b.text).not.toMatch(/https?:\/\/|www\.|\.atlassian\.net|[0-9a-f]{24}/i);
    });
    // First person, as if the guide is talking.
    expect(BEATS.filter((b) => /\bI\b/.test(b.text)).length).toBeGreaterThanOrEqual(10);
  });

  test('the demo scenes show the made-up story and the "not your Jira" badge', () => {
    expect(demoText).toContain('PAY-318');
    expect(demoText).toContain('Retry failed payment at checkout');
    expect(demoText).toContain('Demo data, not your Jira');
  });
});

describe('what each phase explains', () => {
  test('Start intent alignment', () => {
    const t = phaseText('start');
    ['Story dropdown', 'Start intent alignment', 'risk check', '3 to 5', '5 minutes', '30 days', 'PM, DEV, QA or AI', 'MCP'].forEach(
      (needle) => expect(t).toContain(needle),
    );
  });

  test('Answer and reveal', () => {
    const t = phaseText('answer');
    ['privately', 'AGREED', 'DIFFERENT', 'UNCLEAR', 'override', 'A to E'].forEach((needle) => expect(t).toContain(needle));
  });

  test('Approve examples', () => {
    const t = phaseText('approve');
    ['Given / When / Then', 'PM approves', 'issue property'].forEach((needle) => expect(t).toContain(needle));
  });

  test('Test Check and Bug Check', () => {
    const t = phaseText('checks');
    ['COVERED', 'MISSING', 'CONTRADICTS', 'UNMATCHED', 'SAME', 'DIFFERENT', 'UNCLEAR'].forEach((needle) =>
      expect(t).toContain(needle),
    );
  });

  test('Connect AI and MindMerge Challenge', () => {
    const t = phaseText('connect');
    [
      'Connections',
      'Kiro',
      'get_open_questions',
      'submit_answer',
      'get_agreed_examples',
      'report_tests',
      'get_test_check',
      'MindMerge Challenge',
      'sandbox',
    ].forEach((needle) => expect(t).toContain(needle));
  });
});

describe('positionOf and phase jumps', () => {
  test('labels read "Phase N of 6 · Step M of K"', () => {
    expect(positionOf(0).label).toBe('Phase 1 of 6 \u00b7 Step 1 of 3');
    expect(positionOf(4).label).toBe('Phase 2 of 6 \u00b7 Step 2 of 5');
    expect(positionOf(BEATS.length - 1).label).toBe('Phase 6 of 6 \u00b7 Step 3 of 3');
    BEATS.forEach((_, i) => expect(positionOf(i).label).toMatch(/^Phase [1-6] of 6 \u00b7 Step [1-5] of [3-5]$/));
  });

  test('an index outside the list is limited to the nearest beat', () => {
    expect(positionOf(-5).label).toBe(positionOf(0).label);
    expect(positionOf(999).label).toBe(positionOf(BEATS.length - 1).label);
    expect(positionOf('x').label).toBe(positionOf(0).label);
  });

  test('firstBeatOfPhase and firstBeatOfNextPhase agree with the beat list', () => {
    PHASES.forEach((p, i) => expect(BEATS[firstBeatOfPhase(i)].phaseId).toBe(p.id));
    expect(firstBeatOfPhase(99)).toBe(0);
    expect(firstBeatOfNextPhase(0)).toBe(firstBeatOfPhase(1));
    expect(firstBeatOfNextPhase(BEATS.length - 1)).toBeNull();
  });
});
