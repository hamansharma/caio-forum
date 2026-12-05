import { AI_ON_GITHUB_VERSION } from './aiOnGithubVersion';

// Data sets shown in the Data Atlas (/playground/data-atlas). Each entry has
// its own page; data files live under public/data-atlas/<id>/<version>/ so a
// new version gets a new URL and old copies can be cached indefinitely.
// `newUntil` (YYYY-MM-DD) shows a "New" badge on a recently added dataset.

// "2026-10" → "October 2026"
function monthName(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export const DATASETS = [
  {
    id: 'us-public-schools',
    title: 'US Public Schools',
    summary: 'Every US public school from the 2024–25 NCES directory, with enrollment, staffing, lunch-program and demographic data plus neighborhood economics.',
    kind: 'Interactive map',
    rows: 102178,
    rowsLabel: 'schools',
    period: 'Locations 2024–25 · Characteristics 2022–23',
    sources: [
      { name: 'NCES Common Core of Data via data.gov', url: 'https://nces.ed.gov/ccd/' },
      { name: 'U.S. Census Bureau ACS 2020–2024', url: 'https://www.census.gov/programs-surveys/acs' },
      { name: 'NCES EDGE School Neighborhood Poverty Estimates', url: 'https://nces.ed.gov/programs/edge/economic/neighborhoodpoverty' },
    ],
    dataUrl: '/data-atlas/us-public-schools/v1',
    highlights: ['Free or reduced-price lunch', 'Students per teacher', 'Enrollment', 'Neighborhood home values', 'Neighborhood income'],
  },
  {
    id: 'ai-on-github',
    title: 'AI on GitHub',
    summary: 'How much open-source AI is being built since 2018: growth by area, what lasts, and the languages and licenses behind it, from public GitHub data.',
    kind: 'Interactive charts',
    rows: 10,
    rowsLabel: 'AI areas, counted monthly',
    period: `January 2018 – ${monthName(AI_ON_GITHUB_VERSION.version)}`,
    sources: [
      { name: 'GitHub search API (public repositories)', url: 'https://docs.github.com/en/rest/search/search#search-repositories' },
    ],
    // Rebuilt monthly by scripts/data-atlas/ai-on-github, which updates aiOnGithubVersion.js.
    dataUrl: `/data-atlas/ai-on-github/${AI_ON_GITHUB_VERSION.version}`,
    highlights: ['Agents', 'RAG', 'LLM apps', 'Survival', 'Languages', 'Licenses'],
    newUntil: '2027-02-01', // launched November 2026: a "New" badge until then
  },
];

export const datasetById = id => DATASETS.find(dataset => dataset.id === id);
export const dataAtlasPath = id => (id ? `/playground/data-atlas/${id}` : '/playground/data-atlas');
