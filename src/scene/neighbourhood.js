// The real neighbourhood around the site, from public/data/surroundings.json (OpenStreetMap, made by
// tools/surroundings/osm.mjs): wind turbines, roads, railway, power lines, water, village houses along
// the real village streets, and place names. Without that file the 3D view keeps the generic countryside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S, $, esc } from '../state.js';
import { fitGeo } from '../map/geo.js';
import { label, camera, invalidate, beforeRender, LOW } from './renderer.js';
import { textures } from './textures.js';
import { rng, inPoly, polyDist, flatPoly, V3 } from './util.js';
import { ribbon, dashes } from './roads.js';
import { surroundGroup } from './surroundings.js';
import { initPointers } from './pointers.js';

const lift = m => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const km = d => (d < 950 ? `${Math.round(d / 50) * 50} m` : `${(d / 1000).toFixed(1)} km`);
/* travel time for the edge arrows: the straight-line distance × 1.3 for the road's bends, at an average 30 km/h on
   these local roads, rounded up to a whole minute */
const ROAD_FACTOR = 1.3, KMH = 30;
const mins = d => `${Math.max(1, Math.ceil(d * ROAD_FACTOR / (KMH * 1000 / 60)))} min`;
/* icons for the extra landmarks (project.json "landmarks"): an office block, a graduation cap, a toll booth with its
   barrier, a train */
const LICONS = {
  it: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 21.5V4.5L12 1.5v20zM13.5 21.5V7.5l7.5 2.5v11.5zM5.5 6.5h2v2h-2zM9 6.5h2v2H9zM5.5 10.5h2v2h-2zM9 10.5h2v2H9zM5.5 14.5h2v2h-2zM9 14.5h2v2H9zM15.5 12h2v2h-2zM15.5 16h2v2h-2z"/></svg>',
  college: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 1 8.5 12 14l9-4.5v6h2v-7zM5 12.3v4.2c0 1.9 3.1 3.5 7 3.5s7-1.6 7-3.5v-4.2L12 15.8z"/></svg>',
  rail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M7 2h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3l2 3h-2.4l-2-3H9.4l-2 3H5l2-3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zM6.5 5.5v4h11v-4zM8 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm8 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
  toll: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M2 21.5V8.5L6.5 4 11 8.5v13zM4.5 10h4v3.5h-4z"/><path fill="currentColor" d="M11 13h3v2.4h-3zM16.5 13h3v2.4h-3zM20.5 9h1.7v12.5h-1.7z"/></svg>',
};

/** road centre lines of the real neighbourhood (surroundings.js keeps its fields and groves off them) */
export const nearbyRoads = () => (S.nearby?.roads || []).map(r => r.pts);

export function buildNeighbourhood(site) {
  const N = S.nearby;
  if (!N) return;
  const ctx = { site, R: rng(31), dist: (x, z) => Math.hypot(x - site.cx, z - site.cz) };
  buildRoads(N, ctx);
  buildRail(N, ctx);
  buildWater(N);
  buildVillages(N, ctx);
  buildPower(N, ctx);
  buildTurbines(N, ctx);
  buildLabels(N, ctx);
  const c = $('osmCredit');
  if (c) { c.textContent = N.source || '© OpenStreetMap contributors'; c.hidden = false; }
}

/* ---------- roads: tar on a mud shoulder; centre dashes on the highways ---------- */
function buildRoads(N, { dist }) {
  const T = textures();
  const asphalt = T.asphalt.clone(); asphalt.needsUpdate = true;
  const tar = [], mud = [], lines = [];
  for (const r of N.roads) {
    const big = /^(motorway|trunk|primary|secondary|tertiary)$/.test(r.k);
    if (r.k === 'track') { mud.push(ribbon(r.pts, r.w, 0.03)); continue; }
    if (big) mud.push(ribbon(r.pts, r.w + 3, 0.02));
    tar.push(ribbon(r.pts, r.w, 0.04, 6));
    if (/^(motorway|trunk|primary)$/.test(r.k) && r.pts.some(p => dist(...p) < 1600)) { const d = dashes(r.pts, 0.05, 0.15, 4, 6); d && lines.push(d); }
  }
  const add = (gs, mat, order) => { if (!gs.length) return; const m = new THREE.Mesh(mergeGeometries(gs), lift(mat)); m.receiveShadow = true; m.renderOrder = order; surroundGroup.add(m); };
  add(mud, new THREE.MeshStandardMaterial({ map: T.mud, roughness: 1 }), 0);
  add(tar, new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 }), 1);
  add(lines, new THREE.MeshBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.7 }), 2);
}

/* ---------- railway: ballast bed and two rails ---------- */
function buildRail(N) {
  const bed = [], rails = [];
  for (const { pts } of N.rail || []) {
    bed.push(ribbon(pts, 5, 0.04));
    for (const s of [-0.72, 0.72]) rails.push(ribbon(offset(pts, s), 0.14, 0.22));
  }
  if (!bed.length) return;
  surroundGroup.add(new THREE.Mesh(mergeGeometries(bed), lift(new THREE.MeshStandardMaterial({ color: 0x8a8279, roughness: 1 }))));
  surroundGroup.add(new THREE.Mesh(mergeGeometries(rails), new THREE.MeshStandardMaterial({ color: 0x6d747b, roughness: 0.4, metalness: 0.6 })));
}
function offset(P, d) {
  return P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
}

/* ---------- canals, streams and ponds ---------- */
function buildWater(N) {
  const water = [], bank = [];
  for (const w of N.water || []) {
    if (w.area) { if (w.pts.length > 2) water.push(flatPoly(w.pts, 0.03)); continue; }
    const wd = w.k === 'river' ? 14 : w.k === 'canal' ? 6 : 3;
    bank.push(ribbon(w.pts, wd + 4, 0.02));
    water.push(ribbon(w.pts, wd, 0.035));
  }
  if (bank.length) surroundGroup.add(new THREE.Mesh(mergeGeometries(bank), lift(new THREE.MeshStandardMaterial({ map: textures().mud, roughness: 1 }))));
  if (water.length) surroundGroup.add(new THREE.Mesh(mergeGeometries(water.map(g => (g.attributes.uv ? g : withUV(g)))), lift(new THREE.MeshStandardMaterial({ color: 0x5a8ea6, roughness: 0.25, metalness: 0.1 }))));
}
const withUV = g => { g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };

/* ---------- village houses along the real village streets (house shapes are indicative) ---------- */
function buildVillages(N, { site, R, dist }) {
  const B = S.layout.boundary, roads = N.roads;
  // a coarse grid of road segments, to keep houses off every road
  const CELL = 40, grid = new Map(), key = (i, j) => i * 100003 + j;
  roads.forEach(r => r.pts.forEach((p, i) => {
    if (!i) return;
    const a = r.pts[i - 1], n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / CELL) + 1;
    for (let s = 0; s <= n; s++) {
      const x = a[0] + ((p[0] - a[0]) * s) / n, z = a[1] + ((p[1] - a[1]) * s) / n, k = key(Math.floor(x / CELL), Math.floor(z / CELL));
      const L = grid.get(k) || []; L.includes(r) || L.push(r); grid.set(k, L);
    }
  }));
  const onRoad = (x, z, pad) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++)
      for (const r of grid.get(key(a, b)) || []) if (polyDist(x, z, r.pts, false) < r.w / 2 + pad) return true;
    return false;
  };
  const max = LOW ? 650 : 1300, reach = (N.reach || 2400) - 60;
  const walls = [], flat = [], roofs = [], spots = [];
  const paint = ['#f1ece2', '#efe3c4', '#e8eef0', '#f3dcd0', '#dfe9d8', '#ece6f0', '#f6f1e7'];
  for (const r of roads) {
    if (r.k !== 'residential') continue;
    const P = r.pts;
    for (let i = 1; i < P.length && spots.length < max; i++) {
      const a = P[i - 1], b = P[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      for (let s = 6; s < len - 4; s += 13 + R() * 6) {
        for (const side of [-1, 1]) {
          if (R() < 0.42) continue;
          const w = 6 + R() * 4, d = 7 + R() * 4, off = r.w / 2 + 1.5 + d / 2 + R() * 2;
          const x = a[0] + dx * s - dz * off * side, z = a[1] + dz * s + dx * off * side;
          if (dist(x, z) > reach || inPoly(x, z, B) || polyDist(x, z, B) < 25 || onRoad(x, z, Math.max(w, d) / 2 + 0.5)) continue;
          if (spots.some(o => Math.abs(o[0] - x) < 9 && Math.abs(o[1] - z) < 9)) continue;
          spots.push([x, z]);
          const h = R() < 0.3 ? 6.2 : 3.3, ang = Math.atan2(-dz, dx), q = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), ang);
          const box = new THREE.BoxGeometry(w, h, d).toNonIndexed(); box.translate(0, h / 2, 0); box.applyQuaternion(q); box.translate(x, 0, z);
          walls.push(colour(box, paint[(R() * paint.length) | 0]));
          if (R() < 0.3) {
            const k = Math.hypot(w, d), roof = new THREE.ConeGeometry(k / 2 + 0.4, 2.0, 4, 1).toNonIndexed();
            roof.rotateY(Math.PI / 4); roof.scale((w / k) * 1.414, 1, (d / k) * 1.414);
            roof.translate(0, h + 1.0, 0); roof.applyQuaternion(q); roof.translate(x, 0, z);
            roofs.push(roof);
          } else {
            const par = new THREE.BoxGeometry(w + 0.2, 0.45, d + 0.2).toNonIndexed(); par.translate(0, h + 0.22, 0); par.applyQuaternion(q); par.translate(x, 0, z);
            flat.push(par);
          }
        }
      }
    }
  }
  const add = (gs, mat) => { if (!gs.length) return; const m = new THREE.Mesh(mergeGeometries(gs), mat); m.castShadow = m.receiveShadow = true; surroundGroup.add(m); };
  add(walls, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  add(roofs, new THREE.MeshStandardMaterial({ color: 0xb4553a, roughness: 0.85, flatShading: true }));
  add(flat, new THREE.MeshStandardMaterial({ color: 0xd4cec0, roughness: 0.9 }));
}
function colour(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/* ---------- high-voltage lines: lattice-style pylons and sagging wires ---------- */
function buildPower(N) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9299a0, roughness: 0.5, metalness: 0.5 });
  const towers = [], wires = [];
  for (const line of N.power || []) {
    const P = line.pts, big = line.kv >= 220, H = big ? 46 : 30, arm = big ? 8.5 : 5, levels = big ? [0.74, 0.88] : [0.78, 0.92];
    const tips = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, ang = Math.atan2(nz, nx);
      const body = new THREE.CylinderGeometry(0.45, big ? 3.4 : 2.4, H, 4, 1); body.rotateY(Math.PI / 4); body.translate(0, H / 2, 0);
      const parts = [body];
      levels.forEach((f, k) => { const g = new THREE.BoxGeometry(arm * 2 * (k ? 0.75 : 1), 0.5, 0.6); g.translate(0, H * f, 0); parts.push(g); });
      const t = mergeGeometries(parts.map(g => g.toNonIndexed())); t.rotateY(-ang); t.translate(p[0], 0, p[1]); towers.push(t);
      return levels.flatMap((f, k) => [-1, 1].map(s => V3(p[0] + nx * s * arm * (k ? 0.75 : 1) * 0.95, H * f - 0.6, p[1] + nz * s * arm * (k ? 0.75 : 1) * 0.95)));
    });
    for (let i = 1; i < tips.length; i++) tips[i].forEach((b, k) => {
      const a = tips[i - 1][k], sag = a.distanceTo(b) * 0.03;
      for (let s = 0; s < 12; s++) {
        const p = (t => V3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), a.z + (b.z - a.z) * t));
        wires.push(p(s / 12), p((s + 1) / 12));
      }
    });
  }
  if (towers.length) { const m = new THREE.Mesh(mergeGeometries(towers), steel); m.castShadow = true; surroundGroup.add(m); }
  if (wires.length) surroundGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wires), new THREE.LineBasicMaterial({ color: 0x4f565d, transparent: true, opacity: 0.8 })));
}

/* ---------- wind turbines: tower + nacelle, and a rotor that turns while any turbine is on screen ---------- */
const HUB = 78, ROTOR = 41;     // a typical 1.5 MW machine of the Udumalai–Palladam wind belt: 78 m hub, 82 m rotor
function buildTurbines(N, { R }) {
  const T = N.turbines || [];
  if (!T.length) return;
  const mat = new THREE.MeshStandardMaterial({ color: 0xf1f3f4, roughness: 0.55 });
  const tower = new THREE.CylinderGeometry(1.25, 2.1, HUB, 20, 1, true); tower.translate(0, HUB / 2, 0);
  const nacelle = new THREE.BoxGeometry(9, 3.4, 3.4); nacelle.translate(1.6, HUB + 1.3, 0);
  const body = mergeGeometries([tower.toNonIndexed(), nacelle.toNonIndexed()]);
  // rotor in its own frame: spins about x, faces -x (into the wind)
  const blades = [];
  for (let k = 0; k < 3; k++) {
    const len = ROTOR - 1.6, g = new THREE.BoxGeometry(0.45, len, 2.6, 1, 8, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + len / 2) / len; p.setZ(i, p.getZ(i) * (1 - 0.78 * t) + (t < 0.2 ? 0.4 * (1 - t / 0.2) : 0)); p.setX(i, p.getX(i) * (1 - 0.6 * t)); }
    g.translate(0, len / 2 + 1.4, 0); g.computeVertexNormals(); g.rotateX((k * 2 * Math.PI) / 3);
    blades.push(g.toNonIndexed());
  }
  const spinner = new THREE.SphereGeometry(1.5, 16, 8); spinner.scale(1.6, 1, 1);
  const rotorGeo = mergeGeometries([...blades, spinner.toNonIndexed()]);

  const bodyM = new THREE.InstancedMesh(body, mat, T.length), rotorM = new THREE.InstancedMesh(rotorGeo, mat, T.length);
  bodyM.castShadow = true;
  const yaw0 = 0;              // rotors face west (local -x), into the south-west monsoon wind that drives this belt
  const inst = T.map(([x, z], i) => ({ x, z, s: 0.9 + R() * 0.16, yaw: yaw0 + (R() - 0.5) * 0.12, ph: R() * 7, w: 1.45 + R() * 0.35 }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V3(0, 1, 0);
  inst.forEach((t, i) => {
    q.setFromAxisAngle(up, t.yaw);
    bodyM.setMatrixAt(i, m.compose(V3(t.x, 0, t.z), q, V3(t.s, t.s, t.s)));
    t.base = m.clone().multiply(new THREE.Matrix4().makeTranslation(-3.9, HUB + 1.3, 0));
    t.sphere = new THREE.Sphere(V3(t.x, HUB * t.s, t.z), (ROTOR + 4) * t.s);
  });
  const rot = new THREE.Matrix4();
  const pose = now => { inst.forEach((t, i) => rotorM.setMatrixAt(i, m.multiplyMatrices(t.base, rot.makeRotationX(t.ph + (now / 1000) * t.w)))); rotorM.instanceMatrix.needsUpdate = true; };
  pose(0);
  rotorM.computeBoundingSphere();
  surroundGroup.add(bodyM, rotorM);

  // turning blades: redraw ~15-30 times a second, but only while a turbine is in view and the tab is visible
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  beforeRender.add(() => pose(performance.now()));
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4();
  setInterval(() => {
    if (document.hidden || S.mapOn || !surroundGroup.visible) return;
    camera.updateMatrixWorld();
    fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (inst.some(t => fr.intersectsSphere(t.sphere))) invalidate();
  }, LOW ? 66 : 33);
}

/* ---------- names: villages and landmarks with their distance, the highway, the railway ---------- */
function buildLabels(N, { site, dist }) {
  S.landmarks = [];          // also shown on the satellite map (map3d.js)
  const marks = [];          // the same landmarks get a pointer at the screen edge while they are off screen
  const R = site.radius, reach = (N.reach || 2400) - 80;
  const at = ([x, z], y = 3) => {
    const d = dist(x, z);
    if (d <= reach) return V3(x, y, z);
    const k = reach / d;
    return V3(site.cx + (x - site.cx) * k, y, site.cz + (z - site.cz) * k);   // beyond the 3D world: pull it to the edge
  };
  const nearest = P => P.reduce((b, p) => (dist(...p) < dist(...b) ? p : b), P[0]);
  const taken = [];          // label anchors so far: a landmark right next to one is left out (they would overlap)
  // the name label (with the distance) in the scene; its edge arrow shows the travel time, and a tap on the arrow the
  // name with both
  // o: { mins: a fixed travel time, icon: LICONS key, showName: the arrow shows the name too (phoneName: shorter, for
  //      phones), arrow: false = no arrow }
  const put = (name, cls, p, y, o = {}) => {
    taken.push(p);
    const d = dist(...p), t = o.mins ? `${o.mins} min` : mins(d);
    // (a named landmark shows its travel time on its label too, the same as on its arrow)
    const text = o.mins || o.showName ? `${name} · ${t}` : `${name} · ${km(d)}`, tap = o.mins ? text : `${name} · ${t} (${km(d)})`;
    const short = o.showName ? `${o.arrowName || name} · ${t}` : t, icon = LICONS[o.icon] || '';
    const shortPhone = o.showName && o.phoneName ? `${o.phoneName} · ${t}` : '';
    const pos = at(p, y), obj = label(text, cls, pos, R * 9);
    if (icon) obj.element.innerHTML = icon + `<span>${esc(text)}</span>`;
    const m = { text, short, shortPhone, tap, cls, icon, named: !!o.showName, arrow: o.arrow !== false };
    marks.push({ ...m, pos, obj });
    S.landmarks.push({ ...m, x: p[0], z: p[1] });
    surroundGroup.add(obj);
  };
  // the promoter's own landmarks first (project.json "landmarks", placed from their GPS position)
  const LM = S.project.landmarks || {}, geo = S.map?.corners ? fitGeo(S.map.corners) : null;
  if (geo) (LM.items || []).forEach(l => {
    if (!l || !l.name || !isFinite(l.lat) || !isFinite(l.lng)) return;
    const p = geo.loc(+l.lat, +l.lng);
    // the toll on the highway dark like the road; other major ones (showName) in colour (blue, purple for colleges);
    // the rest as places
    const cls = l.icon === 'toll' ? 'road main toll' : l.showName ? `major ${l.icon || ''}` : `nb place ${l.icon || ''}`;
    put(l.name, cls, p, 8, { mins: +l.mins || 0, icon: l.icon, showName: !!l.showName, arrowName: l.arrowName, phoneName: l.phoneName });
  });
  // the highway: one label, at its closest point to the site
  const hw = (N.roads || []).filter(r => /^(motorway|trunk|primary)$/.test(r.k) && r.name);
  if (hw.length) {
    const name = hw.map(r => r.name).sort((a, b) => b.length - a.length)[0];
    const p = nearest(hw.map(r => nearest(r.pts)));
    put(name, 'road main', p, 2, { arrow: LM.highwayArrow !== false });
  }
  const places = [...(N.places || [])].sort((a, b) => (a.k === 'village' ? 0 : 1) - (b.k === 'village' ? 0 : 1));
  places.forEach(p => {
    if ((LM.hide || []).some(h => String(h).toLowerCase() === String(p.t).toLowerCase())) return;   // left out on request
    if (p.k !== 'village' && taken.some(q => Math.hypot(q[0] - p.p[0], q[1] - p.p[1]) < 300)) return;
    put(p.t, 'nb place' + (p.k === 'village' ? ' village' : ''), p.p, p.k === 'village' ? 12 : 6);
  });
  const rail = (N.rail || []).filter(r => r.pts.length);
  if (rail.length) {
    const p = nearest(rail.map(r => nearest(r.pts)));
    put(`${rail.find(r => r.name)?.name || 'Railway'} railway`, 'nb rail', p, 3, { arrow: LM.railArrow !== false });
  }
  const A = S.layout.cameras?.aerial;   // the opening view: zoomed in well past it, the pointers step aside
  initPointers(marks, A ? Math.hypot(A.pos[0] - A.target[0], A.pos[1] - A.target[1], A.pos[2] - A.target[2]) : R * 1.25);
}

