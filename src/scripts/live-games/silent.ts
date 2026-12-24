// R2L-LIVE-LADDER step 6 "Tranh không lời": each picture in order with no words; the team on turn tells it in its own words, then the model line
// can be shown and played (pictures A9, A9b). +10 if told before the model, +5 after / with help. One kid: the kid tells every picture.
import { nextTurn } from '../../lib/osad-games/engine.mjs';
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createSilent(c: any) {
  const S = () => c.G().sl;
  const line = (i: number) => c.T.retell && c.T.retell.lines[i] ? c.T.retell.lines[i].say : '';
  return {
    enter() { const G = c.G(); if (!G.solo) G.turn = 0; G.sl = { k: 0, model: false, paid: [], pre: false, solo: false }; c.render(); },
    html() {
      const G = c.G(), R = S(), np = c.T.np, solo = !!G.solo, last = R.k >= np - 1, kid = solo ? c.esc(G.names[0]) : c.esc(G.names[G.turn]);
      const dots = Array.from({ length: np }, (_, i) => `<i class="${i < R.k ? 'd' : i === R.k ? 'c' : ''}"></i>`).join('');
      const model = R.model ? `<div class="ld-model" lang="en"><small>Câu mẫu · không cần giống từng chữ</small>${c.esc(line(R.k))}</div>` : `<div class="ld-model no">Câu mẫu sẽ hiện sau khi ${solo ? 'con' : 'một đội'} kể xong</div>`;
      const label = R.model ? '+5' : '+10';
      const buttons = solo
        ? `<button class="btn ok" data-act="sl-team" data-t="0"${R.solo ? ' disabled' : ''}>✓ ${kid} ${label}</button>`
        : `${c.payBtns('sl-team', R.paid, label, G.turn, false)}<button class="btn" data-act="sl-help"${R.paid.includes(G.turn) ? ' disabled' : ''}>+5 (có giúp)</button>`;
      return `${c.hdr(c.chips(solo ? -1 : G.turn))}
        <div class="ld-row"><div style="display:flex;flex-direction:column;align-items:center;gap:0.625rem">${c.ldPic(R.k, '', 'height:26.5rem')}<div class="ld-dots"><span>Tranh ${R.k + 1}/${np}</span>${dots}</div></div>
         <div class="ld-card" style="flex:1;justify-content:center;gap:1.25rem"><div class="ld-q" lang="en" style="font-size:3.5rem"><span class="turn-say" style="display:block;font-size:1.625rem;color:#13843f">${kid}, your turn!</span>Tell the story of this picture!<small>Nhìn tranh, kể lại bằng lời của con nhé</small></div>${model}</div></div>
        <div class="ctl"><button class="btn" data-act="sl-model">${c.T.retell.blobs ? '🔊 Nghe câu mẫu' : '👁 Xem câu mẫu'}</button>${buttons}${solo ? `<button class="btn" data-act="sl-help"${R.solo ? ' disabled' : ''}>+5 (có giúp)</button>` : ''}<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="sl-next">Tranh tiếp ▶</button>${c.nextBtn(true)}`}</div>`;
    },
    model() {
      const R = S();
      R.model = true;
      if (c.T.retell.blobs) c.playClip(R.k, null);
      c.render();
    },
    pay(t: number, pts: number) {
      const G = c.G(), R = S();
      if (G.solo) { if (t !== 0 || R.solo) return; R.solo = true; c.soloPay('silent', pts === 5 ? 'help' : 'say'); c.render(); return; }
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid; c.pay(t, pts); c.render();
    },
    team(t: number) { this.pay(t, S().model ? 5 : 10); },
    help() { const G = c.G(); this.pay(G.solo ? 0 : G.turn, 5); },
    next() {
      const G = c.G(), R = S();
      if (R.k >= c.T.np - 1) return;
      c.stopAll();
      if (!G.solo) G.turn = nextTurn(G.turn, G.n);
      Object.assign(R, { k: R.k + 1, model: false, paid: [], solo: false }); c.render();
    },
    act(name: string, el: HTMLElement) {
      if (name === 'sl-model') this.model();
      else if (name === 'sl-team') this.team(+(el.dataset.t as string));
      else if (name === 'sl-help') this.help();
      else if (name === 'sl-next') this.next();
    },
    key(k: string) {
      const G = c.G();
      if (k === ' ') { this.model(); return true; }
      if (k === 'ArrowRight') { this.next(); return true; }
      if (k === 'r' || k === 'R') { this.pay(G.solo ? 0 : G.turn, S().model ? 5 : 10); return true; }
      return false;
    },
  };
}
