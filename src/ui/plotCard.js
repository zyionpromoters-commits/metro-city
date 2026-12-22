// Plot card (and the common-use card): details, Enquire on WhatsApp (via the lead form), Share.
import { S, $, esc, plot, statusOf, emit } from '../state.js';
import { statusName } from '../data/status.js';
import { areaText, fill } from '../data/units.js';
import { sideTexts, frontText } from '../data/sides.js';
import { sendSkip } from '../analytics/leads.js';

const body = document.body;
let current = null;

export const plotUrl = n => {
  const u = new URL(location.href);
  u.search = ''; u.hash = '';
  if (n != null) u.searchParams.set('plot', n);
  return u.href;
};

function roadText(p) {
  const L = S.layout;
  const r = (L.roads || []).concat(L.extRoads || []).find(x => x.id === p.road);
  if (r) return r.name;
  return p.roadFt ? `${p.roadFt} ft road` : '—';
}

const facingList = p => p.facing.filter((f, i) => i === 0 || p.front[i] >= 3);

export function showPlot(n) {
  const p = plot(n);
  if (!p) return;
  current = { kind: 'plot', n };
  const P = S.project, st = statusOf(n), sold = S.hasStatus && st === 'sold';
  const corner = p.corner ?? facingList(p).length > 1;
  $('cTitle').textContent = `Plot No. ${n}`;
  $('cSub').textContent = [facingList(p)[0] ? `${facingList(p)[0]} facing` : '', corner ? 'Corner plot' : '', P.approvalShort || ''].filter(Boolean).join(' · ');
  const C = P.colors?.status || {};
  const rows = [];
  // Sold: white text on red in the card (the plot on the map keeps its status colour)
  if (S.hasStatus) rows.push(['Status', sold ? `<span class="stp sold">${esc(statusName(n))}</span>` : `<span class="stp" style="background:${esc(C[st] || '#ddd')}">${esc(statusName(n))}</span>`]);
  rows.push(['Area (approx.)', esc(areaText(p.area, p.areaSqft, p.areaCent))]);
  rows.push(['Sides (ft)', esc(sideTexts(p).join(' × '))]);
  rows.push(['Facing', esc(facingList(p).join(', ') || '—')]);
  const fr = frontText(p);
  if (fr) rows.push(['Main frontage', `${fr.exact ? '' : '≈ '}${fr.text} ft`]);
  rows.push(['Abutting road', esc(roadText(p))]);
  $('cTab').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  $('cWaText').textContent = sold ? 'Ask about similar plots' : 'Enquire on WhatsApp';
  $('cWa').hidden = false;
  $('cShare').hidden = false;
  $('cNote').textContent = [P.contact?.whatsappDisplay ? `WhatsApp ${P.contact.whatsappDisplay}` : '', 'Areas are approximate.'].filter(Boolean).join(' · ');
  open();
}

export function showCommon(id) {
  const c = (S.layout.commonUse || []).find(x => x.id === id);
  if (!c) return;
  current = { kind: 'common', id };
  $('cTitle').textContent = c.title;
  $('cSub').textContent = 'Common use · ' + (S.project.name || '');
  $('cTab').innerHTML = (c.rows || []).map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');
  $('cWa').hidden = true;
  $('cShare').hidden = true;
  $('cNote').textContent = 'Areas are approximate, measured from the approved drawing.';
  open();
}

function open() {
  $('card').classList.add('open');
  body.classList.add('card-open');
  emit('layout');
}

export function closeCard(silent) {
  if (!current) return;
  current = null;
  $('card').classList.remove('open');
  body.classList.remove('card-open');
  emit('layout');
  silent || emit('cardClosed');
}

export const cardPlot = () => (current?.kind === 'plot' ? current.n : null);

/** WhatsApp link with the message filled in. */
export function waUrl(text) {
  return `https://wa.me/${S.project.contact.whatsapp}?text=${encodeURIComponent(text)}`;
}

const PHONE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));

/** Open a WhatsApp chat with the text filled in. Phones go straight into the WhatsApp app (no "open in the app or
    the browser?" page in between); if the app is not installed, wa.me opens instead. Computers: wa.me in a new tab. */
export function openWhatsApp(text) {
  const num = S.project.contact.whatsapp, t = encodeURIComponent(text), web = waUrl(text);
  if (PHONE) {
    if (/Android/i.test(navigator.userAgent)) {
      // an Android intent opens WhatsApp (or WhatsApp Business) directly, and Chrome goes to wa.me when neither is installed
      location.href = `intent://send?phone=${num}&text=${t}#Intent;scheme=whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end`;
      return;
    }
    let gone = false;
    const left = () => { gone = true; };
    document.addEventListener('visibilitychange', left, { once: true });
    addEventListener('pagehide', left, { once: true });
    location.href = `whatsapp://send?phone=${num}&text=${t}`;
    setTimeout(() => { if (!gone && !document.hidden) location.href = web; }, 1600);   // app not installed
    return;
  }
  const w = window.open(web, '_blank');
  if (w) { try { w.opener = null; } catch { /* cross-origin */ } } else location.href = web;
}

/** tidy spaces left where {link} used to be */
export const clean = t => String(t).replace(/\s*\{link\}/g, '').replace(/[ \t]+/g, ' ').trim();

export function waMessage(kind, n, name) {
  const P = S.project, M = P.messages || {};
  const sold = S.hasStatus && statusOf(n) === 'sold';
  const tpl = sold ? (name ? M.soldLead : M.soldSkip) : (name ? M.lead : M.skip);
  // no page link in the message: just the plot and the question
  return clean(fill(tpl || 'Hi, is plot {n} in {layout} still available?', { name, n, layout: P.name, link: '', place: P.place || '' }));
}

export function initCard() {
  $('cx').addEventListener('click', () => closeCard());
  addEventListener('keydown', e => { if (e.key === 'Escape' && current && !$('lead').classList.contains('open')) closeCard(); });
  // Enquire on WhatsApp: straight into WhatsApp with the plot's message (no form first); logged as an enquiry
  $('cWa').addEventListener('click', () => {
    const n = cardPlot(); if (n == null) return;
    sendSkip({ plot: n, status: statusOf(n) });
    openWhatsApp(waMessage('skip', n));
  });
  $('cShare').addEventListener('click', async () => {
    const n = cardPlot(); if (n == null) return;
    const P = S.project, u = plotUrl(n), b = $('cShare'), M = P.messages || {};
    const vars = { n, layout: P.name, place: P.place || '' };
    try {
      if (navigator.share) { await navigator.share({ title: fill(M.shareTitle || 'Plot No. {n} – {layout}', vars), text: fill(M.shareText || 'Plot No. {n} in {layout}', vars), url: u }); return; }
      await navigator.clipboard.writeText(u);
      b.textContent = 'Link copied ✓';
      setTimeout(() => (b.textContent = 'Share this plot'), 2000);
    } catch (e) {
      if (!e || e.name !== 'AbortError') prompt('Copy this link:', u);
    }
  });
  // swipe the card down to close it (phones)
  const g = $('cardGrab'); let y0 = null;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 40) closeCard(); y0 = null; });
}
