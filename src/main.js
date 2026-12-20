// Boot: load data → build the 3D scene → build the UI.
import './styles/base.css';
import './styles/sheet.css';
import './styles/card.css';
import './styles/map.css';
import './styles/promo.css';
import './styles/tapHint.css';
import { S, $, on, emit, plot, isDesktop } from './state.js';
import { loadAll } from './data/load.js';
import { buildScene } from './scene/index.js';
import { recolor } from './scene/plots.js';
import { showSelection, clear as clearSelection } from './scene/highlight.js';
import * as THREE from 'three';
import { flyToPlot, panToPlot, jump as jumpCam, stopOrbit } from './scene/cameras.js';
import { setViewOffsetFn, resize, camera } from './scene/renderer.js';
import { initTopbar } from './ui/topbar.js';
import { initFind } from './ui/findPlot.js';
import { initLayers } from './ui/layers.js';
import { renderLegend } from './ui/legend.js';
import { initChips } from './ui/chips.js';
import { initCompass } from './ui/compass.js';
import { initViewSwitch } from './ui/viewSwitch.js';
import { initActions } from './ui/actions.js';
import { initHighlights } from './ui/highlights.js';
import { initLocality } from './ui/locality.js';
import { initPromo } from './ui/promo.js';
import { initTapHint } from './ui/tapHint.js';
import { initSheet, setSheet, peekPx } from './ui/sheet.js';
import { initCard, showPlot, showCommon, closeCard, plotUrl } from './ui/plotCard.js';
import { initLeadForm } from './ui/leadForm.js';
import { initMap, setMap, mapAvailable, flyPlotOnMap, resetMapView } from './map/index.js';
import { initAnalytics } from './analytics/vercel.js';
import { flushQueue, utm } from './analytics/leads.js';

function theme(P) {
  const C = P.colors || {}, r = document.documentElement.style;
  if (C.accent) r.setProperty('--acc', C.accent);
  if (C.accentSoft) r.setProperty('--acc2', C.accentSoft);
  if (C.highlight) r.setProperty('--hi', C.highlight);
  if (C.loading) { r.setProperty('--load', C.loading); document.querySelector('meta[name=theme-color]')?.setAttribute('content', C.loading); }
}

/** Select a plot everywhere (3D highlight, card, map, URL). */
function select(n, { fly = false } = {}) {
  if (!plot(n)) return;
  S.sel = n;
  showSelection(n);
  showPlot(n);
  emit('select', n);
  try { history.replaceState(null, '', plotUrl(n) + location.hash); } catch { /* file:// */ }
  if (!isDesktop()) setSheet('peek');
  if (fly) S.mapOn ? flyPlotOnMap(n) : flyToPlot(plot(n));
  else if (!S.mapOn) keepInView(plot(n));
}

/** If the plot is hidden under the card or panels (or off-screen), slide the 3D view so it sits in the open part. */
function keepInView(p) {
  const v = new THREE.Vector3(p.c[0], 0, p.c[1]).project(camera);
  const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
  let l = 0, r = innerWidth, t = $('top').getBoundingClientRect().bottom, b = innerHeight;
  if (isDesktop()) {
    if (!document.body.classList.contains('side-hidden')) l = 404;
    r -= 352; b -= 84;
  } else { b -= $('card').offsetHeight; t = Math.max(t, $('tr').getBoundingClientRect().bottom); }
  const mx = (r - l) * 0.15, my = (b - t) * 0.15;
  if (v.z > 1 || x < l + mx || x > r - mx || y < t + my || y > b - my) panToPlot(p);
}

function deselect() {
  if (S.sel == null) return;
  S.sel = null;
  clearSelection();
  closeCard(true);
  emit('select', null);
  try { const u = new URL(location.href); u.searchParams.delete('plot'); history.replaceState(null, '', u.href); } catch { /* ignore */ }
}

/** Shift the 3D view so its centre sits in the part of the screen not covered by panels. */
function viewOffset() {
  const top = $('top').getBoundingClientRect();
  if (isDesktop()) {
    const side = document.body.classList.contains('side-hidden') ? 0 : 404;
    const card = document.body.classList.contains('card-open') ? 340 : 0;
    return [(card - side) / 2, 0];
  }
  const cardOpen = document.body.classList.contains('card-open');
  const bottom = cardOpen ? $('card').offsetHeight : peekPx() + 90;
  const topY = cardOpen ? Math.max(top.bottom, $('tr').getBoundingClientRect().bottom) : top.bottom;
  return [0, Math.round((bottom - topY) / 2)];
}

async function boot() {
  initAnalytics();
  utm();
  let data;
  try {
    data = await loadAll();
  } catch (e) {
    $('loadingText').textContent = 'Could not load the layout. ' + (e.message || e);
    $('loading').querySelector('.wlogo i').style.display = 'none';
    $('loadOffers').hidden = true;
    return;
  }
  Object.assign(S, data);
  S.layout.plots.forEach(p => S.plotsByN.set(p.n, p));
  S.hasStatus = Object.values(S.status).some(v => v !== 'available');
  theme(S.project);

  buildScene($('app'));
  initTopbar();
  initSheet();
  initCard();
  initLeadForm();
  initActions();
  initHighlights();
  initLocality();
  initPromo();
  on('mode', () => { recolor(); renderLegend(); emit('recolor'); });
  initLayers();
  initMap({ onPlot: (n, fly) => select(n, { fly }), onCommon: id => { deselect(); showCommon(id); } });
  initChips();
  // Switching between 3D View and Map View starts the other view afresh: every popup closes (plot card,
  // Locality, Highlights, Offers form, and on phones the Site Details sheet) and the view goes back to its
  // opening position.
  const switchView = onMap => {
    if (onMap === !!S.mapOn) return;
    deselect(); closeCard(); emit('closePopups');
    if (!isDesktop()) setSheet('peek');
    setMap(onMap);
    if (onMap) resetMapView();
    else { stopOrbit(); jumpCam('aerial'); emit('camera', 'aerial'); }
  };
  initViewSwitch({ setMap: switchView, available: mapAvailable() });
  initCompass();
  initFind(select);
  renderLegend();

  on('tapPlot', n => (n === S.sel ? deselect() : select(n)));
  on('tapCommon', id => { deselect(); showCommon(id); });
  on('tapEmpty', () => { deselect(); closeCard(); });
  on('cardClosed', deselect);
  on('layout', resize);
  setViewOffsetFn(viewOffset);

  const n = parseInt(S.qs.get('plot'), 10);
  $('loading').style.opacity = '0';
  setTimeout(() => $('loading').remove(), 450);
  if (plot(n)) setTimeout(() => select(n, { fly: true }), 350);
  if (S.qs.get('view') === 'map') setMap(true);

  initTapHint();             // "tap any plot" hand, once the opening view is up
  setTimeout(flushQueue, 2500);   // retry leads that could not be sent on an earlier visit
}

boot();
