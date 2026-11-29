// The AI areas tracked by the "AI on GitHub" Data Atlas dataset. Each area is
// measured by one GitHub topic (search can't OR topics together, and adding
// separate topics would double-count repos tagged with both). Shared by the
// data pull and the build step, so both always agree.
export const AREAS = [
  { id: 'llm', label: 'LLM apps', topic: 'llm' },
  { id: 'agents', label: 'Agents', topic: 'ai-agents' },
  { id: 'rag', label: 'RAG', topic: 'rag' },
  { id: 'fine-tuning', label: 'Fine-tuning', topic: 'fine-tuning' },
  { id: 'inference', label: 'Inference', topic: 'llm-inference' },
  { id: 'evaluation', label: 'Evaluation', topic: 'llm-evaluation' },
  { id: 'vector-db', label: 'Vector databases', topic: 'vector-database' },
  { id: 'coding', label: 'AI coding', topic: 'code-generation' },
  { id: 'multimodal', label: 'Multimodal', topic: 'multimodal' },
  { id: 'safety', label: 'Safety', topic: 'ai-safety' },
];
// For scale: all machine-learning repos.
export const BASELINE = { id: 'machine-learning', label: 'All machine learning', topic: 'machine-learning' };

export const FIRST_MONTH = '2018-01';
// Every repo counted: not a fork, not empty.
export const BASE_QUERY = 'fork:false size:>0';
export const NOTICED_STARS = 10;
export const LANGUAGES = ['Python', 'TypeScript', 'JavaScript', 'Jupyter Notebook', 'Go', 'Rust', 'Java', 'C++'];
export const LICENSES = [
  { id: 'mit', label: 'MIT' }, { id: 'apache-2.0', label: 'Apache 2.0' }, { id: 'gpl-3.0', label: 'GPL 3.0' },
  { id: 'agpl-3.0', label: 'AGPL 3.0' }, { id: 'bsd-3-clause', label: 'BSD 3-Clause' },
];

export function monthsBetween(first, last) {
  const months = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m === 13) { y += 1; m = 1; }
  }
  return months;
}

// "2024-02" → "2024-02-01..2024-02-29"
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-01..${month}-${String(last).padStart(2, '0')}`;
}

// ── Query plan: the exact GitHub search strings the pull runs and the build reads ──
// Topics with extra series (the "noticed" stars view, survival, language and license mix).
export const NOTICED_FOR = ['llm', 'ai-agents', 'rag', 'machine-learning'];
export const SURVIVAL_FOR = ['llm', 'ai-agents', 'machine-learning'];
export const MIX_FOR = ['llm', 'machine-learning'];

export const monthQuery = (topic, month, extra = '') => `topic:${topic} ${BASE_QUERY}${extra} created:${monthRange(month)}`;
export const noticedQuery = (topic, month) => monthQuery(topic, month, ` stars:>=${NOTICED_STARS}`);
export const activeQuery = (topic, month, activeSince) => monthQuery(topic, month, ` pushed:>=${activeSince}`);
export const yearSpan = (year, through) => (String(year) === through.slice(0, 4) ? `${year}-01-01..${monthRange(through).split('..')[1]}` : `${year}-01-01..${year}-12-31`);
export const yearQuery = (topic, year, through, extra = '') => `topic:${topic} ${BASE_QUERY}${extra} created:${yearSpan(year, through)}`;
export const languageQuery = (topic, year, through, language) => yearQuery(topic, year, through, ` language:"${language}"`);
export const licenseQuery = (topic, year, through, license) => yearQuery(topic, year, through, ` license:${license}`);

export const yearsThrough = through => Array.from({ length: Number(through.slice(0, 4)) - Number(FIRST_MONTH.slice(0, 4)) + 1 }, (_, i) => String(Number(FIRST_MONTH.slice(0, 4)) + i));

// Survival counts repos still updated in the last six months: since the first
// day of the month five months before `through` (through 2026-10 → 2026-05-01).
export function activeSinceFor(through) {
  const [y, m] = through.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1 - 5, 1));
  return start.toISOString().slice(0, 10);
}
