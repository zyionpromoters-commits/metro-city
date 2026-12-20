// The selected plot: raised yellow slab, orange outline, its number and side lengths in ft.
import * as THREE from 'three';
import { plot } from '../state.js';
import { root, label, invalidate, updateShadows } from './renderer.js';
import { flatPoly, polyWalls } from './util.js';
import { Y0, numberQuads, numberHeight } from './plots.js';
import { sideText } from '../data/sides.js';
import { ribbon } from './roads.js';

const group = new THREE.Group();
group.name = 'selection';
let added = false;
const LIFT = 0.75;

export function showSelection(n) {
  if (!added) { root.add(group); added = true; }
  clear();
  const p = plot(n);
  if (!p) return;
  const top = new THREE.Mesh(flatPoly(p.poly, LIFT, 0), new THREE.MeshStandardMaterial({ color: 0xffd54a, emissive: 0x3a2a00, roughness: 0.75 }));
  const sides = new THREE.Mesh(polyWalls(p.poly, Y0, LIFT), new THREE.MeshStandardMaterial({ color: 0xe0a800, roughness: 0.8 }));
  top.castShadow = sides.castShadow = true;
  group.add(top, sides);
  // orange outline as a flat ribbon (lines are 1 px on most GPUs)
  const ring = p.poly.concat([p.poly[0], p.poly[1]]);
  const o = new THREE.Mesh(ribbon(ring, 0.38, LIFT + 0.02), new THREE.MeshBasicMaterial({ color: 0xff7a00 }));
  o.renderOrder = 3;
  group.add(o);
  group.add(numberQuads([{ text: n, c: p.c, h: numberHeight(p) }], LIFT + 0.04));
  // side lengths, just inside each edge (the CAD plan's figure where there is one: src/data/sides.js)
  p.poly.forEach((a, k) => {
    const b = p.poly[(k + 1) % p.poly.length], t = sideText(p, k);
    if (!t) return;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, dx = p.c[0] - mx, dz = p.c[1] - mz, d = Math.hypot(dx, dz) || 1, w = Math.min(1.4, d * 0.45);
    group.add(label(`${t} ft`, 'dim', new THREE.Vector3(mx + (dx / d) * w, LIFT + 0.4, mz + (dz / d) * w)));
  });
  updateShadows();
  invalidate();
}

export function clear() {
  group.children.slice().forEach(o => {
    group.remove(o);
    if (o.isCSS2DObject) o.element.remove();
    o.geometry?.dispose();
  });
  updateShadows();
  invalidate();
}

