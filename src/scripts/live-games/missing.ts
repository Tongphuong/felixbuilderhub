// R2L-LIVE-LADDER step 5 "Tranh nào biến mất?": all pictures in story order with one replaced by a dashed "?" slot; 3 turns (picture A8, kept as drawn).
// "Hiện tranh" shows the picture and its retell line. Team +10 once per team per turn.
import { missingPlan, payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createMissing(c: any) {
  const S = () => c.G().ms;
  return {
    enter() { const G = c.G(); G.ms = { plan: missingPlan(c.T.np, G.seed), k: 0, shown: false, paid: [] }; c.render(); },
    html() {
      const G = c.G(), R = S(), np = c.T.np, last = R.k >= R.plan.length - 1, hid = R.plan[R.k];
      const ar = `--ar:${(Math.min(0.5, 2.5 / np) / 1).toFixed(3)}`;
      const pics = Array.from({ length: np }, (_, p) => p === hid && !R.shown ? c.ldPic(p, ' slot', `--ar:${Math.min(0.5, 2.5 / np).toFixed(3)}`, '❔') : c.ldPic(p, p === hid ? ' ref' : '', `--ar:${Math.min(0.5, 2.5 / np).toFixed(3)}`, `<b>${p + 1}</b>`)).join('');
      const bottom = R.shown
        ? `<div class="ld-q" lang="en" style="font-size:2.25rem;color:#13843f">Picture ${hid + 1}: <span style="color:var(--ink)">${c.esc(c.T.retell && c.T.retell.lines[hid] ? c.T.retell.lines[hid].say : '')}</span></div>`
        : `<div class="ld-q" lang="en" style="font-size:2.25rem;color:#51309a">What happens in it?</div>`;
      void ar;
      return `${c.hdr(c.chips(-1))}
        <div class="stage"><div class="ld-card" style="flex:none;align-items:center;padding:0.75rem 1.375rem;gap:0.25rem"><div style="display:flex;align-items:center;gap:1rem;width:100%;justify-content:center"><div class="ld-q" lang="en" style="font-size:2.75rem">Which picture is missing?</div><span class="chip" style="font-size:1rem">Lượt ${R.k + 1}/${R.plan.length}</span></div>${bottom}</div>
        <div class="ld-pics">${pics}</div></div>
        <div class="ctl"><button class="btn" data-act="ms-show"${R.shown ? ' disabled' : ''}>👁 Hiện tranh</button>${c.payBtns('ms-team', R.paid, '+10', -1, !R.shown)}<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="ms-next">Lượt tiếp ▶</button>${c.nextBtn(true)}`}</div>`;
    },
    show() { const R = S(); if (R.shown) return; R.shown = true; c.audio.ding(2); c.render(); },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo && t !== 0) return;
      if (!R.shown) return;
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid;
      if (G.solo) c.soloPay('missing', 'right'); else c.pay(t, 10);
      c.render();
    },
    next() { const R = S(); if (R.k >= R.plan.length - 1) return; Object.assign(R, { k: R.k + 1, shown: false, paid: [] }); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'ms-show') this.show(); else if (name === 'ms-team') this.team(+(el.dataset.t as string)); else if (name === 'ms-next') this.next();
    },
    key(k: string) {
      if (k === ' ') { this.show(); return true; }
      if (k === 'ArrowRight') { this.next(); return true; }
      return false;
    },
  };
}
