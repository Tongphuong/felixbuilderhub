// R2L-LIVE-MAKE step 7 "Nếu như…?": two What-if questions, the teams imagine and say "I think …" (picture M2).
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createWhatif(c: any) {
  const S = () => c.G().wi;
  return {
    enter() { c.G().wi = { k: 0, paid: [[], []] }; c.render(); },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo, last = R.k >= 1;
      const p = last ? c.T.np - 1 : Math.max(0, Math.ceil(c.T.np / 2) - 1); // picture ceil(np/2) first, then the last one
      return `${c.hdr(c.chips(-1))}
        <div class="ld-row"><div class="mk-side">${c.ldPic(p, '', 'height:15rem')}<span class="cap2">Tranh ${p + 1}</span></div>
          <div class="ld-card mk-mid mk-ctr"><div class="mk-top"><span class="mk-cnt">Câu ${R.k + 1}/2</span><span class="ld-sub">Con nghĩ chuyện gì sẽ xảy ra?</span></div>
          <div class="ld-q mk-big" lang="en">${c.esc(c.T.talk.whatif[R.k])}</div>
          <div class="mk-line"><span class="ld-sub">Bắt đầu câu bằng</span><span class="ld-chip st mk-st" lang="en">I think …</span></div></div></div>
        <div class="ctl"><span class="tip mk-tip">${solo ? 'Ý hay thì chạm:' : 'Ý hay! Chạm tên đội:'}</span>${c.payBtns('wi-team', R.paid[R.k])}${c.softBtn('wi-again')}<span class="grow"></span>${last ? c.nextBtn() : '<button class="btn sun" data-act="wi-next">Câu tiếp ▶</button>'}</div>`;
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo && t !== 0) return;
      const p = payOnce(R.paid[R.k], t);
      if (!p.ok) return;
      R.paid[R.k] = p.paid;
      if (G.solo) { c.soloPay('whatif', 'say'); c.calm(); } else c.pay(t, 10);
      c.render();
    },
    next() { const R = S(); if (R.k >= 1) return; R.k = 1; c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'wi-team') this.team(+(el.dataset.t as string));
      else if (name === 'wi-next') this.next();
      else if (name === 'wi-again') c.soft();
    },
    key(k: string) { if (k === 'ArrowRight' || k === ' ') { this.next(); return true; } return false; },
  };
}
