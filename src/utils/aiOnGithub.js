// Figures derived from the AI on GitHub data file
// (scripts/data-atlas/ai-on-github/build.mjs). Areas overlap (a repo can carry
// several topics), so these never add areas together.

const sum = values => (values.some(value => value == null) ? null : values.reduce((a, b) => a + b, 0));

// The newest calendar year with all twelve months.
export const lastFullYear = data => {
  const [year, month] = data.months.at(-1).split('-').map(Number);
  return month === 12 ? year : year - 1;
};

export const years = data => [...new Set(data.months.map(month => month.slice(0, 4)))];

export const yearTotal = (data, values, year) =>
  sum(data.months.map((month, i) => (month.startsWith(String(year)) ? values[i] : undefined)).filter(v => v !== undefined));

// Yearly totals for a monthly series (the current, partial year included).
export const yearly = (data, values) => years(data).map(year => yearTotal(data, values, year));

export function growth(data, values, year) {
  const now = yearTotal(data, values, year);
  const before = yearTotal(data, values, year - 1);
  return now == null || !before ? null : now / before - 1;
}

// The area that grew most in `year`, ignoring areas too small to be meaningful.
export function fastestGrowing(data, year, minPrevious = 200) {
  return data.areas
    .map(area => ({ area, prev: yearTotal(data, area.counts, year - 1), change: growth(data, area.counts, year) }))
    .filter(item => item.change != null && item.prev >= minPrevious)
    .sort((a, b) => b.change - a.change)[0] || null;
}

// Last three months against the same three months a year earlier (avoids
// seasonal dips such as December), sorted from most rising to most cooling.
export function momentum(data, minPrevious = 50) {
  const n = data.months.length;
  if (n < 15) return [];
  return data.areas.map(area => {
    const recent = sum(area.counts.slice(n - 3));
    const yearAgo = sum(area.counts.slice(n - 15, n - 12));
    return { area, recent, yearAgo, change: recent == null || !yearAgo || yearAgo < minPrevious ? null : recent / yearAgo - 1 };
  }).filter(item => item.change != null).sort((a, b) => b.change - a.change);
}

// Share of a cohort (repos created in `year`) still updated since data.activeSince.
export function stillActive(data, topic, year) {
  const row = data.survival?.[topic]?.find(item => item.year === String(year));
  return row && row.created && row.active != null ? row.active / row.created : null;
}

// Language or license mix as rows of parts, with "Other" (or "Other or none")
// for whatever the named parts don't cover. Years below `minTotal` are skipped.
export function mixRows(mix, otherLabel, minTotal = 100) {
  return mix.years.map((year, i) => {
    const total = mix.totals[i];
    if (total == null || total < minTotal || mix.series.some(s => s.counts[i] == null)) return null;
    const parts = mix.series.map(s => ({ name: s.name, value: s.counts[i] }));
    const named = parts.reduce((a, part) => a + part.value, 0);
    return { label: year, parts: [...parts, { name: otherLabel, value: Math.max(0, total - named) }] };
  }).filter(Boolean);
}

export const formatChange = change => (change == null ? '—' : `${change >= 0 ? '+' : '−'}${Math.round(Math.abs(change) * 100)}%`);
