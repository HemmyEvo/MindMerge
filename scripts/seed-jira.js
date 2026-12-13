/**
 * scripts/seed-jira.js
 *
 * Dev-only helper that seeds a Jira Cloud project (default: KAN) with the
 * Codegeist FinTech use cases from Symmetry's presentation:
 *   - 3 past payment/checkout bugs (context for the "past bugs" risk rule and
 *     the Teamwork Graph / JQL fallback in the context service)
 *   - 2 well-described, well-explained user stories whose acceptance criteria
 *     still leave critical edge cases ambiguous so Symmetry's risk check and
 *     question writer surface the hidden disagreements before coding:
 *       1. Payment provider timeout & retry on checkout (£180 ticket scenario)
 *       2. Saved card expires right before Pay
 *   - "Relates" links from each story to its matching past bugs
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

// Load .env automatically when available (Node 20.12+/24+) without adding imports.
if (typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file in working directory; rely on process.env.
  }
}

const SEED_LABEL = 'symmetry-seed';
const DRY_RUN = process.argv.includes('--dry-run');
const RESET_SEED = process.argv.includes('--reset');
const USE_WALLET = process.argv.includes('--wallet');
const USE_SHOP = process.argv.includes('--shop');

const config = {
  // Credentials come ONLY from environment variables. Never hardcode them:
  // this file is committed, and a token here would let anyone act as you.
  baseUrl: (process.env.JIRA_BASE_URL || '').replace(/\/+$/, ''),
  email: process.env.JIRA_EMAIL || '',
  apiToken: process.env.JIRA_API_TOKEN || '',
  projectKey: process.env.JIRA_PROJECT_KEY || 'KAN',
};

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------
// Default scenario: PAY-318 checkout card-payment story with BUG-512 & BUG-488.
// Legacy scenario (--wallet): KAN-1..4 wallet balance & refund scenario.
// `ref` is a local name used only to wire up issue links after creation.

const CHECKOUT_COMPONENT = 'Checkout';

const CHECKOUT_BUGS = [
  {
    ref: 'bug-512',
    issueType: 'Bug',
    summary: 'Customer charged twice after bank timeout',
    labels: [SEED_LABEL, 'payments'],
    component: CHECKOUT_COMPONENT,
    description: [
      {
        p: 'During a £180 concert ticket checkout (BUG-512), the acquiring bank did not reply within the 10-second gateway timeout. Checkout treated the timeout as a failure and offered Try again. Clicking Try again created a second charge while the original bank authorisation settled.',
      },
      { h: 'Steps to reproduce' },
      {
        list: [
          'Open checkout with a valid debit or credit card for a £180 order.',
          'Click Pay while bank settlement takes longer than 10 seconds.',
          'Click Try again on the timeout error screen.',
        ],
      },
      { h: 'Expected' },
      {
        p: 'Timeout leaves the attempt pending (UNRESOLVED) until bank webhook or status poll confirms the outcome; only one charge settles.',
      },
      { h: 'Actual' },
      {
        p: 'Both payment attempts settled and the customer was charged twice (£360 total).',
      },
    ],
  },
  {
    ref: 'bug-488',
    issueType: 'Bug',
    summary: 'Automatic retry created a duplicate payment',
    labels: [SEED_LABEL, 'payments'],
    component: CHECKOUT_COMPONENT,
    description: [
      {
        p: 'When the payment gateway dropped before returning an acknowledgement (BUG-488), an automatic retry fired without reusing the original idempotency key and initiated a duplicate payment.',
      },
      { h: 'Expected' },
      {
        p: 'Retries check existing payment status or reuse the same idempotency key so at most one payment succeeds.',
      },
      { h: 'Actual' },
      {
        p: 'A second independent payment intent succeeded alongside the first.',
      },
    ],
  },
];

const CHECKOUT_STORIES = [
  {
    ref: 'pay-318',
    issueType: 'Story',
    summary: 'Pay by card at checkout',
    labels: [SEED_LABEL, 'payments'],
    component: CHECKOUT_COMPONENT,
    linksTo: ['bug-512', 'bug-488'],
    description: [
      { h: 'User story' },
      {
        p: 'As a customer, I want to pay by card at checkout so that my order is confirmed straight away.',
      },
      { h: 'Context (PAY-318)' },
      {
        p: 'Checkout sends card authorisation requests to the payment gateway. If the bank times out after 10 seconds, a timeout is not proof of payment failure, so teams must align on UNRESOLVED vs FAILED handling before coding.',
      },
      { h: 'Acceptance criteria' },
      {
        list: [
          'The customer can pay by card.',
          'If the payment fails, show "Payment failed. Try again."',
          'A confirmation email is sent after payment.',
        ],
      },
    ],
  },
];

const SHOP_BUGS = [
  ...CHECKOUT_BUGS,
  {
    ref: 'bug-531',
    issueType: 'Bug',
    summary: 'Promo discount applied after card pre-authorisation left mismatch',
    labels: [SEED_LABEL, 'payments', 'checkout', 'promo'],
    component: CHECKOUT_COMPONENT,
    description: [
      {
        p: 'When a shopper entered a 20% promo code after clicking Pay, the UI updated the order total to £80 while the card gateway still captured the £100 pre-authorisation.',
      },
      { h: 'Expected' },
      {
        p: 'Promo codes and gift cards lock before payment authorisation starts, or re-authorise the updated amount.',
      },
      { h: 'Actual' },
      {
        p: 'Invoice showed £80 while customer bank statement showed £100.',
      },
    ],
  },
  {
    ref: 'bug-544',
    issueType: 'Bug',
    summary: 'Guest checkout cart cleared before 3D Secure verification finished',
    labels: [SEED_LABEL, 'payments', 'checkout', '3ds'],
    component: CHECKOUT_COMPONENT,
    description: [
      {
        p: 'A guest shopper was redirected to their bank 3D Secure page. When the bank challenge timed out and redirected back to the store, their cart was already empty and they had to re-add all items.',
      },
      { h: 'Expected' },
      {
        p: 'Cart items remain preserved until payment is confirmed settled, so cancelled or failed 3DS challenges return the shopper to checkout with their cart intact.',
      },
    ],
  },
];

const SHOP_STORIES = [
  ...CHECKOUT_STORIES,
  {
    ref: 'shop-promo-split',
    issueType: 'Story',
    summary: 'Apply promo code and gift card split-payment at checkout',
    labels: [SEED_LABEL, 'payments', 'checkout', 'promo'],
    component: CHECKOUT_COMPONENT,
    linksTo: ['bug-531'],
    description: [
      { h: 'User story' },
      {
        p: 'As a shopper, I can apply a promo code and pay part of my order with a store gift card and the rest with my debit or credit card.',
      },
      { h: 'Context' },
      {
        p: 'Checkout calls the promotions service and payment gateway API. If the card payment fails or is cancelled after the gift card is reserved, teams must align on whether the gift card balance is held or released immediately.',
      },
      { h: 'Acceptance criteria' },
      {
        list: [
          'Promo code updates the order summary',
          'Gift card covers partial balance and card covers remainder',
          'Errors are handled appropriately',
        ],
      },
    ],
  },
  {
    ref: 'shop-guest-3ds',
    issueType: 'Story',
    summary: 'Guest checkout with saved shipping address and 3D Secure redirect',
    labels: [SEED_LABEL, 'payments', 'checkout', '3ds'],
    component: CHECKOUT_COMPONENT,
    linksTo: ['bug-544'],
    description: [
      { h: 'User story' },
      {
        p: 'As a guest shopper, I can check out without creating an account, complete 3D Secure bank verification, and receive my order confirmation.',
      },
      { h: 'Context' },
      {
        p: 'The browser redirects to the issuing bank 3DS challenge page via a third-party gateway. If the shopper closes the tab or 3DS fails, the webhook and cart state must stay consistent.',
      },
      { h: 'Acceptance criteria' },
      {
        list: [
          'Guest enters email and shipping address',
          '3DS redirect opens smoothly',
          'Order confirmation shown on success',
        ],
      },
    ],
  },
  {
    ref: 'shop-partial-refund',
    issueType: 'Story',
    summary: 'Instant refund and partial order cancellation after payment',
    labels: [SEED_LABEL, 'payments', 'checkout', 'refunds'],
    component: CHECKOUT_COMPONENT,
    linksTo: ['bug-512', 'bug-531'],
    description: [
      { h: 'User story' },
      {
        p: 'As a shopper, I can cancel one item from a paid multi-item order before dispatch and receive an automatic refund for that item.',
      },
      { h: 'Context' },
      {
        p: 'If the original order used a promo code or gift card + card split payment, the refund API must decide how the refund is split and how fast the customer sees the status.',
      },
      { h: 'Acceptance criteria' },
      {
        list: [
          'Shopper can cancel an unshipped item',
          'Refund is issued quickly',
          'Confirmation email is sent',
        ],
      },
    ],
  },
  {
    ref: 'shop-delivery-eta',
    issueType: 'Story',
    summary: 'Show estimated delivery date on order confirmation page',
    labels: [SEED_LABEL, 'shipping'],
    component: CHECKOUT_COMPONENT,
    linksTo: [],
    description: [
      { h: 'User story' },
      {
        p: 'As a shopper, I can see the estimated delivery date range on my order confirmation screen based on the shipping method I selected.',
      },
      { h: 'Acceptance criteria' },
      {
        list: [
          'Given standard shipping is selected, when the order confirmation screen renders, then display a 3 to 5 business day delivery window calculated from the warehouse dispatch calendar.',
          'Given express next-day shipping is selected before 14:00 local warehouse time, when the order confirmation screen renders, then display tomorrow’s date as the estimated delivery date.',
          'Given express next-day shipping is selected after 14:00 local warehouse time, when the order confirmation screen renders, then display two business days from today as the estimated delivery date.',
        ],
      },
    ],
  },
];

const WALLET_BUGS = [
  {
    ref: 'bug-negative',
    issueType: 'Bug',
    summary: 'Wallet balance goes negative when two payments are submitted at the same time',
    labels: [SEED_LABEL, 'payments', 'wallet'],
    description: [
      { p: 'Two checkout tabs hit Pay within 50 ms of each other. Both balance checks passed before either deduction committed.' },
      { h: 'Expected' },
      { p: 'Second payment is rejected when funds are already committed.' },
    ],
  },
  {
    ref: 'bug-refund-twice',
    issueType: 'Bug',
    summary: 'Refund to wallet credited twice after payment provider retry',
    labels: [SEED_LABEL, 'payments', 'wallet', 'refunds'],
    description: [
      { p: 'A delayed webhook caused the provider to resend the refund event and credit the shopper wallet twice.' },
      { h: 'Expected' },
      { p: 'Duplicate refund webhooks are ignored safely.' },
    ],
  },
];

const WALLET_STORIES = [
  {
    ref: 'story-wallet-pay',
    issueType: 'Story',
    summary: 'As a shopper, I can pay with my wallet balance at checkout',
    labels: [SEED_LABEL, 'payments', 'wallet'],
    linksTo: ['bug-negative'],
    description: [
      {
        p: 'Shoppers should be able to pay quickly using their wallet balance at checkout. If the balance is not enough, handle it appropriately. Wallet payments should work with discounts, gift cards, etc.',
      },
    ],
  },
  {
    ref: 'story-wallet-refund',
    issueType: 'Story',
    summary: 'As a shopper, I can get a refund back to my wallet',
    labels: [SEED_LABEL, 'payments', 'wallet', 'refunds'],
    linksTo: ['bug-refund-twice'],
    description: [
      { p: 'Refunds should go back to the wallet as needed so shoppers can reuse the money easily. Partial refunds should also be supported.' },
      { h: 'Acceptance criteria' },
      { list: ['The refund appears in the wallet.', 'The shopper gets a notification.'] },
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

/** Ensures a Jira project component exists when components are enabled; falls back safely. */
async function ensureComponent(componentName) {
  if (!componentName) return null;
  if (DRY_RUN) {
    console.log(`  ~ [dry run] would ensure component "${componentName}" in ${config.projectKey}`);
    return componentName;
  }
  try {
    const existing = await jira('GET', `/rest/api/3/project/${encodeURIComponent(config.projectKey)}/components`);
    if (Array.isArray(existing) && existing.some((c) => c.name === componentName)) {
      return componentName;
    }
    await jira('POST', '/rest/api/3/component', {
      name: componentName,
      project: config.projectKey,
    });
    console.log(`  + Component "${componentName}" created in ${config.projectKey}`);
    return componentName;
  } catch (error) {
    console.warn(`  ! Could not set component "${componentName}" (${error.message}); continuing without component.`);
    return null;
  }
}

/** Deletes all existing `symmetry-seed` issues in the target project when `--reset` is passed. */
async function resetExistingSeeds() {
  const jql = `project = ${jqlString(config.projectKey)} AND labels = ${jqlString(SEED_LABEL)}`;
  const params = new URLSearchParams({ jql, fields: 'summary', maxResults: '50' });
  const data = await jira('GET', `/rest/api/3/search/jql?${params.toString()}`);
  const issues = (data && data.issues) || [];
  if (issues.length === 0) {
    console.log('  = No existing symmetry-seed issues to delete.');
    return;
  }
  for (const issue of issues) {
    if (DRY_RUN) {
      console.log(`  - [dry run] would delete ${issue.key}: ${(issue.fields && issue.fields.summary) || ''}`);
      continue;
    }
    await jira('DELETE', `/rest/api/3/issue/${encodeURIComponent(issue.key)}?deleteSubtasks=true`);
    console.log(`  - ${issue.key} deleted`);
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

async function createIssue(seed, availableComponent) {
  const existingKey = await findExistingSeed(seed.summary);
  if (existingKey) {
    console.log(`  = ${existingKey} already exists: ${seed.summary}`);
    return { key: existingKey, created: false };
  }
  if (DRY_RUN) {
    console.log(`  + [dry run] would create ${seed.issueType}: ${seed.summary}`);
    return { key: `(dry-run:${seed.ref})`, created: false };
  }
  const fields = {
    project: { key: config.projectKey },
    issuetype: { name: seed.issueType },
    summary: seed.summary,
    labels: seed.labels,
    description: toAdf(seed.description),
  };
  if (seed.component && availableComponent === seed.component) {
    fields.components = [{ name: seed.component }];
  }
  const result = await jira('POST', '/rest/api/3/issue', { fields });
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
  const modeLabel = [
    USE_WALLET ? 'wallet' : USE_SHOP ? 'shop' : 'pay-318',
    RESET_SEED ? 'reset' : null,
    DRY_RUN ? 'dry run' : null,
  ]
    .filter(Boolean)
    .join(', ');
  console.log(`Seeding ${config.projectKey} on ${config.baseUrl} (${modeLabel})`);

  const bugs = USE_WALLET ? WALLET_BUGS : USE_SHOP ? SHOP_BUGS : CHECKOUT_BUGS;
  const stories = USE_WALLET ? WALLET_STORIES : USE_SHOP ? SHOP_STORIES : CHECKOUT_STORIES;
  const allSeeds = [...bugs, ...stories];

  await assertIssueTypes([...new Set(allSeeds.map((seed) => seed.issueType))]);
  if (RESET_SEED) {
    console.log('Resetting previous seeded issues:');
    await resetExistingSeeds();
  }

  const availableComponent = USE_WALLET ? null : await ensureComponent(CHECKOUT_COMPONENT);

  // Bugs first, so stories can link to them.
  const keysByRef = {};
  console.log('Bugs:');
  for (const bug of bugs) {
    keysByRef[bug.ref] = await createIssue(bug, availableComponent);
  }

  console.log('Stories:');
  for (const story of stories) {
    const storyResult = await createIssue(story, availableComponent);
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
