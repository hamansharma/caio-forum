// Turns raw GitHub search counts (results.json from the data pull: query →
// { n, incomplete }) into the data file the AI on GitHub page reads:
// public/data-atlas/ai-on-github/<through>/data.json
//
//   node scripts/data-atlas/ai-on-github/build.mjs [--complete] [--through YYYY-MM] [--active-since YYYY-MM-DD] [--results path]
//
// Defaults match pull.mjs: the last complete month, its six-month "active since"
// date, and the repo's cache.json. --complete fails if any count is missing.
//
// Missing counts (a pull still in progress) become null, and the page shows
// gaps rather than zeros.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AREAS, BASELINE, FIRST_MONTH, LANGUAGES, LICENSES, MIX_FOR, NOTICED_FOR, NOTICED_STARS, SURVIVAL_FOR,
  activeQuery, activeSinceFor, languageQuery, licenseQuery, monthQuery, monthsBetween, noticedQuery, yearQuery, yearsThrough,
} from './areas.js';
import { lastCompleteMonth } from './pull.mjs';

const args = process.argv.slice(2);
const arg = (flag, fallback) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : fallback; };
const through = arg('--through') || lastCompleteMonth();
const activeSince = arg('--active-since') || activeSinceFor(through);
const resultsPath = arg('--results') || join(dirname(fileURLToPath(import.meta.url)), 'cache.json');
if (!/^\d{4}-\d{2}$/.test(through) || !/^\d{4}-\d{2}-\d{2}$/.test(activeSince)) {
  throw new Error('Usage: build.mjs [--complete] [--through YYYY-MM] [--active-since YYYY-MM-DD] [--results path]');
}

const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
let missing = 0;
let incomplete = 0;
const count = query => {
  const hit = results[query];
  if (!hit) { missing += 1; return null; }
  if (hit.incomplete) incomplete += 1;
  return hit.n;
};

const months = monthsBetween(FIRST_MONTH, through);
const years = yearsThrough(through);
const monthly = queryFor => months.map(month => count(queryFor(month)));
const sumYear = (series, year) => {
  const values = months.map((month, i) => (month.startsWith(year) ? series[i] : undefined)).filter(value => value !== undefined);
  return values.some(value => value === null) ? null : values.reduce((a, b) => a + b, 0);
};

const series = ({ id, label, topic }) => ({
  id, label, topic,
  counts: monthly(month => monthQuery(topic, month)),
  noticed: NOTICED_FOR.includes(topic) ? monthly(month => noticedQuery(topic, month)) : null,
});

const survival = Object.fromEntries(SURVIVAL_FOR.map(topic => {
  const created = monthly(month => monthQuery(topic, month));
  const active = monthly(month => activeQuery(topic, month, activeSince));
  return [topic, years.map(year => ({ year, created: sumYear(created, year), active: sumYear(active, year) }))];
}));

const mix = (topic, part) => ({
  years,
  totals: years.map(year => count(yearQuery(topic, year, through))),
  series: part === 'languages'
    ? LANGUAGES.map(name => ({ name, counts: years.map(year => count(languageQuery(topic, year, through, name))) }))
    : LICENSES.map(({ id, label }) => ({ name: label, counts: years.map(year => count(licenseQuery(topic, year, through, id))) })),
});

const data = {
  version: through,
  built: new Date().toISOString().slice(0, 10),
  noticedStars: NOTICED_STARS,
  activeSince,
  months,
  areas: AREAS.map(series),
  baseline: series(BASELINE),
  survival,
  languages: Object.fromEntries(MIX_FOR.map(topic => [topic, mix(topic, 'languages')])),
  licenses: Object.fromEntries(MIX_FOR.map(topic => [topic, mix(topic, 'licenses')])),
  quality: { missing, incomplete },
};

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const folder = join(root, 'public/data-atlas/ai-on-github');
const out = join(folder, through, 'data.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data));
// The page and the Data Atlas card read the current version from here.
writeFileSync(join(root, 'src/data/aiOnGithubVersion.js'), `// Written by scripts/data-atlas/ai-on-github/build.mjs: the data month the site shows.\nexport const AI_ON_GITHUB_VERSION = ${JSON.stringify({ version: through, built: data.built, activeSince }, null, 2)};\n`);
// Keep the three newest monthly folders (each URL is cached for a year, so a
// page opened just before a deploy still finds its file).
readdirSync(folder).filter(name => /^\d{4}-\d{2}$/.test(name)).sort().slice(0, -3).forEach(name => rmSync(join(folder, name), { recursive: true }));
console.log(`Wrote ${out}\n  version: ${through}\n  missing counts: ${missing}, incomplete: ${incomplete}`);
if (missing && args.includes('--complete')) { console.error('Some counts are missing; run pull.mjs first.'); process.exit(1); }
