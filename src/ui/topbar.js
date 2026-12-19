// Title bar + the find popover.
import { S, $ } from '../state.js';

const pops = { findBtn: 'findBox' };

export function closePops(except) {
  for (const b in pops) {
    if (b === except) continue;
    $(pops[b]).classList.remove('open');
    $(b).classList.remove('on');
    $(b).setAttribute('aria-expanded', 'false');
  }
}

export function initTopbar() {
  const P = S.project;
  $('ttlName').textContent = P.name + (P.nameLocal ? ` · ${P.nameLocal}` : '');
  $('ttlSub').textContent = P.approvalLine || '';
  document.title = P.name ? P.name + (P.promoter ? ` - ${P.promoter}` : '') : document.title;
  if (P.logo !== false) {
    const img = $('logo');
    img.src = import.meta.env.BASE_URL + (P.logo || 'brand/logo-192.png');
    img.onload = () => { img.hidden = false; };
  }
  for (const b in pops) {
    $(b).addEventListener('click', e => {
      e.stopPropagation();
      const open = !$(pops[b]).classList.contains('open');
      closePops(b);
      $(pops[b]).classList.toggle('open', open);
      $(b).classList.toggle('on', open);
      $(b).setAttribute('aria-expanded', String(open));
      if (open && b === 'findBtn') setTimeout(() => $('q').focus(), 50);
    });
    $(pops[b]).addEventListener('click', e => e.stopPropagation());
  }
  document.addEventListener('click', () => closePops());
  addEventListener('keydown', e => { if (e.key === 'Escape') closePops(); });
}
