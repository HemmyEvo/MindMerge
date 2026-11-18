import { buildRows } from '../shared/helpers';
import { examplesToMarkdown } from './examplesMarkdown';

const row = (question, given, when, then) => ({ id: 'x', question, given, when, then });

describe('examplesToMarkdown', () => {
  test('one row gives one section with Given, When, Then lines', () => {
    expect(examplesToMarkdown([row('Can a guest pay?', 'a guest', 'they pay', 'it works')])).toBe(
      '## Can a guest pay?\n\n- Given: a guest\n- When: they pay\n- Then: it works\n'
    );
  });

  test('rows of the same question are grouped, in first-appearance order', () => {
    const out = examplesToMarkdown([
      row('Q1', 'g1', 'w1', 't1'),
      row('Q2', 'g2', 'w2', 't2'),
      row('Q1', 'g3', 'w3', 't3'),
    ]);
    expect(out).toBe(
      '## Q1\n\n- Given: g1\n- When: w1\n- Then: t1\n\n- Given: g3\n- When: w3\n- Then: t3\n\n' +
        '## Q2\n\n- Given: g2\n- When: w2\n- Then: t2\n'
    );
  });

  test('works with rows produced by buildRows', () => {
    const rows = buildRows([{ id: 'e1', questionId: 'q1', given: 'G', when: 'W', then: 'T' }], [
      { id: 'q1', text: 'Real question?' },
    ]);
    expect(examplesToMarkdown(rows)).toBe('## Real question?\n\n- Given: G\n- When: W\n- Then: T\n');
  });

  test('Markdown characters stay as plain text (not escaped)', () => {
    const out = examplesToMarkdown([row('Is *x* ok?', 'a `b` [c](d)', '# w', '<b>t</b>')]);
    expect(out).toContain('## Is *x* ok?');
    expect(out).toContain('- Given: a `b` [c](d)');
    expect(out).toContain('- When: # w');
    expect(out).toContain('- Then: <b>t</b>');
  });

  test('line breaks inside a value are folded to spaces', () => {
    expect(examplesToMarkdown([row('Q', 'a\nb', 'w', 't')])).toContain('- Given: a b\n');
  });

  test.each([[[]], [null], [undefined], ['text']])('empty or invalid input %p returns an empty string', (input) => {
    expect(examplesToMarkdown(input)).toBe('');
  });
});
