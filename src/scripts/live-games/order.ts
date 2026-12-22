// R2L-LIVE-MIX: round "Xếp tranh" (picture order). The story pictures are shown shuffled, lettered A-E; the class names them in story order.
// Rules are in src/lib/osad-games/live-mix.mjs (orderInit / orderRight / orderWrong). The page gives this module a small helper object `c`.
import { orderInit, orderRight, orderWrong, orderSequence, ORDER_LETTERS } from '../../lib/osad-games/live-mix.mjs';

export function createOrder(c: any) {
  const S = () => c.G().ord;
  const done = () => S().k >= S().np || S().revealAll;
  // taps closer than 0.35 s are one tap (a held key or a double tap must not pay every remaining picture)
  const quick = () => { const now = performance.now(); if (c.T.ordAt !== undefined && now - c.T.ordAt < 350) return true; c.T.ordAt = now; return false; };
  return {
    enter() { const G = c.G(); G.ord = orderInit(c.T.np, G.seed, G.solo ? 2 : G.n); c.render(); },
    html() {
      const G = c.G(), R = S(), np = R.np, solo = !!G.solo, fin = done();
      const tiles = R.shown.map((p: number, i: number) => {
        const placed = R.nums[p] > 0, num = placed || R.revealAll ? (p + 1) : 0;
        return `<div class="pc${placed ? ' right' : ''}${R.revealAll && !placed ? ' faded' : ''}" style="--p:${p}">${c.crop()}<span class="lt">${ORDER_LETTERS[i]}</span>${num ? `<span class="onum">${num}</span>` : ''}</div>`;
      }).join('');
      const seq = orderSequence(R.shown);
      const line = seq.map((l: string, p: number) => `<i${p < R.k || R.revealAll ? '' : ' class="ph"'}>${p < R.k || R.revealAll ? l : '?'}</i>`).join('→');
      const pts = R.tried.length ? 5 : 10;
      const btns = solo
        ? `<button class="btn tm t1" data-act="ord-team" data-t="0"${fin ? ' disabled' : ''}><i>☀</i>${c.esc(G.names[0])} +${pts}</button>`
        : G.names.map((_: string, i: number) => c.teamBtn(i, 'ord-team', { label: `+${pts}`, disabled: fin || R.tried.includes(i), chosen: !fin && R.turn === i })).join('');
      return `${c.hdr(c.chips(solo ? -1 : (fin ? -1 : R.turn)))}
        <div class="stage"><div class="pics po" style="--np:${np}">${tiles}</div><div class="ordline"><span>Thứ tự đúng</span>${line}</div></div>
        <div class="ctl"><button class="btn" data-act="ord-reveal"${R.revealAll ? ' disabled' : ''}>👁 Hiện số</button>${btns}
        <button class="btn" data-act="ord-wrong"${fin ? ' disabled' : ''}>Chưa đúng <span class="key">W</span></button><span class="grow"></span>${c.nextBtn()}</div>`;
    },
    // a team (t) named the next picture and was right
    team(t: number) {
      const G = c.G(), R = S();
      if (done() || quick()) return;
      const solo = !!G.solo, who = solo ? R.turn : t;
      const r = orderRight(R, who);
      if (r.team < 0) return;
      G.ord = r.st;
      if (solo) c.soloPay('order', r.pts === 5 ? 'right2' : 'right'); else c.pay(t, r.pts);
      if (done()) c.audio.tada();
      c.render();
    },
    wrong() {
      const G = c.G(), R = S();
      if (done() || quick()) return;
      if (G.solo) c.soloPay('order', 'wrong');
      else c.audio.bonk();
      G.ord = orderWrong(R).st;
      c.render();
    },
    reveal() { const R = S(); if (R.revealAll) return; R.revealAll = true; c.audio.ding(2); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'ord-team') this.team(+(el.dataset.t as string));
      else if (name === 'ord-wrong') this.wrong();
      else if (name === 'ord-reveal') this.reveal();
    },
    key(k: string) { if (k === 'w' || k === 'W') { this.wrong(); return true; } return false; },
  };
}
