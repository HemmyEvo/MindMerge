/**
 * scripts/seed-jira.js
 *
 * Dev-only helper that seeds a Jira Cloud project (default: KAN) with test data
 * for Symmetry:
 *   - 2 past payment/wallet bugs (context for the "past bugs" risk rule and
 *     the Teamwork Graph / JQL fallback in the context service)
 *   - 2 deliberately ambiguous user stories (vague words, thin or missing
 *     acceptance criteria) so the risk check and question writer have
 *     something to chew on
 *   - a "Relates" link from each story to its matching bug
 *
 * This is NOT part of the Forge app. It runs on your machine with plain Node
 * (v18+ for the built-in `fetch`) and calls the Jira REST API directly using an
 * Atlassian API token. That is why it uses basic auth instead of Forge's
 * asUser()/asApp(): there is no Forge runtime here. The token acts as you, so
 * Jira still limits the script to your own permissions.
 *
 * Usage (PowerShell):
 *   $env:JIRA_BASE_URL  = "https://your-site.atlassian.net"
 *   $env:JIRA_EMAIL     = "you@example.com"
 *   $env:JIRA_API_TOKEN = "<token from id.atlassian.com/manage-profile/security/api-tokens>"
 *   node scripts/seed-jira.js --dry-run     # show what would be created
 *   node scripts/seed-jira.js               # create the issues
 *
 * Optional:
 *   $env:JIRA_PROJECT_KEY = "KAN"           # target project (default KAN)
 *
 * The script is idempotent: every seeded issue carries the label
 * `symmetry-seed`, and an issue whose summary already exists with that label
 * is skipped, so running it twice does not create duplicates.
 *
 * Note: this file deliberately has no import/require statements so it runs
 * the same way whether Node treats it as CommonJS or as an ES module.
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const SEED_LABEL = 'symmetry-seed';
const DRY_RUN = process.argv.includes('--dry-run');

const config = {
  baseUrl: (process.env.JIRA_BASE_URL || 'https://emmanuel22.atlassian.net/').replace(/\/+$/, ''),
  email: process.env.JIRA_EMAIL || 'atilolaemmanuel22@gmail.com',
  apiToken: process.env.JIRA_API_TOKEN || 'ATATT3xFfGF0lSdNh3jdRYUE1ZXsCeFSxobHgJCpuQJ5uIveNrYEpU0nvrDK-DVzAKNxH_q3d8FELKa2h2sKt6DbXgO8nASJ-dA_f1oJ6h9rgykEJKarWXoXaWNMTunp6LwcqK1zm65em8qNYYZzoWb8lM1GH4OFfxjGvB0RyrbZZF6Ys2pXNn8=E556C4B2',
  projectKey: process.env.JIRA_PROJECT_KEY || 'KAN',
};

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------
// `ref` is a local name used only to wire up issue links after creation.

const BUGS = [
  {
    ref: 'bug-negative-balance',
    issueType: 'Bug',
    summary: 'Wallet balance goes negative when two payments are submitted at the same time',
    labels: [SEED_LABEL, 'payments', 'wallet'],
    description: [
      { p: 'A shopper with a wallet balance of $20 opened checkout in two browser tabs and paid $15 in each tab within a second. Both payments succeeded and the wallet balance became -$10.' },
      { h: 'Steps to reproduce' },
      { list: [
        'Top up a wallet to $20.',
        'Open checkout for a $15 order in two tabs.',
        'Click "Pay with wallet" in both tabs at the same time.',
      ] },
      { h: 'Expected' },
      { p: 'The second payment is rejected and the balance never drops below $0.' },
      { h: 'Actual' },
      { p: 'Both payments are captured and the balance is -$10.' },
    ],
  },
  {
    ref: 'bug-double-refund',
    issueType: 'Bug',
    summary: 'Refund to wallet credited twice after payment provider retry',
    labels: [SEED_LABEL, 'payments', 'wallet', 'refunds'],
    description: [
      { p: 'When the payment provider times out and retries the refund webhook, the wallet is credited once per webhook call. One $30 refund showed up as $60 in the wallet.' },
      { h: 'Steps to reproduce' },
      { list: [
        'Place a $30 order paid by card.',
        'Request a refund to wallet.',
        'Simulate a provider timeout so the refund webhook is delivered twice.',
      ] },
      { h: 'Expected' },
      { p: 'The wallet is credited exactly once ($30).' },
      { h: 'Actual' },
      { p: 'The wallet is credited twice ($60).' },
    ],
  },
];

const STORIES = [
  {
    ref: 'story-pay-with-wallet',
    issueType: 'Story',
    summary: 'As a shopper, I can pay with my wallet balance at checkout',
    labels: [SEED_LABEL, 'payments', 'wallet'],
    linksTo: ['bug-negative-balance'],
    // Intentionally vague ("quickly", "appropriately", "etc.") and no
    // acceptance criteria, so the risk check flags VAGUE_WORDS and
    // MISSING_ACCEPTANCE_CRITERIA.
    description: [
      { p: 'Shoppers should be able to pay quickly using their wallet balance at checkout. If the balance is not enough, handle it appropriately. Wallet payments should work with discounts, gift cards, etc.' },
    ],
  },
  {
    ref: 'story-refund-to-wallet',
    issueType: 'Story',
    summary: 'As a shopper, I can get a refund back to my wallet',
    labels: [SEED_LABEL, 'payments', 'wallet', 'refunds'],
    linksTo: ['bug-double-refund'],
    // Has acceptance criteria, but they are thin and leave the interesting
    // cases open (partial refunds, mixed payments, expired wallets).
    description: [
      { p: 'Refunds should go back to the wallet as needed so shoppers can reuse the money easily. Partial refunds should also be supported.' },
      { h: 'Acceptance criteria' },
      { list: [
        'The refund appears in the wallet.',
        'The shopper gets a notification.',
      ] },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Converts the small description format above into Atlassian Document Format
 * (ADF). Jira Cloud REST API v3 requires ADF for rich-text fields such as
 * `description`; plain strings are rejected.
 */
function toAdf(blocks) {
  const text = (value) => ({ type: 'text', text: value });
  const content = blocks.map((block) => {
    if (block.h) {
      return { type: 'heading', attrs: { level: 3 }, content: [text(block.h)] };
    }
    if (block.list) {
      return {
        type: 'bulletList',
        content: block.list.map((item) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [text(item)] }],
        })),
      };
    }
    return { type: 'paragraph', content: [text(block.p)] };
  });
  return { type: 'doc', version: 1, content };
}

/**
 * Small wrapper around fetch for Jira REST calls.
 * Throws an Error with Jira's response body so failures are easy to debug.
 */
async function jira(method, path, body) {
  const auth = Buffer.from(`${config.email}:${config.apiToken}`).toString('base64');
  const response = await fetch(`${config.baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  // 204 No Content (for example, issue link creation) has no JSON body.
  const raw = await response.text();
  const data = raw ? safeJson(raw) : null;

  if (!response.ok) {
    const detail = data ? JSON.stringify(data) : raw;
    throw new Error(`${method} ${path} failed with ${response.status}: ${detail}`);
  }
  return data;
}

function safeJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return { raw };
  }
}

/** JQL string literals use double quotes; escape backslashes and quotes. */
function jqlString(value) {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function assertConfig() {
  const missing = [];
  if (!config.baseUrl) missing.push('JIRA_BASE_URL');
  if (!config.email) missing.push('JIRA_EMAIL');
  if (!config.apiToken) missing.push('JIRA_API_TOKEN');
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}. See the usage notes at the top of this file.`);
  }
  if (!/^https:\/\//.test(config.baseUrl)) {
    throw new Error('JIRA_BASE_URL must start with https:// (for example https://your-site.atlassian.net).');
  }
  if (!/^[A-Z][A-Z0-9_]+$/.test(config.projectKey)) {
    throw new Error(`JIRA_PROJECT_KEY "${config.projectKey}" does not look like a Jira project key.`);
  }
}

/**
 * Confirms the project exists and supports the issue types we need.
 * Team-managed and company-managed projects can have different type names,
 * so we fail early with a clear message instead of a vague 400 later.
 */
async function assertIssueTypes(neededTypes) {
  const data = await jira('GET', `/rest/api/3/issue/createmeta/${encodeURIComponent(config.projectKey)}/issuetypes`);
  const available = (data.issueTypes || data.values || []).map((type) => type.name);
  const missing = neededTypes.filter((name) => !available.includes(name));
  if (missing.length > 0) {
    throw new Error(
      `Project ${config.projectKey} has no issue type(s): ${missing.join(', ')}. ` +
      `Available types: ${available.join(', ') || '(none)'}. Edit the issueType values in this script to match.`
    );
  }
}

/** Returns the key of an existing seeded issue with this exact summary, or null. */
async function findExistingSeed(summary) {
  const jql =
    `project = ${jqlString(config.projectKey)} AND labels = ${jqlString(SEED_LABEL)} ` +
    `AND summary ~ ${jqlString(summary)}`;
  const params = new URLSearchParams({ jql, fields: 'summary', maxResults: '20' });
  // /rest/api/3/search/jql is the current Jira Cloud search endpoint.
  const data = await jira('GET', `/rest/api/3/search/jql?${params.toString()}`);
  // `summary ~` is a fuzzy text match, so confirm the exact summary here.
  const match = (data.issues || []).find((issue) => issue.fields && issue.fields.summary === summary);
  return match ? match.key : null;
}

async function createIssue(seed) {
  const existingKey = await findExistingSeed(seed.summary);
  if (existingKey) {
    console.log(`  = ${existingKey} already exists: ${seed.summary}`);
    return { key: existingKey, created: false };
  }
  if (DRY_RUN) {
    console.log(`  + [dry run] would create ${seed.issueType}: ${seed.summary}`);
    return { key: `(dry-run:${seed.ref})`, created: false };
  }
  const result = await jira('POST', '/rest/api/3/issue', {
    fields: {
      project: { key: config.projectKey },
      issuetype: { name: seed.issueType },
      summary: seed.summary,
      labels: seed.labels,
      description: toAdf(seed.description),
    },
  });
  console.log(`  + ${result.key} created: ${seed.summary}`);
  return { key: result.key, created: true };
}

async function linkIssues(storyKey, bugKey) {
  if (DRY_RUN) {
    console.log(`  ~ [dry run] would link ${storyKey} relates to ${bugKey}`);
    return;
  }
  // "Relates" is a default Jira link type. The context service falls back to
  // issue links when Teamwork Graph is unavailable, so these links matter.
  await jira('POST', '/rest/api/3/issueLink', {
    type: { name: 'Relates' },
    inwardIssue: { key: bugKey },
    outwardIssue: { key: storyKey },
  });
  console.log(`  ~ linked ${storyKey} relates to ${bugKey}`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  assertConfig();
  console.log(`Seeding ${config.projectKey} on ${config.baseUrl}${DRY_RUN ? ' (dry run)' : ''}`);

  const allSeeds = [...BUGS, ...STORIES];
  await assertIssueTypes([...new Set(allSeeds.map((seed) => seed.issueType))]);

  // Bugs first, so stories can link to them.
  const keysByRef = {};
  console.log('Bugs:');
  for (const bug of BUGS) {
    keysByRef[bug.ref] = await createIssue(bug);
  }

  console.log('Stories:');
  for (const story of STORIES) {
    const storyResult = await createIssue(story);
    keysByRef[story.ref] = storyResult;

    // Only link newly created stories, so re-runs don't add duplicate links.
    if (storyResult.created || DRY_RUN) {
      for (const bugRef of story.linksTo || []) {
        await linkIssues(storyResult.key, keysByRef[bugRef].key);
      }
    }
  }

  console.log('Done.');
}

main().catch((error) => {
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
});
