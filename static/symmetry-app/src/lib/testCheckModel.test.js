/**
 * Tests for the Test Check and Bug Check models (Requirements 1.3 to 1.6, 2.2, 2.4, 2.5).
 */
import {
  validateTestRows,
  nextCheckPollDelayMs,
  groupTestResult,
  overrideOptions,
} from './testCheckModel';
import { bugCheckStep } from './bugCheckModel';

const fs = require('fs');
const path = require('path');

const row = (over = {}) => ({ name: 'n', description: 'd', ...over });

describe('validateTestRows', () => {
  test('accepts 1 and 50 rows, rejects 0 and 51', () => {
    expect(validateTestRows([row()]).ok).toBe(true);
    expect(validateTestRows(Array.from({ length: 50 }, () => row())).ok).toBe(true);
    expect(validateTestRows([]).ok).toBe(false);
    expect(validateTestRows(Array.from({ length: 51 }, () => row())).ok).toBe(false);
  });

  test('requires name and description', () => {
    expect(validateTestRows([row({ name: '  ' })]).ok).toBe(false);
    expect(validateTestRows([row({ description: '' })]).errors).toHaveLength(1);
  });

  test('drops empty optional fields and trims', () => {
    const { tests } = validateTestRows([row({ name: ' a ', steps: ' ', expected: ' x ' })]);
    expect(tests).toEqual([{ name: 'a', description: 'd', expected: 'x' }]);
  });
});

describe('nextCheckPollDelayMs', () => {
  test('polls every 5 s while pending and under 3 minutes', () => {
    expect(nextCheckPollDelayMs({ status: 'PENDING', elapsedMs: 0 })).toBe(5000);
    expect(nextCheckPollDelayMs({ pending: true, elapsedMs: 179999 })).toBe(5000);
  });

  test('stops at 3 minutes or when not pending', () => {
    expect(nextCheckPollDelayMs({ status: 'PENDING', elapsedMs: 180000 })).toBeNull();
    expect(nextCheckPollDelayMs({ status: 'COMPLETE', elapsedMs: 0 })).toBeNull();
    expect(nextCheckPollDelayMs({ pending: false, elapsedMs: 0 })).toBeNull();
    expect(nextCheckPollDelayMs()).toBeNull();
  });
});

describe('groupTestResult', () => {
  const result = {
    examples: [
      { exampleId: 'e1', label: 'COVERED', aiLabel: 'MISSING', testIds: ['t1'], overriddenBy: 'u1' },
      { exampleId: 'e2', label: 'MISSING' },
      { exampleId: 'e3', label: 'CONTRADICTS', testIds: ['t2'] },
    ],
    unmatched: [
      { testId: 't3', name: 'Extra test', label: 'UNMATCHED' },
      { testId: 't4', name: 'Other', label: 'COVERED', overriddenBy: 'u2' },
    ],
  };

  test('keeps every row once, with counts and overridden markers', () => {
    const g = groupTestResult(result);
    expect(g.examples.map((e) => e.overridden)).toEqual([true, false, false]);
    expect(g.unmatched.map((t) => t.overridden)).toEqual([false, true]);
    expect(g.unmatched[0].name).toBe('Extra test');
    expect(g.counts).toEqual({ COVERED: 1, MISSING: 1, CONTRADICTS: 1, unmatched: 2 });
  });

  test('handles an empty or missing result', () => {
    expect(groupTestResult(null).counts.unmatched).toBe(0);
    expect(groupTestResult({}).examples).toEqual([]);
  });
});

describe('overrideOptions', () => {
  test('lists the labels per row type', () => {
    expect(overrideOptions('EXAMPLE')).toEqual(['COVERED', 'MISSING', 'CONTRADICTS']);
    expect(overrideOptions('TEST')).toEqual(['UNMATCHED', 'COVERED', 'CONTRADICTS']);
    expect(overrideOptions('OTHER')).toEqual([]);
  });

  test('parity: labels equal ALLOWED_OVERRIDE_LABELS in testCheckService.js', () => {
    const file = path.join(__dirname, '..', '..', '..', '..', 'src', 'services', 'testCheckService.js');
    const source = fs.readFileSync(file, 'utf8');
    const block = source.match(/ALLOWED_OVERRIDE_LABELS\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\)/);
    expect(block).not.toBeNull();
    const parsed = {};
    for (const m of block[1].matchAll(/(\w+)\s*:\s*\[([^\]]*)\]/g)) {
      parsed[m[1]] = m[2].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);
    }
    expect(Object.keys(parsed).sort()).toEqual(['EXAMPLE', 'TEST']);
    expect(overrideOptions('EXAMPLE')).toEqual(parsed.EXAMPLE);
    expect(overrideOptions('TEST')).toEqual(parsed.TEST);
  });
});

describe('bugCheckStep', () => {
  test('maps server status to a step', () => {
    expect(bugCheckStep({ status: 'NEW' })).toBe('LINK');
    expect(bugCheckStep({ status: 'LINKED' })).toBe('READING');
    expect(bugCheckStep({ status: 'READING_SUBMITTED' })).toBe('PENDING');
    expect(bugCheckStep({ status: 'COMPLETE' })).toBe('RESULT');
  });

  test('NOT_FOUND means not started, other errors are errors', () => {
    expect(bugCheckStep(null, { code: 'NOT_FOUND' })).toBe('START');
    expect(bugCheckStep(null, { error: { code: 'NOT_FOUND' } })).toBe('START');
    expect(bugCheckStep(null, { code: 'INTERNAL' })).toBe('ERROR');
  });

  test('no view and no error is loading; unknown status is an error', () => {
    expect(bugCheckStep(null, null)).toBe('LOADING');
    expect(bugCheckStep({ status: 'WEIRD' })).toBe('ERROR');
  });
});
