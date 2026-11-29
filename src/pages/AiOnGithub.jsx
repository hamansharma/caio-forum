import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Compass, Info, TrendingDown, TrendingUp } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { pageData } from '../utils/pageData';
import usePageMeta from '../hooks/usePageMeta';
import PageGuide from '../components/PageGuide';
import { BarChart, Legend, LineChart, MUTED, SERIES_COLORS, ShareBars, formatCount } from '../components/charts/Charts';
import { dataAtlasPath, datasetById } from '../data/dataAtlas';
import { fastestGrowing, formatChange, growth, lastFullYear, mixRows, momentum, stillActive, yearTotal, yearly, years } from '../utils/aiOnGithub';
import './AiOnGithub.css';

const dataset = datasetById('ai-on-github');
// Each area keeps one color whichever is shown (8 colors for 10 areas, so two repeat).
const AREA_COLOR = { llm: 0, agents: 1, rag: 2, 'fine-tuning': 3, inference: 4, evaluation: 5, 'vector-db': 6, coding: 7, multimodal: 0, safety: 1 };
const colorFor = id => SERIES_COLORS[AREA_COLOR[id] ?? 0];
const MIX_COLORS = {
  Python: SERIES_COLORS[0], TypeScript: SERIES_COLORS[1], JavaScript: SERIES_COLORS[3], 'Jupyter Notebook': SERIES_COLORS[2], Go: SERIES_COLORS[6],
  Rust: SERIES_COLORS[4], Java: SERIES_COLORS[7], 'C++': SERIES_COLORS[5], Other: MUTED,
  MIT: SERIES_COLORS[0], 'Apache 2.0': SERIES_COLORS[2], 'GPL 3.0': SERIES_COLORS[1], 'AGPL 3.0': SERIES_COLORS[4], 'BSD 3-Clause': SERIES_COLORS[3], 'Other or none': MUTED,
};
const CHATGPT = '2022-11';
const MIX_TOPICS = [{ topic: 'llm', label: 'LLM apps' }, { topic: 'machine-learning', label: 'All machine learning' }];
// Survival is shown from 2023: an older project only counts in an area if its
// owner added the topic later, which mostly happens to maintained projects, so
// earlier years would look far healthier than they were.
const SURVIVAL_FROM = 2023;
const SURVIVAL_TOPICS = [{ topic: 'llm', label: 'LLM apps' }, { topic: 'ai-agents', label: 'Agents' }, { topic: 'machine-learning', label: 'All machine learning' }];

function useDataset() {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let active = true;
    fetch(`${dataset.dataUrl}/data.json`)
      .then(response => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then(data => active && setState({ data, error: null }))
      .catch(error => active && setState({ data: null, error }));
    return () => { active = false; };
  }, []);
  return state;
}

// The published "What this means for AI leaders" summary: shipped in the page's
// HTML at build time, then refreshed from Firestore so a new approval shows at once.
function useLeaderSummary() {
  const [summary, setSummary] = useState(() => pageData.atlasSummary || null);
  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'atlasSummaries', dataset.id))
      .then(snapshot => { if (active && snapshot.exists() && snapshot.get('published')) setSummary(snapshot.get('published')); })
      .catch(() => {}); // keep the shipped copy
    return () => { active = false; };
  }, []);
  return summary;
}

function Toggle({ options, value, onChange, label }) {
  return (
    <div className="ag-toggle" role="group" aria-label={label}>
      {options.map(option => (
        <button key={option.value} type="button" className={value === option.value ? 'active' : ''} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  );
}

// "What this means for AI leaders": an AI-drafted, admin-approved summary of the
// latest data (wired up with the monthly refresh). Hidden until one is published.
function LeaderSummary({ summary }) {
  if (!summary?.items?.length) return null;
  return (
    <section className="ag-card ag-summary" aria-labelledby="ag-summary-title">
      <div className="ag-summary-head">
        <h2 id="ag-summary-title"><Compass size={17} aria-hidden="true" /> What this means for AI leaders</h2>
        {summary.period && <span>{summary.period} update</span>}
      </div>
      {summary.items.map(item => (
        <div className="ag-summary-item" key={item.finding}>
          <p className="ag-finding">{item.finding}</p>
          <p className="ag-action"><strong>So what:</strong> {item.action}</p>
        </div>
      ))}
    </section>
  );
}

function GrowthSection({ data }) {
  const [areaId, setAreaId] = useState('llm');
  const [view, setView] = useState('monthly');
  const [noticed, setNoticed] = useState(false);
  const [withBaseline, setWithBaseline] = useState(false);
  const area = data.areas.find(item => item.id === areaId);
  const canNotice = Boolean(area.noticed);
  const pick = s => (noticed && s.noticed ? s.noticed : s.counts);
  const series = [
    { label: area.label, values: pick(area), color: colorFor(area.id), fill: true },
    ...(withBaseline ? [{ label: data.baseline.label, values: pick(data.baseline), color: MUTED, dashed: true }] : []),
  ];
  const yearLabels = years(data);
  const labels = view === 'monthly' ? data.months : yearLabels;
  const values = view === 'monthly' ? series : series.map(s => ({ ...s, values: yearly(data, s.values) }));
  const markerIndex = view === 'monthly' ? data.months.indexOf(CHATGPT) : yearLabels.indexOf(CHATGPT.slice(0, 4));

  return (
    <section className="ag-section" aria-labelledby="ag-growth">
      <h2 id="ag-growth">New AI projects</h2>
      <p className="ag-sub">Public repos tagged with each area&apos;s topic, excluding forks and empty repos.{view === 'yearly' ? ` ${data.months.at(-1).slice(0, 4)} is partial (through ${data.months.at(-1)}).` : ''}</p>
      <div className="ag-chips" role="group" aria-label="AI area">
        {data.areas.map(item => (
          <button key={item.id} type="button" className={item.id === areaId ? 'active' : ''} aria-pressed={item.id === areaId}
            onClick={() => { setAreaId(item.id); if (!item.noticed) setNoticed(false); }}>{item.label}</button>
        ))}
      </div>
      <div className="ag-controls">
        <Toggle label="Time scale" value={view} onChange={setView} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
        {canNotice && <Toggle label="Which repos" value={noticed ? 'noticed' : 'all'} onChange={v => setNoticed(v === 'noticed')}
          options={[{ value: 'all', label: 'All' }, { value: 'noticed', label: `${data.noticedStars}+ stars` }]} />}
        <label className="ag-check"><input type="checkbox" checked={withBaseline} onChange={event => setWithBaseline(event.target.checked)} /> Compare with all machine learning</label>
      </div>
      <Legend items={values.map(s => ({ label: s.label, color: s.color, dashed: s.dashed }))} />
      <LineChart labels={labels} series={values} markers={markerIndex >= 0 ? [{ index: markerIndex, label: 'ChatGPT launch' }] : []}
        tickLabel={(label, i) => (view === 'yearly' ? label : label.endsWith('-01') || i === 0 ? label.slice(0, 4) : '')}
        ariaLabel={`New ${area.label} repos per ${view === 'monthly' ? 'month' : 'year'} since ${labels[0]}`} />
      {noticed && <p className="ag-caveat"><AlertTriangle size={13} aria-hidden="true" /> Stars build up over time, so recent months look lower here than they will later.</p>}
    </section>
  );
}

function SurvivalSection({ data }) {
  const [topic, setTopic] = useState('llm');
  const rows = (data.survival?.[topic] || []).filter(row => Number(row.year) >= SURVIVAL_FROM && row.created != null && row.created >= 50);
  const bars = rows.map(row => ({ label: row.year, value: row.active == null ? null : Math.round((row.active / row.created) * 100), note: `${formatCount(row.active)} of ${formatCount(row.created)} still active` }));
  return (
    <section className="ag-section" aria-labelledby="ag-survival">
      <h2 id="ag-survival">What lasts</h2>
      <p className="ag-sub">Share of each year&apos;s new projects updated since {data.activeSince}. Younger projects have had less time to go quiet. Shown from {SURVIVAL_FROM}: older projects count only if they were tagged later, which mostly happens to ones still maintained.</p>
      <Toggle label="Area" value={topic} onChange={setTopic} options={SURVIVAL_TOPICS.filter(t => data.survival?.[t.topic]).map(t => ({ value: t.topic, label: t.label }))} />
      {bars.some(b => b.value != null)
        ? <BarChart bars={bars} color={SERIES_COLORS[2]} format={v => `${v}%`} ariaLabel="Share of each year's projects still active" />
        : <p className="ag-sub">Not enough data yet.</p>}
    </section>
  );
}

function MixSection({ data, kind }) {
  const [topic, setTopic] = useState('llm');
  const mix = data[kind]?.[topic];
  const other = kind === 'languages' ? 'Other' : 'Other or none';
  const rows = mix ? mixRows(mix, other) : [];
  const names = rows[0]?.parts.map(part => part.name) || [];
  return (
    <section className="ag-section" aria-labelledby={`ag-${kind}`}>
      <h2 id={`ag-${kind}`}>{kind === 'languages' ? 'What it’s built in' : 'How open is open?'}</h2>
      <p className="ag-sub">{kind === 'languages' ? 'Main language of new repos, by year.' : 'License of new repos, by year. "Other or none" includes projects with no license, which can’t safely be reused.'}</p>
      <Toggle label="Area" value={topic} onChange={setTopic} options={MIX_TOPICS.map(t => ({ value: t.topic, label: t.label }))} />
      {rows.length ? (
        <>
          <Legend items={names.map(name => ({ label: name, color: MIX_COLORS[name] || MUTED }))} />
          <ShareBars rows={rows} colors={MIX_COLORS} ariaLabel={`${kind} mix of new repos by year`} />
        </>
      ) : <p className="ag-sub">Not enough data yet.</p>}
    </section>
  );
}

export default function AiOnGithub() {
  usePageMeta(`${dataset.title} Charts | Data Atlas | CAIO Forum`, dataset.summary, { canonicalPath: dataAtlasPath(dataset.id) });
  const { data, error } = useDataset();
  const summary = useLeaderSummary();

  const figures = useMemo(() => {
    if (!data) return null;
    const year = lastFullYear(data);
    const llm = data.areas.find(area => area.id === 'llm');
    const agents = data.areas.find(area => area.id === 'agents');
    return {
      year,
      llmTotal: yearTotal(data, llm.counts, year), llmGrowth: growth(data, llm.counts, year),
      agentsTotal: yearTotal(data, agents.counts, year), agentsGrowth: growth(data, agents.counts, year),
      fastest: fastestGrowing(data, year),
      active: stillActive(data, 'llm', year - 1),
      momentum: momentum(data),
    };
  }, [data]);

  return (
    <main className="ag-page">
      <Link to={dataAtlasPath()} className="ag-back"><ArrowLeft size={14} /> Data Atlas</Link>
      <header className="ag-header">
        <h1>{dataset.title}</h1>
        <p>How much open-source AI is being built, in which areas, in which languages, under which licenses, and how much of it lasts. Updated monthly from public GitHub data, since 2018.</p>
      </header>

      {error && <p className="ag-error">The data couldn&apos;t be loaded. Please refresh the page.</p>}
      {!data && !error && <p className="ag-sub">Loading data…</p>}
      {data && figures && (
        <>
          {data.quality?.missing > 0 && <p className="ag-caveat"><AlertTriangle size={13} aria-hidden="true" /> Preview: some counts are still being collected, so parts of the charts are blank.</p>}
          <section className="ag-kpis" aria-label="Headline figures">
            <div><span>New LLM repos, {figures.year}</span><strong>{formatCount(figures.llmTotal)}</strong><em className={figures.llmGrowth >= 0 ? 'up' : 'down'}>{formatChange(figures.llmGrowth)} vs {figures.year - 1}</em></div>
            <div><span>New agent repos, {figures.year}</span><strong>{formatCount(figures.agentsTotal)}</strong><em className={figures.agentsGrowth >= 0 ? 'up' : 'down'}>{formatChange(figures.agentsGrowth)} vs {figures.year - 1}</em></div>
            <div><span>Fastest-growing area, {figures.year}</span><strong>{figures.fastest?.area.label || '—'}</strong><em className="up">{formatChange(figures.fastest?.change)}</em></div>
            <div><span>{figures.year - 1} LLM projects still active</span><strong>{figures.active == null ? '—' : `${Math.round(figures.active * 100)}%`}</strong><em>updated since {data.activeSince}</em></div>
          </section>

          <LeaderSummary summary={summary} />
          <GrowthSection data={data} />

          {figures.momentum.length > 0 && (
            <section className="ag-section" aria-labelledby="ag-momentum">
              <h2 id="ag-momentum">Rising and cooling</h2>
              <p className="ag-sub">New repos in the last three months, against the same months a year earlier.</p>
              <div className="ag-momentum">
                {figures.momentum.map(({ area, change }) => (
                  <div key={area.id}>
                    {change >= 0 ? <TrendingUp size={15} className="up" aria-hidden="true" /> : <TrendingDown size={15} className="down" aria-hidden="true" />}
                    {area.label} <span className={change >= 0 ? 'up' : 'down'}>{formatChange(change)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="ag-two">
            <SurvivalSection data={data} />
            <MixSection data={data} kind="licenses" />
          </div>
          <MixSection data={data} kind="languages" />

          <section className="ag-sources">
            <Info size={14} aria-hidden="true" />
            <p>
              Source: <a href="https://docs.github.com/en/rest/search/search#search-repositories" target="_blank" rel="noopener noreferrer">GitHub search API</a>, counting public repositories by topic, creation month, language and license. Forks and empty repositories are excluded. Each area is one topic (for example <code>llm</code>, <code>ai-agents</code>, <code>rag</code>); topics are chosen by repository owners, so untagged projects aren&apos;t counted, and a project tagged with several topics appears in each. Data through {data.months.at(-1)}, built {data.built}.
            </p>
          </section>
        </>
      )}
      <PageGuide id="ai-on-github" />
    </main>
  );
}
