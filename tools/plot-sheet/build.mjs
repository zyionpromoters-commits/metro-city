#!/usr/bin/env node
// The client's plot sheet (Google Sheet "Plot Details", downloaded as CSV) → public/data/plot-sheet.json.
// For the plots the sheet marks Available, the sheet is final: the site shows its sides, area (sq.ft) and cents.
// Booked and sold plots are left out (the site keeps the CAD plan's sides and the drawn area for them).
// The drawing (layout.json) is not changed.
//
//   curl -L -o tools/plot-sheet/work/sheet.csv "https://docs.google.com/spreadsheets/d/<id>/export?format=csv"
//   node tools/plot-sheet/build.mjs tools/plot-sheet/work/sheet.csv
//
// Sides: the site shows them as typed in the sheet ("41.6"). To place them, ".5" and ".6" (6 inches) are both
// read as ½ ft.
// For the 3D side labels each figure is put on the drawn side it fits (same order around the plot, best
// starting side and direction, compared with the CAD plan's figures: public/data/plot-sides.json); a plot whose sheet has a different number of sides from its drawing keeps the
// CAD plan's figures on its 3D labels (its card still shows the sheet's sides).
import fs from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = process.argv[2];
if (!src) { console.error('usage: node tools/plot-sheet/build.mjs <sheet.csv>'); process.exit(1); }

// a small CSV reader (quoted fields, commas and line breaks inside quotes)
function csv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const [head, ...body] = csv(fs.readFileSync(src, 'utf8').replace(/^\uFEFF/, ''));
const col = re => { const i = head.findIndex(h => re.test(h)); if (i < 0) { console.error(`column not found: ${re}`); process.exit(1); } return i; };
const C = { n: col(/^plot\s*number/i), dim: col(/^dimension/i), sqft: col(/sq\.?\s*ft/i), cent: col(/cent/i), status: col(/^status/i) };

const L = JSON.parse(fs.readFileSync(join(root, 'public/data/layout.json'), 'utf8'));
const P = new Map(L.plots.map(p => [p.n, p]));
// the CAD plan's figure for each drawn side (tools/cad-sides): a better guide than the drawn length where the drawing is off
let PLAN = {}; try { PLAN = JSON.parse(fs.readFileSync(join(root, 'public/data/plot-sides.json'), 'utf8')).sides || {}; } catch { /* none */ }
const FT_PER_M = 3.28084;
const side = t => { const m = t.trim().match(/^(\d+)(?:\.(\d+))?$/); if (!m) return NaN; if (!m[2]) return +m[1]; return m[2] === '5' || m[2] === '6' ? +m[1] + 0.5 : NaN; };

const out = {}, problems = [];
let avail = 0, noFit = 0;
for (const r of body) {
  const n = parseInt(r[C.n], 10);
  if (!(n > 0)) continue;
  if (String(r[C.status]).trim().toLowerCase() !== 'available') continue;
  avail++;
  const p = P.get(n);
  if (!p) { problems.push(`plot ${n}: not in layout.json`); continue; }
  const toks = String(r[C.dim]).split('/').map(s => s.trim()).filter(Boolean);
  const sides = toks.map(side);
  const sqft = parseFloat(String(r[C.sqft]).replace(/,/g, '')), cent = parseFloat(r[C.cent]);
  if (!sides.length || sides.some(isNaN)) problems.push(`plot ${n}: dimension "${r[C.dim]}" not readable`);
  if (!(sqft > 0)) problems.push(`plot ${n}: no area (sq.ft)`);
  if (!(cent > 0)) problems.push(`plot ${n}: no area (cent)`);
  if (!sides.length || sides.some(isNaN) || !(sqft > 0)) continue;
  // lay the sheet's sides on the drawn sides (slivers under 1 m are not sides), matching them against the CAD
  // plan's figure for each side (or the drawn length where the plan has none)
  const idx = p.poly.map((a, k) => { const b = p.poly[(k + 1) % p.poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) * FT_PER_M; return [k, PLAN[n]?.[k] ?? l, l]; }).filter(x => x[2] >= 3.28);
  let edges = null, edgeLabels = null;
  if (idx.length === sides.length) {
    const m = sides.length; let best = null;
    for (let s = 0; s < m; s++) for (const dir of [1, -1]) {
      let e = 0; for (let i = 0; i < m; i++) e += Math.abs(sides[i] - idx[((s + dir * i) % m + m) % m][1]);
      if (!best || e < best.e) best = { e, s, dir };
    }
    edges = p.poly.map(() => null); edgeLabels = p.poly.map(() => null);
    for (let i = 0; i < m; i++) { const k = idx[((best.s + best.dir * i) % m + m) % m][0]; edges[k] = sides[i]; edgeLabels[k] = toks[i]; }
  } else noFit++;
  out[n] = { sides, labels: toks, sqft: Math.round(sqft * 100) / 100, cent: cent > 0 ? cent : Math.round(sqft / 435.6 * 1000) / 1000, ...(edges ? { edges, edgeLabels } : {}) };
}
const file = {
  _help: 'Made by tools/plot-sheet/build.mjs from the client\'s plot sheet. For each plot the sheet marks Available: sides (ft, in the sheet\'s clockwise order; labels = the same figures as typed in the sheet, which the site shows), area (sq.ft and cents) as the site shows them, and edges / edgeLabels = the same figures laid on the sides of the drawn shape in layout.json (for the 3D labels; missing when the counts differ). The drawing is not changed. Booked and sold plots are not here.',
  source: src.split(/[\\/]/).pop(),
  plots: out,
};
fs.writeFileSync(join(root, 'public/data/plot-sheet.json'), JSON.stringify(file).replace(/,("\d+":\{)/g, ',\n$1') + '\n');
console.log(`available in the sheet: ${avail}; written: ${Object.keys(out).length}; 3D labels from the CAD plan instead (side count differs from the drawing): ${noFit}`);
if (problems.length) console.log('not written:\n  ' + problems.join('\n  '));
console.log('wrote public/data/plot-sheet.json');
