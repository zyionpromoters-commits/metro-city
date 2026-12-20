// "Tap any plot to see its details": once the opening 3D view is up, a hand taps on a real available plot near the
// middle of the free part of the screen, with a short message above it. It goes away by itself after a few seconds,
// or at the first touch, click, wheel or key. Shown once per browser tab, and not when the page opens on a plot or
// in Map View. (Taps go through it: tapping where the hand is opens that plot.)
import * as THREE from 'three';
import { S, on, statusOf, isDesktop } from '../state.js';
import { camera, beforeRender, invalidate } from '../scene/renderer.js';
import { safeRect } from '../scene/pointers.js';

const KEY = 'tapHintSeen', SHOW_MS = 6500;
// a pointing hand (Material "touch_app" hand, Apache 2.0); the fingertip is at (11.5, 6) in this 24 × 24 box
const HAND = '<svg viewBox="4 4 17 20" aria-hidden="true"><path d="M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z"/></svg>';

const v = new THREE.Vector3();
const toScreen = p => {
  v.set(p.c[0], 0.3, p.c[1]).project(camera);
  return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
};

export function initTapHint() {
  try { if (sessionStorage.getItem(KEY)) return; } catch { /* private mode: show it */ }
  if (S.qs.get('plot') || S.qs.get('view') === 'map') return;

  setTimeout(() => {
    if (S.mapOn || S.sel != null) return;
    const el = document.createElement('div');
    el.id = 'tapHint';
    el.innerHTML = `<i class="rip"></i><i class="rip r2"></i><b class="hand">${HAND}</b>`
      + `<p>${isDesktop() ? 'Click' : 'Tap'} any plot to see its details<small>விவரங்களுக்கு ஏதேனும் மனையைத் தொடவும்</small></p>`;
    document.body.appendChild(el);
    const msg = el.querySelector('p'), mw = msg.offsetWidth, mh = msg.offsetHeight;

    // the available plot nearest the middle of the free area (a little below it, so the message fits above), where
    // neither the hand nor the message would cover a landmark arrow or a button
    const R = safeRect(), cx = (R.l + R.r) / 2, cy = R.t + (R.b - R.t) * 0.56;
    const busy = [...document.querySelectorAll('#lmk > *, #promoBtn, #rotBtn')]
      .filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.2)
      .map(e => e.getBoundingClientRect()).filter(b => b.width);
    const hits = (a, b) => a.l < b.right + 6 && a.r > b.left - 6 && a.t < b.bottom + 6 && a.b > b.top - 6;
    const clear = s => {
      const ml = Math.min(Math.max(s.x - mw / 2, 10), innerWidth - 10 - mw);
      const boxes = [{ l: s.x - 26, r: s.x + 30, t: s.y - 24, b: s.y + 56 }, { l: ml, r: ml + mw, t: s.y - 34 - mh, b: s.y - 34 }];
      return boxes.every(a => a.t > R.t && a.b < R.b && !busy.some(b => hits(a, b)));
    };
    const cands = [];
    for (const p of S.layout.plots) {
      if (statusOf(p.n) !== 'available') continue;
      const s = toScreen(p);
      if (s && s.x > R.l + 40 && s.x < R.r - 40) cands.push({ p, s, d: Math.hypot(s.x - cx, s.y - cy) });
    }
    cands.sort((a, b) => a.d - b.d);
    const best = (cands.find(c => clear(c.s)) || cands[0])?.p;
    if (!best) { el.remove(); return; }

    const place = () => {
      const s = toScreen(best);
      if (!s) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = '';
      el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`;
      // keep the message on screen: slide it sideways if the point is near an edge
      const w = msg.offsetWidth, half = w / 2, lo = 10 + half - s.x, hi = innerWidth - 10 - half - s.x;
      msg.style.setProperty('--dx', `${Math.round(Math.min(Math.max(0, lo), hi))}px`);
    };
    place();
    beforeRender.add(place);
    requestAnimationFrame(() => el.classList.add('in'));
    try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ }

    let gone = false;
    const hide = () => {
      if (gone) return;
      gone = true;
      clearTimeout(t);
      beforeRender.delete(place);
      el.classList.remove('in');
      setTimeout(() => el.remove(), 350);
      removeEventListener('pointerdown', hide, true);
      removeEventListener('wheel', hide, true);
      removeEventListener('keydown', hide, true);
      invalidate();
    };
    const t = setTimeout(hide, SHOW_MS);
    addEventListener('pointerdown', hide, true);
    addEventListener('wheel', hide, true);
    addEventListener('keydown', hide, true);
    on('select', hide);
    on('closePopups', hide);
    on('camera', hide);
  }, 900);
}
