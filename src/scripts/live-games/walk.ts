// R2L-LIVE-LADDER step 2 "Xem tranh đoán truyện": the pictures one by one; the class guesses what will happen (picture A2).
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createWalk(c: any) {
  const S = () => c.G().wk;
  return {
    enter() { const G = c.G(); G.wk = { k: 0, paid: Array.from({ length: c.T.np }, () => []) }; c.render(); },
    html() {
      const G = c.G(), R = S(), np = c.T.np, last = R.k >= np - 1, solo = !!G.solo;
      const keys = c.T.retell ? c.T.retell.lines[R.k].keys : [];
      const chips = keys.length ? `<div class="ld-sub" style="font-size:1.125rem">Từ khoá gợi ý</div><div style="display:flex;gap:0.625rem;flex-wrap:wrap">${keys.map((k: string) => `<span class="ld-chip" lang="en" style="font-size:3.25rem;padding:0.375rem 1.75rem">${c.esc(k)}</span>`).join('')}</div>` : '';
      const dots = Array.from({ length: np }, (_, i) => `<i class="${i < R.k ? 'd' : i === R.k ? 'c' : ''}"></i>`).join('');
      return `${c.hdr(c.chips(-1))}
        <div class="ld-row"><div style="display:flex;flex-direction:column;align-items:center;gap:0.625rem">${c.ldPic(R.k, '', 'height:26.5rem')}<div class="ld-dots"><span>Tranh ${R.k + 1}/${np}</span>${dots}</div></div>
        <div class="ld-card" style="flex:1;justify-content:center;gap:1.125rem">${chips}
         <div class="ld-q" lang="en" style="font-size:4rem">What do you see?<br>What will happen?</div>
         <div style="display:flex;align-items:center;gap:0.75rem"><span class="ld-sub" style="font-size:1.125rem">Bắt đầu câu bằng</span><span class="ld-chip st" lang="en" style="font-size:2rem">I think …</span></div>
         ${last ? `<div class="ld-note" style="font-size:1.375rem">Nghe để xem mình đoán đúng không!</div>` : ''}</div></div>
        <div class="ctl">${c.payBtns('wk-team', R.paid[R.k], '+10', -1, false)}<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="wk-next">Tranh tiếp →</button>${c.nextBtn(true)}`}</div>`;
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo && t !== 0) return;
      const p = payOnce(R.paid[R.k], t);
      if (!p.ok) return;
      R.paid[R.k] = p.paid;
      if (G.solo) c.soloPay('walk', 'say'); else c.pay(t, 10);
      c.render();
    },
    next() { const R = S(); if (R.k >= c.T.np - 1) return; R.k++; c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'wk-team') this.team(+(el.dataset.t as string));
      else if (name === 'wk-next') this.next();
    },
    key(k: string) { if (k === 'ArrowRight' || k === ' ') { this.next(); return true; } return false; },
  };
}
