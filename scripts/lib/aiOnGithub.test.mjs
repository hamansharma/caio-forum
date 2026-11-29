import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeSinceFor, monthRange, monthsBetween, yearSpan } from '../data-atlas/ai-on-github/areas.js';
import { lastCompleteMonth, plan } from '../data-atlas/ai-on-github/pull.mjs';
import { fastestGrowing, growth, lastFullYear, mixRows, momentum, stillActive, yearly } from '../../src/utils/aiOnGithub.js';

test('month helpers', () => {
  assert.equal(monthRange('2024-02'), '2024-02-01..2024-02-29', 'leap year');
  assert.equal(monthRange('2025-12'), '2025-12-01..2025-12-31');
  assert.deepEqual(monthsBetween('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.equal(yearSpan(2026, '2026-10'), '2026-01-01..2026-10-31', 'current year stops at the data month');
  assert.equal(activeSinceFor('2026-10'), '2026-05-01');
  assert.equal(activeSinceFor('2026-03'), '2025-10-01', 'crosses a year');
  assert.equal(lastCompleteMonth(new Date('2026-12-02T09:00:00Z')), '2026-11');
  assert.equal(lastCompleteMonth(new Date('2027-01-02T09:00:00Z')), '2026-12');
});

test('the pull plan only marks recent data as needing a fresh pull', () => {
  const { queries, activeSince } = plan('2026-10');
  assert.equal(activeSince, '2026-05-01');
  assert.equal(new Set(queries.map(q => q.query)).size, queries.length, 'no duplicate queries');
  assert.ok(queries.find(q => q.query.includes('created:2026-10-01..2026-10-31') && q.query.startsWith('topic:llm fork')).fresh);
  assert.ok(!queries.find(q => q.query === 'topic:llm fork:false size:>0 created:2019-03-01..2019-03-31').fresh);
});

const data = {
  months: monthsBetween('2024-01', '2025-12'),
  noticedStars: 10,
  activeSince: '2025-07-01',
  areas: [
    { id: 'a', label: 'A', counts: Array(24).fill(0).map((_, i) => (i < 12 ? 100 : 300)) },
    { id: 'b', label: 'B', counts: Array(24).fill(0).map((_, i) => (i < 12 ? 10 : 50)) },
  ],
  survival: { a: [{ year: '2024', created: 1200, active: 300 }] },
};

test('yearly totals, growth and the fastest-growing area', () => {
  assert.equal(lastFullYear(data), 2025);
  assert.deepEqual(yearly(data, data.areas[0].counts), [1200, 3600]);
  assert.equal(growth(data, data.areas[0].counts, 2025), 2);
  assert.equal(fastestGrowing(data, 2025).area.id, 'a', 'B grew faster but is too small to count');
  assert.equal(stillActive(data, 'a', 2024), 0.25);
});

test('momentum compares the last three months with the same months a year earlier', () => {
  const [first] = momentum(data, 10);
  assert.equal(first.area.id, 'b');
  assert.equal(Math.round(first.change * 100), 400);
});

test('mix rows add an "other" share and skip thin years', () => {
  const rows = mixRows({ years: ['2024', '2025'], totals: [50, 1000], series: [{ name: 'Python', counts: [40, 700] }] }, 'Other');
  assert.deepEqual(rows, [{ label: '2025', parts: [{ name: 'Python', value: 700 }, { name: 'Other', value: 300 }] }]);
});
