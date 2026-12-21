#!/usr/bin/env node
// npm run validate — checks public/data/*.json before a deploy.
// Exits with code 1 when something would break the site; warnings are printed but do not fail.
// Uses the same checks as the app (src/data/validate.js), plus a few that only make sense here.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLayout, validateProject, validateMap, validateStatus } from '../src/data/validate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'public', 'data');
const errors = [], warnings = [];

function read(name, required) {
  let text;
  try { text = readFileSync(join(dataDir, name), 'utf8'); } catch {
    (required ? errors : warnings).push(`${name} not found in public/data/`);
    return null;
  }
  try { return JSON.parse(text); } catch (err) {
    errors.push(`${name} is not valid JSON: ${err.message}`);
    return null;
  }
}

const layout = read('layout.json', true);
const project = read('project.json', true);
const map = read('map.json', false);
const status = read('plot-status.json', false);
const nearby = read('surroundings.json', false);

if (layout) errors.push(...validateLayout(layout));
if (project) errors.push(...validateProject(project));
if (map) warnings.push(...validateMap(map, layout));
if (status) errors.push(...validateStatus(status, layout));

// plot-sides.json (tools/cad-sides): one figure (or null) per side of each plot's drawn shape
const sides = read('plot-sides.json', false);
if (sides && layout?.plots) {
  const S = sides.sides || {}, byN = new Map(layout.plots.map(p => [String(p.n), p]));
  const bad = [], unknown = Object.keys(S).filter(n => !byN.has(n));
  for (const [n, p] of byN) {
    const v = S[n];
    if (v == null) continue;
    if (!Array.isArray(v) || v.length !== p.poly.length || v.some(x => x != null && !(x > 0 && x < 1000))) bad.push(n);
  }
  if (unknown.length) warnings.push(`plot-sides.json has plots that are not in the layout: ${unknown.slice(0, 20).join(', ')}`);
  if (bad.length) warnings.push(`plot-sides.json does not fit the drawn shape of ${bad.length} plot(s), which show drawn lengths instead: ${bad.slice(0, 20).join(', ')}${bad.length > 20 ? ' …' : ''} (layout.json changed? Rebuild with tools/cad-sides)`);
}

// plot-sheet.json (tools/plot-sheet): the client's sides and area for available plots
const sheet = read('plot-sheet.json', false);
if (sheet && layout?.plots) {
  const F = sheet.plots || {}, byN = new Map(layout.plots.map(p => [String(p.n), p])), st = status || {};
  const unknown = [], bad = [], notAvail = [];
  for (const [n, v] of Object.entries(F)) {
    const p = byN.get(n);
    if (!p) { unknown.push(n); continue; }
    if (!Array.isArray(v.sides) || !v.sides.length || v.sides.some(x => !(x > 0)) || !(v.sqft > 0) || (v.edges && v.edges.length !== p.poly.length)) bad.push(n);
    const s = String(st[n] || 'available').toLowerCase();
    if (s !== 'available') notAvail.push(`${n} (${s})`);
  }
  if (unknown.length) warnings.push(`plot-sheet.json has plots that are not in the layout: ${unknown.slice(0, 20).join(', ')}`);
  if (bad.length) warnings.push(`plot-sheet.json: ${bad.length} plot(s) have unusable sides or area and show the drawing's figures: ${bad.slice(0, 20).join(', ')}`);
  if (notAvail.length) warnings.push(`plot-sheet.json: ${notAvail.length} plot(s) are booked or sold in plot-status.json, so the sheet's figures are not shown for them: ${notAvail.slice(0, 20).join(', ')}`);
}

// layout sanity: things the app tolerates but a buyer would notice
if (layout?.plots) {
  const noRoad = layout.plots.filter(p => !p.roadFt).map(p => p.n);
  if (noRoad.length) warnings.push(`${noRoad.length} plot(s) have no abutting road width: ${noRoad.slice(0, 20).join(', ')}${noRoad.length > 20 ? ' …' : ''}`);
  const noFacing = layout.plots.filter(p => !p.facing?.length).map(p => p.n);
  if (noFacing.length) warnings.push(`${noFacing.length} plot(s) have no facing: ${noFacing.slice(0, 20).join(', ')}`);
}

// the API key must come from VITE_GMAPS_KEY, never from a file that is served as-is
for (const f of readdirSync(dataDir)) {
  const p = join(dataDir, f);
  if (statSync(p).isFile() && /AIza[0-9A-Za-z_-]{20,}/.test(readFileSync(p, 'utf8'))) errors.push(`${f} contains a Google API key. Remove it: set VITE_GMAPS_KEY instead.`);
}

// src/ must stay client-neutral: no project name, phone or brand colour in the code
if (project) {
  const needles = [project.name, project.nameLocal, project.contact?.whatsapp, project.colors?.accent]
    .filter(x => typeof x === 'string' && x.length >= 4);
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const file of walk(join(root, 'src')).filter(f => /\.(js|css|html)$/.test(f))) {
    const text = readFileSync(file, 'utf8').toLowerCase();
    needles.forEach(n => { if (text.includes(n.toLowerCase())) warnings.push(`${file.slice(root.length + 1)} contains "${n}" (client data belongs in public/data/)`); });
  }
}

// summary
if (layout?.plots) {
  const c = { available: 0, booked: 0, sold: 0 };
  layout.plots.forEach(p => { const v = String(status?.[p.n] || 'available').trim().toLowerCase(); if (v in c) c[v]++; });
  console.log(`layout: ${layout.plots.length} plots, ${layout.roads?.length || 0} roads, ${layout.commonUse?.length || 0} common-use sites`);
  console.log(`status: ${c.available} available, ${c.booked} booked, ${c.sold} sold${status ? '' : ' (no plot-status.json: all shown as available)'}`);
  if (nearby) console.log(`surroundings: ${nearby.turbines?.length || 0} wind turbines, ${nearby.roads?.length || 0} road pieces, ${nearby.rail?.length || 0} railway, ${nearby.power?.length || 0} power lines, ${nearby.places?.length || 0} places (OpenStreetMap, ${nearby.fetched || 'date unknown'})`);
  if (map?.corners) console.log(`map: ${Object.keys(map.corners).length} GPS corners; ground ${map.ground?.h ? `grid ${map.ground.nx} x ${map.ground.nz} every ${map.ground.step} m` : `flat at ${map.groundAltitudeM} m`}`);
}

warnings.forEach(w => console.warn('warning: ' + w));
errors.forEach(e => console.error('ERROR: ' + e));
if (errors.length) {
  console.error(`\n${errors.length} error(s). Fix them before deploying.`);
  process.exit(1);
}
console.log(warnings.length ? `\nOK, with ${warnings.length} warning(s).` : '\nOK.');
