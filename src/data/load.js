// Loads and checks the data files in public/data/ (surroundings.json is optional).
import { validateLayout, validateProject, validateMap } from './validate.js';
import { attachPlanSides, attachSheet } from './sides.js';

const BASE = import.meta.env.BASE_URL + 'data/';

async function getJSON(name, opts = {}) {
  const r = await fetch(BASE + name, opts);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  try { return await r.json(); } catch { throw new Error(`${name} is not valid JSON`); }
}

/** plot-status.json → { [n]: 'booked' | 'sold' } (available plots are left out). */
export async function loadStatus() {
  try {
    const raw = await getJSON('plot-status.json', { cache: 'no-store' });
    const out = {};
    for (const k in raw) {
      if (k.startsWith('_')) continue;
      const v = String(raw[k]).trim().toLowerCase();
      if ((v === 'booked' || v === 'sold' || v === 'available') && +k > 0) out[+k] = v;
    }
    return out;
  } catch (err) {
    console.warn('[status]', err.message);
    return {};
  }
}

export async function loadAll() {
  const [layout, project, map, status, nearby, sides, sheet] = await Promise.all([
    getJSON('layout.json'),
    getJSON('project.json'),
    getJSON('map.json').catch(err => { console.warn('[map]', err.message); return {}; }),
    loadStatus(),
    getJSON('surroundings.json').catch(() => null),      // real neighbourhood (tools/surroundings); optional
    getJSON('plot-sides.json').catch(() => null),        // side figures from the CAD plan (tools/cad-sides); optional
    getJSON('plot-sheet.json').catch(() => null),        // the client's sheet, final for available plots (tools/plot-sheet); optional
  ]);
  if (Array.isArray(layout?.plots)) { attachPlanSides(layout.plots, sides); attachSheet(layout.plots, sheet, status); }
  const mapWarn = validateMap(map, layout);
  if (mapWarn.length) console.warn('[map] ' + mapWarn.join('\n'));
  const errs = [...validateLayout(layout), ...validateProject(project)];
  if (errs.length) {
    console.error('[data] problems:\n' + errs.join('\n'));
    if (errs.some(x => /boundary|plots is empty|name is missing/.test(x))) throw new Error('The layout data has errors:\n' + errs.slice(0, 6).join('\n'));
  }
  return { layout, project, map, status, nearby: nearby && Array.isArray(nearby.roads) ? nearby : null };
}
