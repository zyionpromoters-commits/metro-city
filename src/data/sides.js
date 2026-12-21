// Side lengths shown to buyers. With public/data/plot-sides.json (the figures written on the CAD plan, from
// tools/cad-sides) each side shows its plan figure, and a side the plan gives no figure for shows its drawn length
// rounded to ½ ft. Without that file every side shows its drawn length (to 0.1 ft), as before.
// For available plots the client's sheet (public/data/plot-sheet.json, from tools/plot-sheet) is final and
// replaces both: its sides (as typed in the sheet, e.g. "41.6"), area and cents are shown (attachSheet).
// The drawing (layout.json) is never changed: only the numbers shown.
import { ft, fmt1 } from './units.js';

const MIN_SIDE_M = 1;   // shorter edges are slivers of the drawing, not real sides

/** 45 → "45", 45.5 → "45.5", 46.67 → "46.7" */
export const fmtFt = v => (Math.abs(v - Math.round(v)) < 0.01 ? String(Math.round(v)) : fmt1(v).replace(/\.0$/, ''));

const edgeM = (p, k) => { const a = p.poly[k], b = p.poly[(k + 1) % p.poly.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };

/** Length of side k in ft as a display string, or null for a sliver. */
export function sideText(p, k) {
  const m = edgeM(p, k);
  if (m < MIN_SIDE_M) return null;
  if (p.sheetEdgeLabels?.[k]) return p.sheetEdgeLabels[k];        // as typed in the client's sheet
  if (!p.planSides) return fmt1(ft(m));
  const v = p.planSides[k];
  return fmtFt(v != null ? v : Math.round(ft(m) * 2) / 2);
}

/** Every side in order around the plot, for the card: ["45", "30", "45", "30"] (the client's sheet order, if any). */
export const sideTexts = p => (p.sheetLabels ? p.sheetLabels : p.sheetSides ? p.sheetSides.map(fmtFt) : p.poly.map((_, k) => sideText(p, k)).filter(Boolean));

/** The main frontage: the plan figure of the side along the road ({ text, exact }), from the drawn frontage length. */
export function frontText(p) {
  const f = p.front?.[0];
  if (!(f > 0)) return null;
  if (p.planSides) {
    let best = -1, bd = Infinity;
    p.poly.forEach((_, k) => { const d = Math.abs(edgeM(p, k) - f); if (d < bd) { bd = d; best = k; } });
    if (best >= 0 && bd < 0.3 && p.sheetEdgeLabels?.[best]) return { text: p.sheetEdgeLabels[best], exact: true };
    if (best >= 0 && bd < 0.3 && p.planSides[best] != null) return { text: fmtFt(p.planSides[best]), exact: true };
  }
  return { text: fmt1(ft(f)), exact: false };
}

/** For the plots that are available, the client's sheet is final (public/data/plot-sheet.json, from
 *  tools/plot-sheet): its sides on the card, its figures on the 3D side labels (where they fit the drawn shape
 *  side for side), and its area in sq.ft and cents. Call after attachPlanSides. */
export function attachSheet(plots, file, status = {}) {
  const F = file?.plots;
  if (!F) return 0;
  let n = 0;
  for (const p of plots) {
    const v = F[p.n];
    if (!v || (status[p.n] && status[p.n] !== 'available')) continue;   // only while the plot is available
    if (!Array.isArray(v.sides) || !v.sides.length || v.sides.some(x => !(x > 0)) || !(v.sqft > 0)) continue;
    p.sheetSides = v.sides;
    if (Array.isArray(v.labels) && v.labels.length === v.sides.length) p.sheetLabels = v.labels.map(String);
    p.areaSqft = v.sqft;
    p.areaCent = v.cent > 0 ? v.cent : Math.round(v.sqft / 435.6 * 1000) / 1000;
    if (Array.isArray(v.edges) && v.edges.length === p.poly.length) {
      p.planSides = v.edges.map((x, k) => x ?? p.planSides?.[k] ?? null);
      if (Array.isArray(v.edgeLabels) && v.edgeLabels.length === p.poly.length) p.sheetEdgeLabels = v.edgeLabels;
    }
    n++;
  }
  return n;
}

/** Attach the plan figures to the plots (only where they fit the drawn shape side for side). */
export function attachPlanSides(plots, file) {
  const S = file?.sides;
  if (!S) return 0;
  let n = 0;
  for (const p of plots) {
    const v = S[p.n];
    if (Array.isArray(v) && v.length === p.poly.length && v.every(x => x == null || x > 0)) { p.planSides = v; n++; }
  }
  return n;
}
