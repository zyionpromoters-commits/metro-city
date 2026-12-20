// Side lengths shown to buyers. With public/data/plot-sides.json (the figures written on the CAD plan, from
// tools/cad-sides) each side shows its plan figure, and a side the plan gives no figure for shows its drawn length
// rounded to ½ ft. Without that file every side shows its drawn length (to 0.1 ft), as before.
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
  if (!p.planSides) return fmt1(ft(m));
  const v = p.planSides[k];
  return fmtFt(v != null ? v : Math.round(ft(m) * 2) / 2);
}

/** Every side in order around the plot, for the card: ["45", "30", "45", "30"]. */
export const sideTexts = p => p.poly.map((_, k) => sideText(p, k)).filter(Boolean);

/** The main frontage: the plan figure of the side along the road ({ text, exact }), from the drawn frontage length. */
export function frontText(p) {
  const f = p.front?.[0];
  if (!(f > 0)) return null;
  if (p.planSides) {
    let best = -1, bd = Infinity;
    p.poly.forEach((_, k) => { const d = Math.abs(edgeM(p, k) - f); if (d < bd) { bd = d; best = k; } });
    if (best >= 0 && bd < 0.3 && p.planSides[best] != null) return { text: fmtFt(p.planSides[best]), exact: true };
  }
  return { text: fmt1(ft(f)), exact: false };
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
