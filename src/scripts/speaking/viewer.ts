// Full-screen slide viewer (SPK-HW spec 5): one slide per view, horizontal swipe (scroll-snap), big prev/next,
// "3 / 17", arrow keys, close returns focus to the list. Loads the current slide +-2 only. A failed slide offers "Thử lại".
import { h } from './dom';
import { clampIndex, counterText, indexFromScroll, windowIndexes } from '../../lib/speaking/slides.mjs';

export interface ViewerOptions {
  title: string; pages: string[]; start?: number; copy: Record<string, any>; opener?: HTMLElement | null; onClose?: () => void;
}

export function openViewer(opts: ViewerOptions) {
  const { pages, copy } = opts;
  const count = pages.length;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let current = clampIndex(opts.start ?? 0, count);
  const cells: { cell: HTMLElement; img: HTMLImageElement; fail: HTMLElement; loaded: boolean }[] = [];

  const counter = h('span', { class: 'vw__count', 'aria-live': 'polite' }, counterText(current, count));
  const track = h('div', { class: 'vw__track', tabindex: '0', 'aria-label': opts.title });
  const prev = h('button', { class: 'vw__nav vw__nav--prev', type: 'button', 'aria-label': copy.prev, onclick: () => go(current - 1) }, '‹');
  const next = h('button', { class: 'vw__nav vw__nav--next', type: 'button', 'aria-label': copy.next, onclick: () => go(current + 1) }, '›');
  const close = h('button', { class: 'vw__close', type: 'button', onclick: () => shut() }, copy.close);
  const root = h('div', { class: 'vw', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title },
    h('div', { class: 'vw__bar' }, h('span', { class: 'vw__title' }, opts.title), counter, close),
    h('div', { class: 'vw__stage' }, track, prev, next));

  pages.forEach((_, i) => {
    const img = h('img', { alt: opts.title + ' ' + (i + 1) + ' / ' + count, draggable: 'false' });
    const retry = h('button', { class: 'vw__retry', type: 'button' }, copy.retry);
    const fail = h('div', { class: 'vw__fail', hidden: true, role: 'alert' }, h('p', {}, copy.slideFail), retry);
    const cell = h('div', { class: 'vw__cell' }, img, fail);
    const rec = { cell, img, fail, loaded: false };
    img.addEventListener('error', () => { if (img.getAttribute('src')) fail.hidden = false; });
    img.addEventListener('load', () => { fail.hidden = true; });
    retry.addEventListener('click', () => { fail.hidden = true; img.removeAttribute('src'); requestAnimationFrame(() => { img.src = pages[i]; }); });
    cells.push(rec); track.appendChild(cell);
  });

  function load() {
    for (const i of windowIndexes(current, count, 2)) {
      const c = cells[i];
      if (!c.loaded) { c.loaded = true; c.img.src = pages[i]; }
    }
  }
  function paint() {
    counter.textContent = counterText(current, count);
    prev.disabled = current <= 0; next.disabled = current >= count - 1;
    load();
  }
  function go(i: number) {
    current = clampIndex(i, count);
    track.scrollTo({ left: current * track.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    paint();
  }
  let raf = 0;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = indexFromScroll(track.scrollLeft, track.clientWidth, count);
      if (i !== current) { current = i; paint(); }
    });
  });
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); shut(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
    else if (e.key === 'Tab') {   // keep focus inside the dialog
      const f = [close, prev, next].filter(b => !b.disabled);
      const idx = f.indexOf(document.activeElement as HTMLButtonElement);
      if (e.shiftKey && idx <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && idx === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }
  // Turning the phone changes the slide width: put the current slide back under the eye (no animation).
  const onResize = () => { track.scrollTo({ left: current * track.clientWidth, behavior: 'auto' }); };
  window.addEventListener('resize', onResize);
  function shut() {
    window.removeEventListener('resize', onResize);
    document.removeEventListener('keydown', onKey, true);
    root.remove(); document.documentElement.classList.remove('vw-open');
    opts.opener?.focus?.(); opts.onClose?.();
  }
  document.addEventListener('keydown', onKey, true);
  document.documentElement.classList.add('vw-open');
  document.body.appendChild(root);
  track.scrollLeft = current * track.clientWidth;
  paint(); close.focus();
  return { close: shut };
}
