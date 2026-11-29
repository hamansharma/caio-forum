// Pulls the GitHub search counts behind the AI on GitHub dataset into
// scripts/data-atlas/ai-on-github/cache.json (search query → { n, incomplete }).
// Run monthly by .github/workflows/ai-on-github-refresh.yml, then build.mjs.
//
//   node scripts/data-atlas/ai-on-github/pull.mjs [--through YYYY-MM]
//
// Every number is one search's total_count. The cache makes a monthly run cheap:
//  - counts for months more than RECENT_MONTHS old are reused (they barely change);
//  - recent months, the 10+ stars view for the last NOTICED_RECENT months, the
//    current year's language/license mix and survival (which moves with the
//    "active since" date) are pulled again.
// Progress is saved after every request, so an interrupted run resumes.
// Needs GITHUB_TOKEN (set automatically in GitHub Actions; locally it falls
// back to `gh auth token`).
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AREAS, BASELINE, FIRST_MONTH, LANGUAGES, LICENSES, MIX_FOR, NOTICED_FOR, SURVIVAL_FOR,
  activeQuery, activeSinceFor, languageQuery, licenseQuery, monthQuery, monthsBetween, noticedQuery, yearQuery, yearsThrough,
} from './areas.js';

const RECENT_MONTHS = 6;
const NOTICED_RECENT = 24;
const PAUSE_MS = 2100; // GitHub allows 30 searches a minute

const CACHE = join(dirname(fileURLToPath(import.meta.url)), 'cache.json');
const args = process.argv.slice(2);
const arg = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };

// The last complete month (UTC).
export function lastCompleteMonth(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

// Every query the build needs for `through`, and which of them must be fresh.
export function plan(through) {
  const months = monthsBetween(FIRST_MONTH, through);
  const recent = new Set(months.slice(-RECENT_MONTHS));
  const noticedRecent = new Set(months.slice(-NOTICED_RECENT));
  const activeSince = activeSinceFor(through);
  const currentYear = through.slice(0, 4);
  const queries = [];
  const add = (query, fresh) => queries.push({ query, fresh });
  for (const { topic } of [...AREAS, BASELINE]) {
    for (const month of months) add(monthQuery(topic, month), recent.has(month));
  }
  for (const topic of NOTICED_FOR) for (const month of months) add(noticedQuery(topic, month), noticedRecent.has(month));
  // Survival queries carry the active-since date, so they're new each month anyway.
  for (const topic of SURVIVAL_FOR) for (const month of months) add(activeQuery(topic, month, activeSince), false);
  for (const topic of MIX_FOR) {
    for (const year of yearsThrough(through)) {
      const fresh = year === currentYear;
      add(yearQuery(topic, year, through), fresh);
      for (const language of LANGUAGES) add(languageQuery(topic, year, through, language), fresh);
      for (const { id } of LICENSES) add(licenseQuery(topic, year, through, id), fresh);
    }
  }
  return { through, activeSince, queries };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function search(query, token) {
  const url = `https://api.github.com/search/repositories?${new URLSearchParams({ q: query, per_page: '1' })}`;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'caio-forum-data-atlas' } });
    if (response.ok) {
      const body = await response.json();
      return { n: body.total_count, incomplete: body.incomplete_results };
    }
    if ([403, 429].includes(response.status)) {
      const retryAfter = Number(response.headers.get('retry-after')) || 0;
      const reset = Number(response.headers.get('x-ratelimit-reset')) || 0;
      const wait = Math.min(120, Math.max(5, retryAfter || reset - Math.floor(Date.now() / 1000) + 2));
      console.log(`  rate limited, waiting ${wait}s`);
      await sleep(wait * 1000);
    } else if (response.status >= 500) {
      await sleep(10000 * attempt);
    } else {
      throw new Error(`GitHub search failed (${response.status}) for: ${query}`);
    }
  }
  throw new Error(`GitHub search kept failing for: ${query}`);
}

async function main() {
  const through = arg('--through') || lastCompleteMonth();
  if (!/^\d{4}-\d{2}$/.test(through)) throw new Error('--through must be YYYY-MM');
  const token = process.env.GITHUB_TOKEN || execSync('gh auth token').toString().trim();
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const { activeSince, queries } = plan(through);
  // Fresh queries are re-pulled once per run; `pulledFor` remembers which run.
  const todo = queries.filter(({ query, fresh }) => !cache[query] || (fresh && cache[query].pulledFor !== through));
  console.log(`AI on GitHub: through ${through}, active since ${activeSince}. ${queries.length} queries, ${todo.length} to pull (~${Math.ceil((todo.length * PAUSE_MS) / 60000)} min).`);

  const save = () => {
    const keep = new Set(queries.map(({ query }) => query)); // drop entries no longer used (e.g. old survival dates)
    writeFileSync(CACHE, `${JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([query]) => keep.has(query)).sort()), null, 0)}\n`);
  };
  for (const [i, { query }] of todo.entries()) {
    cache[query] = { ...(await search(query, token)), pulledFor: through };
    if (i % 25 === 0 || i === todo.length - 1) { save(); console.log(`  ${i + 1}/${todo.length}`); }
    await sleep(PAUSE_MS);
  }
  save();
  console.log(`Done. Next: node scripts/data-atlas/ai-on-github/build.mjs --results ${CACHE} --through ${through} --active-since ${activeSince}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exit(1); });
