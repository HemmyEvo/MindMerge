/**
 * End-to-end check (task 7.7) that the data created by scripts/seed-jira.js is
 * detected: no components, shared labels, "Relates" links, Teamwork Graph off.
 * Covers R-RE-2.4 and R-RE-3.4 with a fake Jira client, no network.
 */
import { buildContext, getContext, MAX_RELATED_BUGS } from './contextService';
import { computeRisk, RiskFlag, RiskLevel } from './riskService';

const adfParagraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const adfHeading = (text) => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text }] });
const adfList = (items) => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [adfParagraph(i)] })),
});
const doc = (...content) => ({ type: 'doc', version: 1, content });

// The four seeded issues, as Jira would return them (no components).
const ISSUES = {
  'KAN-1': {
    key: 'KAN-1',
    type: 'Bug',
    summary: 'Wallet balance goes negative when two payments are submitted at the same time',
    labels: ['symmetry-seed', 'payments', 'wallet'],
  },
  'KAN-2': {
    key: 'KAN-2',
    type: 'Bug',
    summary: 'Refund to wallet credited twice after payment provider retry',
    labels: ['symmetry-seed', 'payments', 'wallet', 'refunds'],
  },
  'KAN-3': {
    key: 'KAN-3',
    type: 'Story',
    summary: 'As a shopper, I can pay with my wallet balance at checkout',
    labels: ['symmetry-seed', 'payments', 'wallet'],
    links: ['KAN-1'],
    description: doc(
      adfParagraph(
        'Shoppers should be able to pay quickly using their wallet balance at checkout. If the balance is not enough, handle it appropriately. Wallet payments should work with discounts, gift cards, etc.'
      )
    ),
  },
  'KAN-4': {
    key: 'KAN-4',
    type: 'Story',
    summary: 'As a shopper, I can get a refund back to my wallet',
    labels: ['symmetry-seed', 'payments', 'wallet', 'refunds'],
    links: ['KAN-2'],
    description: doc(
      adfParagraph('Refunds should go back to the wallet as needed so shoppers can reuse the money easily. Partial refunds should also be supported.'),
      adfHeading('Acceptance criteria'),
      adfList(['The refund appears in the wallet.', 'The shopper gets a notification.'])
    ),
  },
};

/** Builds the Jira REST-shaped payload for a fake issue. */
function toPayload(issue, all) {
  return {
    id: String(10000 + Number(issue.key.split('-')[1])),
    key: issue.key,
    fields: {
      summary: issue.summary,
      description: issue.description || null,
      components: [],
      labels: issue.labels,
      issuetype: { name: issue.type },
      status: { name: 'To Do' },
      // Seed script: story is the OUTWARD issue, bug the INWARD one.
      issuelinks: (issue.links || []).map((key) => ({
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        inwardIssue: { key, fields: { summary: all[key].summary, issuetype: { name: all[key].type }, status: { name: 'To Do' } } },
      })),
    },
  };
}

/**
 * Fake client. searchJql understands just what buildFallbackJql emits:
 * `issuetype = Bug AND labels in ("a", "b") AND key != "X"`.
 */
function createFakeClient(extraIssues = {}) {
  const all = { ...ISSUES, ...extraIssues };
  const jqlCalls = [];
  return {
    jqlCalls,
    getIssue: async (key) => (all[key] ? { ok: true, status: 200, data: toPayload(all[key], all) } : { ok: false, status: 404 }),
    getRemoteLinks: async () => ({ ok: true, status: 200, data: [] }),
    getConfluencePage: async () => ({ ok: false, status: 404 }),
    queryTeamworkGraph: async () => ({ ok: false, status: 500, errors: [{ message: 'not available' }] }),
    searchJql: async (jql, fields, max) => {
      jqlCalls.push(jql);
      const labelsMatch = jql.match(/labels in \(([^)]*)\)/);
      const wanted = labelsMatch ? [...labelsMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
      const excluded = (jql.match(/key != "([^"]+)"/) || [])[1];
      const issues = Object.values(all)
        .filter((i) => i.type === 'Bug' && i.key !== excluded && i.labels.some((l) => wanted.includes(l)))
        .slice(0, max)
        .map((i) => toPayload(i, all));
      return { ok: true, status: 200, data: { issues } };
    },
  };
}

const liveOptions = (client) => ({ client, mode: 'LIVE' }); // no cloudId / queryKey => graph unavailable

describe('seeded KAN data, Teamwork Graph unavailable', () => {
  const savedKey = process.env.TWG_RELATED_BUGS_QUERY_KEY;
  beforeAll(() => { delete process.env.TWG_RELATED_BUGS_QUERY_KEY; });
  afterAll(() => { if (savedKey !== undefined) process.env.TWG_RELATED_BUGS_QUERY_KEY = savedKey; });

  test('story KAN-3: finds bugs by link and by label JQL, then risk is HIGH with all three flags', async () => {
    const client = createFakeClient();
    const context = await getContext('KAN-3', liveOptions(client));

    expect(context.source).toBe('FALLBACK');
    expect(context.story.components).toEqual([]);
    // KAN-1 via the Relates link, KAN-2 via the shared labels; no duplicates, story excluded.
    expect(context.pastBugs.map((b) => b.key)).toEqual(['KAN-1', 'KAN-2']);
    expect(context.pastBugs.length).toBeLessThanOrEqual(MAX_RELATED_BUGS);

    // JQL uses labels, drops the seed marker label, excludes the story.
    expect(client.jqlCalls).toHaveLength(1);
    const jql = client.jqlCalls[0];
    expect(jql).toContain('labels in ("payments", "wallet")');
    expect(jql).not.toContain('symmetry-seed');
    expect(jql).toContain('key != "KAN-3"');

    const risk = computeRisk(context);
    expect(risk.level).toBe(RiskLevel.HIGH);
    const codes = risk.flags.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining([RiskFlag.VAGUE_WORDS, RiskFlag.MISSING_ACCEPTANCE_CRITERIA, RiskFlag.PAST_BUGS_IN_COMPONENT]));
    const bugsFlag = risk.flags.find((f) => f.code === RiskFlag.PAST_BUGS_IN_COMPONENT);
    expect(bugsFlag.detail.bugKeys).toEqual(['KAN-1', 'KAN-2']);
    const vague = risk.flags.find((f) => f.code === RiskFlag.VAGUE_WORDS);
    expect(vague.detail.words).toEqual(expect.arrayContaining(['quickly', 'appropriately', 'etc']));
  });

  test('story KAN-4: has acceptance criteria, still flagged for vague words and past bugs', async () => {
    const context = await buildContext('KAN-4', liveOptions(createFakeClient()));
    expect(context.story.acceptanceCriteria).toContain('The refund appears in the wallet.');
    expect(context.pastBugs.map((b) => b.key).sort()).toEqual(['KAN-1', 'KAN-2']);

    const risk = computeRisk(context);
    const codes = risk.flags.map((f) => f.code);
    expect(codes).not.toContain(RiskFlag.MISSING_ACCEPTANCE_CRITERIA);
    expect(codes).toEqual(expect.arrayContaining([RiskFlag.VAGUE_WORDS, RiskFlag.PAST_BUGS_IN_COMPONENT]));
    expect(risk.level).toBe(RiskLevel.HIGH);
  });

  test('the cap of 10 related bugs holds when many bugs share the labels', async () => {
    const extra = {};
    for (let n = 10; n < 30; n += 1) {
      extra[`KAN-${n}`] = { key: `KAN-${n}`, type: 'Bug', summary: `Extra bug ${n}`, labels: ['payments'] };
    }
    const context = await buildContext('KAN-3', liveOptions(createFakeClient(extra)));
    expect(context.pastBugs).toHaveLength(MAX_RELATED_BUGS);
    expect(context.pastBugs.map((b) => b.key)).not.toContain('KAN-3');
  });

  test('a story whose only shared label is symmetry-seed matches nothing', async () => {
    const lonely = { key: 'KAN-50', type: 'Story', summary: 'Lonely story', labels: ['symmetry-seed'] };
    const client = createFakeClient({ 'KAN-50': lonely });
    const context = await buildContext('KAN-50', liveOptions(client));

    expect(client.jqlCalls).toHaveLength(0); // no usable label => no JQL at all
    expect(context.pastBugs).toEqual([]);
    expect(computeRisk(context).flags.map((f) => f.code)).not.toContain(RiskFlag.PAST_BUGS_IN_COMPONENT);
  });

  test('a bug that only shares symmetry-seed is not counted as related by computeRisk', () => {
    const story = { summary: 's', text: '', acceptanceCriteria: 'x', components: [], labels: ['symmetry-seed', 'payments'] };
    const bug = { key: 'KAN-9', components: [], labels: ['symmetry-seed'] };
    expect(computeRisk({ story, pastBugs: [bug] }).flags.map((f) => f.code)).not.toContain(RiskFlag.PAST_BUGS_IN_COMPONENT);
  });
});
