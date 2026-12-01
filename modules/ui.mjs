import { matchPhrase } from './phrases.mjs';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dots = n => '<span class="dots">' + '●'.repeat(n) + '<s>' + '●'.repeat(5 - n) + '</s></span>';
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const CHEV = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d === 'l' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
function bold(text, phrase) {
  const m = matchPhrase(text, phrase); if (!m) return null;
  return esc(text.slice(0, m[0])) + '<b>' + esc(text.slice(m[0], m[1])) + '</b>' + esc(text.slice(m[1]));
}

const segHTML = (name, items, cur) => `<div class="seg" data-seg="${esc(name)}"><i class="thumb"></i>${items.map(([k, l]) => `<button type="button" data-v="${esc(k)}" aria-pressed="${k === cur}" class="${k === cur ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
const lastThumb = {};
function placeThumbs(root = document) {
  const segs = root.classList?.contains('seg') ? [root] : root.querySelectorAll('.seg');   // root can be one control or a whole subtree
  segs.forEach(seg => {
    const on = seg.querySelector('button.on'), t = seg.querySelector('.thumb'); if (!on) return;
    const key = seg.dataset.seg || '', target = { left: on.offsetLeft, width: on.offsetWidth };
    if (!t.style.width) {                       // fresh DOM: start where this control was, so it slides instead of flying in from the left
      const prev = lastThumb[key] || target;
      t.style.transition = 'none';
      t.style.left = prev.left + 'px'; t.style.width = prev.width + 'px';
      t.getBoundingClientRect();
      t.style.transition = '';
    }
    t.style.left = target.left + 'px'; t.style.width = target.width + 'px';
    lastThumb[key] = target;
  });
}
export function bindSegments(onSelect) {
  function highlight(seg, selected) {
    for (const button of seg.querySelectorAll('button')) {
      button.classList.toggle('on', button === selected);
      button.setAttribute('aria-pressed', String(button === selected));
    }
    placeThumbs(seg);
  }

  function select(seg, button) {
    highlight(seg, button);
    onSelect(seg.dataset.seg, button.dataset.v);
  }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('.seg button');
    if (!b) return;
    const seg = b.closest('.seg');
    if (Date.now() - (seg._skip || 0) >= 400) select(seg, b);
  });
  const nearestSeg = (seg, centre) => [...seg.querySelectorAll('button')].reduce((a, x) =>
    Math.abs(x.offsetLeft + x.offsetWidth / 2 - centre) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - centre) ? x : a);
  // the thumb rides the pointer but only ever rests on an option — it snaps live, never mid-gap.
  // no setPointerCapture: it retargets the follow-up click to the .seg, which ate every plain click.
  let drag = null;
  const segAim = (seg, clientX) => nearestSeg(seg, clientX - seg.getBoundingClientRect().left);
  document.addEventListener('pointerdown', ev => {
    const seg = ev.target.closest('.seg'); if (!seg || ev.button || seg.closest('fieldset:disabled')) return;
    drag = { seg, x0: ev.clientX, original: seg.querySelector('button.on'), moved: false };
  });
  document.addEventListener('pointermove', ev => {
    if (!drag) return;
    if (!drag.moved && Math.abs(ev.clientX - drag.x0) < 4) return;
    drag.moved = true; drag.seg.classList.add('drag');
    const b = segAim(drag.seg, ev.clientX);
    if (b.classList.contains('on')) return;
    highlight(drag.seg, b);
  });
  document.addEventListener('pointerup', ev => {
    if (!drag) return; const d = drag; drag = null; d.seg.classList.remove('drag');
    if (!d.moved) return;                 // a plain tap is left to the click handler below
    select(d.seg, segAim(d.seg, ev.clientX));
    d.seg._skip = Date.now();             // swallow the click this drag is about to fire (self-expiring, so a stray one can't stick)
  });
  document.addEventListener('pointercancel', () => {
    if (!drag) return;
    drag.seg.classList.remove('drag');
    highlight(drag.seg, drag.original);
    drag = null;
  });
  addEventListener('resize', () => placeThumbs());
}

export { $, esc, dots, GEAR, CHEV, bold, segHTML, placeThumbs };
