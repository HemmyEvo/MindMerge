/**
 * End-to-end check that the PAY-318 checkout card-payment seed scenario in
 * scripts/seed-jira.js works with Symmetry's context & risk pipeline, and that
 * scripts/seed-jira.js preserves both PAY-318 (default) and --wallet / --reset flags.
 */
import fs from 'fs';
import path from 'path';
import { getContext } from './contextService';
import { computeRisk, RiskFlag, RiskLevel } from './riskService';

const adfParagraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const adfHeading = (text) => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text }] });
const adfList = (items) => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [adfParagraph(i)] })),
});
const doc = (...content) => ({ type: 'doc', version: 1, content });

const PAY_ISSUES = {
  'BUG-512': {
    key: 'BUG-512',
    type: 'Bug',
    summary: 'Customer charged twice after bank timeout',
    labels: ['symmetry-seed', 'payments'],
    components: [{ name: 'Checkout' }],
  },
  'BUG-488': {
    key: 'BUG-488',
    type: 'Bug',
    summary: 'Automatic retry created a duplicate payment',
    labels: ['symmetry-seed', 'payments'],
    components: [{ name: 'Checkout' }],
  },
  'PAY-318': {
    key: 'PAY-318',
    type: 'Story',
    summary: 'Pay by card at checkout',
    labels: ['symmetry-seed', 'payments'],
    components: [{ name: 'Checkout' }],
    links: ['BUG-512', 'BUG-488'],
    description: doc(
      adfHeading('User story'),
      adfParagraph('As a customer, I can pay by card. If the payment fails, I see an error and can try again.'),
      adfHeading('Acceptance criteria'),
      adfList([
        'Valid card accepted',
        'Success shows confirmation',
        'Failure shows an error with Try again',
      ]),
    ),
  },
};

function toPayload(issue) {
  return {
    id: `100-${issue.key}`,
    key: issue.key,
    fields: {
      summary: issue.summary,
      description: issue.description || null,
      components: issue.components || [],
      labels: issue.labels,
      issuetype: { name: issue.type },
      status: { name: 'To Do' },
      issuelinks: (issue.links || []).map((key) => ({
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        inwardIssue: {
          key,
          fields: {
            summary: PAY_ISSUES[key].summary,
            issuetype: { name: PAY_ISSUES[key].type },
            status: { name: 'To Do' },
          },
        },
      })),
    },
  };
}

describe('PAY-318 checkout seed scenario (task 2.6)', () => {
  test('extracts Checkout component, payments label, AC, and both linked bugs BUG-512 & BUG-488', async () => {
    const client = {
      getIssue: async (key) => (PAY_ISSUES[key] ? { ok: true, status: 200, data: toPayload(PAY_ISSUES[key]) } : { ok: false, status: 404 }),
      getRemoteLinks: async () => ({ ok: true, status: 200, data: [] }),
      getConfluencePage: async () => ({ ok: false, status: 404 }),
      queryTeamworkGraph: async () => ({ ok: false, status: 500, errors: [] }),
      searchJql: async () => ({ ok: true, status: 200, data: { issues: [] } }),
    };

    const context = await getContext('PAY-318', { client });
    const risk = computeRisk(context);

    expect(context.story.summary).toBe('Pay by card at checkout');
    expect(context.story.components).toEqual(['Checkout']);
    expect(context.story.labels).toEqual(['symmetry-seed', 'payments']);
    expect(context.story.acceptanceCriteria).toContain('Valid card accepted');
    expect(context.pastBugs.map((b) => b.key)).toEqual(expect.arrayContaining(['BUG-512', 'BUG-488']));
    expect(risk.flags.map((f) => f.code)).toContain(RiskFlag.PAST_BUGS_IN_COMPONENT);
    expect([RiskLevel.MEDIUM, RiskLevel.HIGH]).toContain(risk.level);
  });

  test('scripts/seed-jira.js contains PAY-318 default data, Checkout component, --reset and --wallet flags', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'seed-jira.js'), 'utf8');
    expect(source).toContain('Pay by card at checkout');
    expect(source).toContain('Customer charged twice after bank timeout');
    expect(source).toContain('Automatic retry created a duplicate payment');
    expect(source).toContain("'Checkout'");
    expect(source).toContain("'payments'");
    expect(source).toContain('--reset');
    expect(source).toContain('--wallet');
    expect(source).toContain('--dry-run');
  });
});
