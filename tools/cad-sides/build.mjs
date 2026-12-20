#!/usr/bin/env node
// Reads the side lengths written on the CAD plan (a PDF exported from AutoCAD) and writes
// public/data/plot-sides.json: for each plot, the figure for each side of its drawn shape in layout.json.
// The drawing itself (layout.json) is not changed: the site shows these figures as the side lengths.
//
//   npm i --no-save pdfjs-dist@4.10.38
//   node tools/cad-sides/build.mjs "path/to/Layout-Model.pdf"
//
// How it works
// 1. Every text item of the PDF is read with its position and angle.
// 2. The plot numbers on the plan (1–574) are matched to the plot centres in layout.json, which gives the
//    transform from PDF to layout coordinates (least squares; the residual is printed).
// 3. Each figure such as 45' or 38'-6" is moved into layout coordinates and given to the nearest side of the
//    plot it is printed in, preferring a side that runs the same way as the text.
// 4. A side shared by two plots is usually written once, in one of them: the figure is copied to the neighbour.
// 5. A side with no figure on the plan is left null (the site then shows the drawn length, rounded to ½ ft).
// The report at the end lists the sides whose figure differs from the drawn length by more than 2.5 ft:
// check those against the plan.
import fs from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = process.argv[2];
if (!src) { console.error('usage: node tools/cad-sides/build.mjs <plan.pdf>'); process.exit(1); }
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs').catch(() => {
  console.error('pdfjs-dist is missing: run  npm i --no-save pdfjs-dist@4.10.38'); process.exit(1);
});

const L = JSON.parse(fs.readFileSync(join(root, 'public/data/layout.json'), 'utf8'));
const P = new Map(L.plots.map(p => [p.n, p]));
const M_PER_FT = 0.3048;

// 1. text with positions
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(src)), isEvalSupported: false, verbosity: 0 }).promise;
const page = await doc.getPage(1);
const items = (await page.getTextContent()).items.filter(i => i.str.trim()).map(i => {
  const [a, b, c, d, e, f] = i.transform;
  return { s: i.str.trim(), x: e, y: f, w: i.width, h: Math.hypot(c, d), ang: Math.atan2(b, a) };
});
const centre = i => [i.x + Math.cos(i.ang) * i.w / 2 - Math.sin(i.ang) * i.h / 2, i.y + Math.sin(i.ang) * i.w / 2 + Math.cos(i.ang) * i.h / 2];

// 2. PDF → layout transform from the plot numbers
const pairs = [], seen = new Set();
for (const i of items) {
  if (!/^\d{1,3}$/.test(i.s) || !P.has(+i.s) || seen.has(+i.s)) continue;
  seen.add(+i.s);
  pairs.push([centre(i), P.get(+i.s).c]);
}
function fit() {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], bz = [0, 0, 0];
  for (const [[x, y], [X, Z]] of pairs) {
    const v = [x, y, 1];
    for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[r][c] += v[r] * v[c]; bx[r] += v[r] * X; bz[r] += v[r] * Z; }
  }
  const solve = b => {
    const m = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < 3; i++) {
      let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
      [m[i], m[p]] = [m[p], m[i]];
      for (let k = 0; k < 3; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let c = i; c < 4; c++) m[k][c] -= f * m[i][c]; }
    }
    return m.map((r, i) => r[3] / r[i]);
  };
  return [solve(bx), solve(bz)];
}
const [ax, az] = fit();
const tf = ([x, y]) => [ax[0] * x + ax[1] * y + ax[2], az[0] * x + az[1] * y + az[2]];
const res = pairs.map(([q, c]) => Math.hypot(tf(q)[0] - c[0], tf(q)[1] - c[1])).sort((a, b) => a - b);
console.log(`plot numbers matched: ${pairs.length} of ${L.plots.length}; fit error median ${res[res.length >> 1].toFixed(2)} m, worst ${res.at(-1).toFixed(2)} m`);
if (pairs.length < L.plots.length * 0.9 || res[res.length >> 1] > 2) { console.error('The plan does not line up with layout.json: is it the same layout?'); process.exit(1); }

// 3. figures → plot sides
const feet = s => { const m = s.match(/^(\d+)'\s*-?\s*(\d+)?"?$/); return m ? +m[1] + (m[2] ? +m[2] / 12 : 0) : null; };
const inPoly = (x, z, Q) => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [xi, zi] = Q[i], [xj, zj] = Q[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const segDist = ([x, z], a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };
const found = new Map();          // plot n → { side k: [figures] }
const put = (n, k, v) => { if (!found.has(n)) found.set(n, {}); (found.get(n)[k] ||= []).push(v); };
let placed = 0, figures = 0;
for (const i of items) {
  const v = feet(i.s); if (v == null) continue;
  figures++;
  const pt = tf(centre(i));
  let dx = ax[0] * Math.cos(i.ang) + ax[1] * Math.sin(i.ang), dz = az[0] * Math.cos(i.ang) + az[1] * Math.sin(i.ang);
  const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
  let best = null;
  for (const p of L.plots) {
    if (!inPoly(pt[0], pt[1], p.poly)) continue;
    p.poly.forEach((a, k) => {
      const b = p.poly[(k + 1) % p.poly.length], ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
      const along = Math.abs((ex * dx + ez * dz) / el) > 0.8;
      const d = segDist(pt, a, b), score = d + (along ? 0 : 4);
      if (!best || score < best.score) best = { n: p.n, k, d, score };
    });
  }
  if (best && best.d <= 3) { put(best.n, best.k, v); placed++; }
}
console.log(`figures on the plan: ${figures}; placed on a plot side: ${placed} (the rest are road widths and overall sizes)`);

// 4. a side shared by two plots gets the figure written in either of them
const edges = [];
for (const p of L.plots) p.poly.forEach((a, k) => edges.push({ n: p.n, k, a, b: p.poly[(k + 1) % p.poly.length] }));
const len = e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
const written = new Map([...found].map(([n, m]) => [n, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v]]))]));
let shared = 0;
for (const e of edges) {
  const v = found.get(e.n)?.[e.k]; if (!v) continue;
  for (const f of edges) {
    if (f.n === e.n || Math.abs(len(e) - len(f)) > 0.5) continue;
    if (segDist(f.a, e.a, e.b) < 0.4 && segDist(f.b, e.a, e.b) < 0.4) {
      const m = written.get(f.n) || {}; if (!m[f.k]) { m[f.k] = [...v]; written.set(f.n, m); shared++; }
    }
  }
}
console.log(`shared sides filled from the neighbouring plot: ${shared}`);

// 5. one figure per side (if two were caught, the one nearest the drawn length)
const out = {}, far = [];
let blank = 0, sides = 0;
for (const p of L.plots) {
  const m = written.get(p.n) || {};
  out[p.n] = p.poly.map((a, k) => {
    const b = p.poly[(k + 1) % p.poly.length], drawn = Math.hypot(b[0] - a[0], b[1] - a[1]) / M_PER_FT;
    if (drawn < 3.28) return null;                       // (a sliver under 1 m: not a real side)
    sides++;
    const v = m[k]; if (!v) { blank++; return null; }
    const pick = [...v].sort((x, y) => Math.abs(x - drawn) - Math.abs(y - drawn))[0];
    if (Math.abs(pick - drawn) > 2.5) far.push(`plot ${p.n}: plan ${pick.toFixed(1)} ft, drawn ${drawn.toFixed(1)} ft`);
    return Math.round(pick * 100) / 100;
  });
}
const file = {
  _help: 'Side lengths in ft as written on the CAD plan, made by tools/cad-sides/build.mjs. One value per side of the plot\'s shape in layout.json (side k runs from corner k to corner k+1); null = no figure on the plan, so the site shows the drawn length rounded to ½ ft. The plot card, the 3D side labels and the main frontage use these; areas still come from the drawing.',
  source: src.split(/[\\/]/).pop(),
  sides: out,
};
fs.writeFileSync(join(root, 'public/data/plot-sides.json'), JSON.stringify(file, null, 0).replace(/("\d+":\[)/g, '\n$1') + '\n');
console.log(`sides: ${sides}; with a figure from the plan: ${sides - blank}; no figure (drawn length used): ${blank}`);
if (far.length) console.log(`plan figure and drawing differ by more than 2.5 ft on ${far.length} side(s): check these on the plan\n  ` + far.join('\n  '));
console.log('wrote public/data/plot-sides.json');
