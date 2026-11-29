// Drafts the "What this means for AI leaders" summary for the AI on GitHub page
// and saves it for review: Firestore atlasSummaryDrafts/ai-on-github (server-only).
// Nothing is published here; an admin edits and approves the draft in the review
// center (/workspace/review-center), which copies it to atlasSummaries/ai-on-github.
//
//   node --env-file=.env.local --import ./scripts/lib/register-extensionless.mjs scripts/data-atlas/ai-on-github/draft-summary.mjs [--dry-run]
//
// The figures are computed here, in code; Claude only words the findings and the
// "so what", and a draft citing a number that isn't in the facts is rejected.
// Needs Claude credentials and FIREBASE_ADMIN_* (not for --dry-run). In GitHub
// Actions, Claude access comes from Workload Identity Federation (see the
// workflow); locally, an API key or an `ant auth login` profile also works.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { AI_ON_GITHUB_VERSION } from '../../../src/data/aiOnGithubVersion.js';
import { fastestGrowing, formatChange, growth, lastFullYear, mixRows, momentum, stillActive, yearTotal } from '../../../src/utils/aiOnGithub.js';

const MODEL = 'claude-opus-5-5';
const dryRun = process.argv.includes('--dry-run');
const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const data = JSON.parse(readFileSync(join(root, 'public/data-atlas/ai-on-github', AI_ON_GITHUB_VERSION.version, 'data.json'), 'utf8'));
const monthName = month => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const pct = share => `${Math.round(share * 100)}%`;
const fmt = n => new Intl.NumberFormat('en-US').format(n);

// ── The facts: every number the summary may use ──
function facts() {
  const year = lastFullYear(data);
  const lines = [];
  for (const area of data.areas) {
    const total = yearTotal(data, area.counts, year);
    if (total != null) lines.push(`${area.label}: ${fmt(total)} new repos in ${year} (${formatChange(growth(data, area.counts, year))} vs ${year - 1}).`);
  }
  const fastest = fastestGrowing(data, year);
  if (fastest) lines.push(`Fastest-growing area in ${year}: ${fastest.area.label} (${formatChange(fastest.change)}).`);
  for (const { area, recent, yearAgo, change } of momentum(data)) {
    lines.push(`${area.label}, last three months: ${fmt(recent)} new repos vs ${fmt(yearAgo)} in the same months a year earlier (${formatChange(change)}).`);
  }
  const n = data.months.length;
  for (const area of data.areas.filter(item => item.noticed)) {
    const all = area.counts[n - 13];
    const noticed = area.noticed[n - 13];
    if (all && noticed != null) lines.push(`${area.label}, ${monthName(data.months[n - 13])}: ${pct(noticed / all)} of new repos have reached ${data.noticedStars}+ stars a year on.`);
  }
  for (const topic of Object.keys(data.survival || {})) {
    const share = stillActive(data, topic, year - 1);
    const label = topic === 'machine-learning' ? 'All machine learning' : data.areas.find(item => item.topic === topic)?.label;
    if (share != null) lines.push(`${label}: ${pct(share)} of repos created in ${year - 1} were updated since ${data.activeSince}.`);
  }
  for (const [kind, other] of [['languages', 'Other'], ['licenses', 'Other or none']]) {
    const rows = mixRows(data[kind].llm, other);
    const [then, now] = [rows.at(-3), rows.at(-1)].filter(Boolean);
    if (!now) continue;
    const describe = row => row.parts.map(part => `${part.name} ${pct(part.value / row.parts.reduce((a, p) => a + p.value, 0))}`).join(', ');
    lines.push(`LLM apps ${kind}, ${now.label}${now.label === data.months.at(-1).slice(0, 4) ? ' so far' : ''}: ${describe(now)}.`);
    if (then) lines.push(`LLM apps ${kind}, ${then.label}: ${describe(then)}.`);
  }
  return { period: monthName(data.months.at(-1)), year, lines };
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { finding: { type: 'string' }, action: { type: 'string' } },
        required: ['finding', 'action'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM = `You write the "What this means for AI leaders" box on a public data page about open-source AI projects on GitHub, for Chief AI Officers and other AI leaders.

Write exactly four takeaways. Each has:
- "finding": one sentence stating a notable pattern in the facts, with its key number (at most 30 words).
- "action": one or two sentences on what an AI leader should do or watch because of it (at most 45 words). Be concrete and practical; no hype.

Rules:
- Use only the facts provided. Every number you write must appear in the facts exactly as given; never compute or round new numbers.
- Choose the four most useful, distinct patterns (growth, quality, durability, licensing, languages). Don't repeat a pattern.
- Remember what the data measures: public repos tagged with a topic, not all AI work. Don't claim more than that.
- Plain language, sentence case, no exclamation marks.`;

// Every number in the draft must appear in the facts (stops invented statistics).
function unsupportedNumbers(items, factText) {
  const known = new Set(factText.match(/[\d,.]+%?/g)?.map(n => n.replace(/[.,]$/, '')) || []);
  return items.flatMap(item => `${item.finding} ${item.action}`.match(/\d[\d,.]*%?/g) || [])
    .map(n => n.replace(/[.,]$/, ''))
    .filter(n => !known.has(n) && !/^(19|20)\d\d$/.test(n) && !['1', '2', '3', '4', '6', '10', '12'].includes(n));
}

async function draft({ period, lines }) {
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: `Data through ${period}.\n\nFacts:\n${lines.map(line => `- ${line}`).join('\n')}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The model declined to write the summary.');
  if (response.stop_reason === 'max_tokens') throw new Error('The summary was cut off (max_tokens).');
  const text = response.content.filter(block => block.type === 'text').map(block => block.text).join('');
  const items = JSON.parse(text).items;
  if (!Array.isArray(items) || items.length !== 4 || items.some(item => !item.finding?.trim() || !item.action?.trim())) {
    throw new Error(`Expected four takeaways, got: ${text.slice(0, 300)}`);
  }
  const unsupported = unsupportedNumbers(items, lines.join('\n'));
  if (unsupported.length) throw new Error(`The draft cites numbers that aren't in the facts: ${unsupported.join(', ')}`);
  return { items, model: response.model };
}

async function save(summary) {
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { FIREBASE_ADMIN_PROJECT_ID: projectId, FIREBASE_ADMIN_CLIENT_EMAIL: clientEmail, FIREBASE_ADMIN_PRIVATE_KEY: key } = process.env;
  if (!projectId || !clientEmail || !key) throw new Error('FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY are required.');
  const privateKey = key.trim().replace(/^['"]|['"]$/g, '').replace(/\\n/g, '\n');
  const app = getApps()[0] || initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  await getFirestore(app).doc('atlasSummaryDrafts/ai-on-github').set({ draft: summary, status: 'pending' });
}

const factSet = facts();
console.log(`Facts for ${factSet.period}:\n${factSet.lines.map(line => `  - ${line}`).join('\n')}`);
if (dryRun) {
  console.log('\nDry run: no summary drafted or saved.');
} else {
  const { items, model } = await draft(factSet);
  const summary = { period: factSet.period, version: AI_ON_GITHUB_VERSION.version, items, facts: factSet.lines, model, generatedAt: new Date().toISOString() };
  await save(summary);
  console.log(`\nDraft saved for review (${model}):`);
  items.forEach(item => console.log(`  - ${item.finding}\n    So what: ${item.action}`));
}
