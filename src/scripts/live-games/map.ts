// R2L-LIVE-LADDER step 5 "Bản đồ truyện": 3 or 4 hidden boxes (Who? / Where? / What happens? / How does it end?) from map.json (picture A7).
// The class says each box in English first; the teacher taps "Hiện". The Who? box shows only text. The finished map stays for the retell round.
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createMap(c: any) {
  const S = () => c.G().mp;
  const boxes = () => c.T.map.boxes;
  return {
    enter() { const G = c.G(); G.mp = { shown: boxes().map(() => false), paid: boxes().map(() => []), cur: 0 }; c.render(); },
    html() {
      const G = c.G(), R = S(), bx = boxes(), n = bx.length;
      const cells = bx.map((b: any, i: number) => {
        const box = R.shown[i]
          ? `<div class="ld-mb"><div class="h" lang="en">${c.esc(b.q)}</div><div class="t" lang="en">${c.esc(b.a)}</div></div>`
          : `<div class="ld-mb hide2"><div class="h" lang="en">${c.esc(b.q)}</div><div class="t">?</div><button class="btn" data-act="mp-show" data-i="${i}" style="font-size:1.375rem">👁 Hiện</button></div>`;
        return (i ? '<div class="ld-ar">➜</div>' : '') + box;
      }).join('');
      const cols = bx.map(() => '1fr').join(' 2.5rem ');
      const q = bx[R.cur] ? bx[R.cur].q : '';
      const all = R.shown.every(Boolean);
      return `${c.hdr(c.chips(-1))}
        <div class="stage"><div class="ld-map" style="grid-template-columns:${cols}">${cells}</div>
        <div class="ld-card" style="flex:none;flex-direction:row;align-items:center;gap:1.125rem;padding:0.625rem 1.125rem"><span class="ld-sub" style="font-size:1.125rem;color:var(--ink)">Nhìn tranh để nhớ</span>${c.strip(c.T.np, c.T.picUrl, [...Array(c.T.np).keys()], -1, '4.25rem')}<span class="grow"></span><span class="ld-sub" style="max-width:20rem;text-align:right">${G.solo ? 'Con nói thành câu tiếng Anh trước khi hiện.' : 'Cả lớp nói thành câu tiếng Anh trước khi hiện.'}</span></div></div>
        <div class="ctl"><span class="tip ink">${G.solo ? 'Con nói gần đúng thì chạm' : 'Đội nói gần đúng thì chạm'} +10 (<span lang="en">${c.esc(q)}</span>):</span>${c.payBtns('mp-team', R.paid[R.cur], '+10', -1, !R.shown[R.cur])}<span class="grow"></span>${all ? c.nextBtn() : `<button class="btn sun" data-act="mp-next">Xong ▶</button>`}</div>`;
    },
    show(i: number) { const R = S(); if (!(i >= 0 && i < R.shown.length) || R.shown[i]) return; R.shown[i] = true; R.cur = i; c.audio.ding(2); c.render(); },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo && t !== 0) return;
      if (!R.shown[R.cur]) return;
      const p = payOnce(R.paid[R.cur], t);
      if (!p.ok) return;
      R.paid[R.cur] = p.paid;
      if (G.solo) c.soloPay('map', 'say'); else c.pay(t, 10);
      c.render();
    },
    // "Xong": show what is still hidden, then go on
    done() { const R = S(); if (R.shown.every(Boolean)) { c.nextRound(); return; } R.shown = R.shown.map(() => true); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'mp-show') this.show(+(el.dataset.i as string));
      else if (name === 'mp-team') this.team(+(el.dataset.t as string));
      else if (name === 'mp-next') this.done();
    },
    key(k: string) {
      const R = S();
      if (k === ' ' || k === 'ArrowRight') { const i = R.shown.indexOf(false); if (i >= 0) this.show(i); return true; }
      return false;
    },
  };
}
