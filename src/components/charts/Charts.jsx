import React, { useEffect, useRef, useState } from 'react';
import './Charts.css';

// Small SVG charts for the Data Atlas (no charting library). Each one sizes to
// its container, uses the site's colors, and shows exact values on hover.

// Categorical colors, readable on both the dark and daylight themes. A series
// keeps its color when others are filtered out.
export const SERIES_COLORS = ['#5b8def', '#f08a4b', '#2fb488', '#e5a823', '#e47ba4', '#7c6af7', '#4fb3d9', '#c58ad9'];
export const MUTED = 'var(--text-muted)';
const fmt = new Intl.NumberFormat('en-US');
export const formatCount = value => (value == null ? '—' : fmt.format(Math.round(value)));
const compact = value => (value >= 10000 ? `${Math.round(value / 1000)}k` : value >= 1000 ? `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(value));

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

// Round "nice" maximum and ticks for a value axis.
function niceTicks(max, count = 4) {
  if (!max) return { top: 1, ticks: [0, 1] };
  const raw = max / count;
  const step = [1, 2, 2.5, 5, 10].map(n => n * 10 ** Math.floor(Math.log10(raw))).find(n => n >= raw);
  const top = Math.ceil(max / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

export function Legend({ items }) {
  return (
    <div className="chart-legend">
      {items.map(item => (
        <span key={item.label}>
          <i style={{ background: item.dashed ? 'transparent' : item.color, borderColor: item.color }} className={item.dashed ? 'dashed' : ''} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

// Lines over time. series: [{ label, values (null = no data), color, dashed?, fill? }].
// markers: [{ index, label }] draws a dashed vertical line (e.g. "ChatGPT launch").
export function LineChart({ labels, series, markers = [], height = 260, tickLabel = label => label, ariaLabel }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { top: 14, right: 12, bottom: 24, left: 44 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const { top, ticks } = niceTicks(Math.max(0, ...series.flatMap(s => s.values.filter(v => v != null))));
  const x = i => pad.left + (labels.length < 2 ? 0 : (i / (labels.length - 1)) * innerW);
  const y = v => pad.top + innerH - (v / top) * innerH;
  const path = values => values.reduce((d, v, i) => (v == null ? d : `${d}${d && values[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`), '');
  const area = values => {
    const runs = [];
    values.forEach((v, i) => { if (v != null) { if (!runs.length || values[i - 1] == null) runs.push([]); runs.at(-1).push(i); } });
    return runs.map(run => `M${x(run[0])},${y(0)}${run.map(i => `L${x(i)},${y(values[i])}`).join('')}L${x(run.at(-1))},${y(0)}Z`).join('');
  };
  const onMove = event => {
    const box = event.currentTarget.getBoundingClientRect();
    const i = Math.round(((event.clientX - box.left - pad.left) / innerW) * (labels.length - 1));
    setHover(i >= 0 && i < labels.length ? i : null);
  };
  const shownTicks = labels.map((label, i) => ({ i, text: tickLabel(label, i) })).filter(tick => tick.text);
  const tickEvery = Math.max(1, Math.ceil(shownTicks.length / Math.max(1, Math.floor(innerW / 56))));

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className="chart-grid" />
              <text x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{compact(t)}</text>
            </g>
          ))}
          {shownTicks.filter((_, k) => k % tickEvery === 0).map(tick => (
            <text key={tick.i} x={x(tick.i)} y={height - 6} textAnchor="middle" className="chart-tick">{tick.text}</text>
          ))}
          {markers.map(m => (
            <g key={m.label}>
              <line x1={x(m.index)} x2={x(m.index)} y1={pad.top} y2={pad.top + innerH} className="chart-marker" />
              <text x={x(m.index) + 4} y={pad.top + 10} className="chart-tick">{m.label}</text>
            </g>
          ))}
          {series.map(s => s.fill && <path key={`${s.label}-fill`} d={area(s.values)} fill={s.color} opacity="0.12" />)}
          {series.map(s => <path key={s.label} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />)}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} className="chart-crosshair" />
              {series.map(s => s.values[hover] != null && <circle key={s.label} cx={x(hover)} cy={y(s.values[hover])} r="4" fill={s.color} className="chart-dot" />)}
            </g>
          )}
        </svg>
      )}
      {hover != null && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), 70), width - 70) }}>
          <strong>{labels[hover]}</strong>
          {series.map(s => <span key={s.label}><i style={{ background: s.color }} />{s.label}: {formatCount(s.values[hover])}</span>)}
        </div>
      )}
    </div>
  );
}

// Vertical bars. bars: [{ label, value (null = no data), note? }]; format shows values.
export function BarChart({ bars, color = SERIES_COLORS[0], height = 210, format = formatCount, max, ariaLabel }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { top: 18, right: 8, bottom: 24, left: 40 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const { top, ticks } = niceTicks(max ?? Math.max(0, ...bars.map(b => b.value ?? 0)));
  const slot = bars.length ? innerW / bars.length : 0;
  const barW = Math.min(28, slot * 0.6);
  const y = v => pad.top + innerH - (v / top) * innerH;
  return (
    <div className="chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className="chart-grid" />
              <text x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{format(t)}</text>
            </g>
          ))}
          {bars.map((b, i) => {
            const cx = pad.left + slot * i + slot / 2;
            return (
              <g key={b.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={pad.left + slot * i} y={pad.top} width={slot} height={innerH} fill="transparent" />
                {b.value != null && <path d={`M${cx - barW / 2},${y(0)}V${y(b.value) + 4}q0,-4 4,-4h${barW - 8}q4,0 4,4V${y(0)}Z`} fill={color} opacity={hover == null || hover === i ? 1 : 0.55} />}
                <text x={cx} y={height - 6} textAnchor="middle" className="chart-tick">{b.label}</text>
                {hover === i && b.value != null && <text x={cx} y={y(b.value) - 6} textAnchor="middle" className="chart-value">{format(b.value)}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {hover != null && bars[hover]?.note && <div className="chart-note">{bars[hover].label}: {bars[hover].note}</div>}
    </div>
  );
}

// One horizontal 100% bar per row, split into parts.
// rows: [{ label, parts: [{ name, value }] }], colors: { [name]: color }.
export function ShareBars({ rows, colors, ariaLabel }) {
  const [hover, setHover] = useState(null);
  return (
    <div className="share-bars" role="img" aria-label={ariaLabel}>
      {rows.map(row => {
        const total = row.parts.reduce((sum, part) => sum + part.value, 0) || 1;
        return (
          <div className="share-row" key={row.label}>
            <span className="share-label">{row.label}</span>
            <div className="share-track">
              {row.parts.filter(part => part.value > 0).map(part => (
                <span key={part.name} style={{ width: `${(part.value / total) * 100}%`, background: colors[part.name] }}
                  onMouseEnter={() => setHover(`${row.label}: ${part.name} ${Math.round((part.value / total) * 100)}% (${formatCount(part.value)})`)}
                  onMouseLeave={() => setHover(null)} />
              ))}
            </div>
          </div>
        );
      })}
      <div className="chart-note" aria-live="polite">{hover || ' '}</div>
    </div>
  );
}
