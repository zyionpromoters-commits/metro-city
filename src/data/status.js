// Plot status, colour modes and legend entries (shared by the 3D view and the Google map).
import { S, statusOf, plot } from '../state.js';
import { sqft, fmtInt } from './units.js';

export const STATUSES = ['available', 'booked', 'sold'];
export const statusName = n => { const v = statusOf(n); return v[0].toUpperCase() + v.slice(1); };

export function statusCounts() {
  const c = { available: 0, booked: 0, sold: 0 };
  S.layout.plots.forEach(p => c[statusOf(p.n)]++);
  return c;
}

/** First compass word of the plot's main facing: "North-West" -> "North". */
export const facingKey = p => String(p.facing[0] || '').split(/[- ]/)[0];

export function sizeBand(p) {
  const [a, b] = S.project.sizeBands || [1345, 1615];
  const s = p.areaSqft ?? sqft(p.area);
  return s < a ? 0 : s <= b ? 1 : 2;
}

/** CSS colour of a plot in the current colour mode. */
export function plotColor(p) {
  const C = S.project.colors || {};
  if (S.mode === 'status') return C.status?.[statusOf(p.n)] || '#e8b53a';
  if (S.mode === 'size') return (C.size || ['#bcd8ec', '#6fa8d6', '#2f6aa8'])[sizeBand(p)];
  return C.facing?.[facingKey(p)] || '#cccccc';
}
export const plotColorN = n => plotColor(plot(n));

export function legendItems() {
  const C = S.project.colors || {};
  if (S.mode === 'status') {
    const c = statusCounts();
    return STATUSES.map(s => [C.status[s], `${s[0].toUpperCase() + s.slice(1)} (${c[s]})`]);
  }
  if (S.mode === 'size') {
    const [a, b] = S.project.sizeBands || [1345, 1615];
    const col = C.size || [];
    return [[col[0], `Below ${fmtInt(a)} sq.ft`], [col[1], `${fmtInt(a)} – ${fmtInt(b)} sq.ft`], [col[2], `Above ${fmtInt(b)} sq.ft`]];
  }
  return ['North', 'South', 'East', 'West'].map(d => [C.facing?.[d], `${d} facing`]);
}
