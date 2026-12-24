// R2L-LIVE-LADDER step 4 "Trước hay sau?": two moments of the story (retell lines, starter removed); which came first? (picture A5)
// The two pictures stay hidden until "Hiện tranh". One kid: the teacher taps the card the kid chose.
import { pairsPlan, stripStarter, payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createBeforeAfter(c: any) {
  const S = () => c.G().ba;
  const lines = () => (c.T.retell ? c.T.retell.lines : []);
  return {
    enter() { const G = c.G(); G.ba = { pairs: pairsPlan(c.T.np, G.seed), k: 0, shown: false, paid: [], pick: -1 }; c.render(); },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo, n = R.pairs.length, pr = R.pairs[R.k], last = R.k >= n - 1;
      const card = (letter: string, p: number, key: 'a' | 'b') => {
        const early = p === pr.first, pic = R.shown ? c.ldPic(p, '', 'height:100%') : c.ldPic(p, ' hid', 'height:100%', '🙈');
        const tag = R.shown ? `<span class="ld-first">${early ? '① Xảy ra trước' : '② Xảy ra sau'}</span>` : '';
        const tx = `<div style="display:flex;flex-direction:column;justify-content:center;gap:1rem"><div class="ab" style="width:3.25rem;height:3.25rem;border-radius:1rem;background:var(--sun);display:grid;place-items:center;font-size:1.875rem;box-shadow:0 0.25rem 0 var(--sun2)">${letter}</div><div class="tx" lang="en" style="font-size:2.5rem;line-height:1.2">${c.esc(stripStarter(lines()[p].say))}</div>${tag}</div>`;
        const cls = `ld-ev${R.shown && early ? ' ref' : ''}`, st = 'flex-direction:row;align-items:stretch;gap:1rem;text-align:left';
        return solo && !R.shown ? `<button class="${cls}" style="${st}" data-act="ba-pick" data-v="${key}">${pic}${tx}</button>` : `<div class="${cls}" style="${st}">${pic}${tx}</div>`;
      };
      const msg = !solo || !R.shown ? '' : R.pick === pr.first
        ? `<div class="msgline good" role="status">✓ Đúng rồi! Con nhớ truyện giỏi quá.</div>` : `<div class="msgline soft" role="status">Không sao con! Mình xem lại tranh nhé: chuyện ① xảy ra trước.</div>`;
      return `${c.hdr(c.chips(-1))}
        <div class="stage"><div class="ld-card" style="flex:none;flex-direction:row;align-items:center;padding:0.625rem 1.375rem"><span class="ld-q" lang="en" style="font-size:3rem">Which came first?</span><span class="grow"></span><span class="chip" style="font-size:1rem">Cặp ${R.k + 1}/${n}</span></div>
        <div class="ld-row">${card('A', pr.a, 'a')}<div class="ld-vs">⇄</div>${card('B', pr.b, 'b')}</div>${msg}</div>
        <div class="ctl">${solo ? `<span class="tip ink">Chạm chuyện con chọn</span>` : `<button class="btn" data-act="ba-show"${R.shown ? ' disabled' : ''}>👁 Hiện tranh</button>${c.payBtns('ba-team', R.paid, '+10', -1, !R.shown)}`}<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="ba-next"${solo && !R.shown ? ' disabled' : ''}>Cặp tiếp ▶</button>${c.nextBtn(true)}`}</div>`;
    },
    show() { const R = S(); if (R.shown) return; R.shown = true; c.audio.ding(2); c.render(); },
    pick(v: string) {
      const G = c.G(), R = S();
      if (!G.solo || R.shown) return;
      const pr = R.pairs[R.k], p = v === 'a' ? pr.a : pr.b;
      R.shown = true; R.pick = v === 'a' ? pr.a : pr.b;
      if (p === pr.first) c.soloPay('beforeafter', 'right'); else c.audio.bonk();
      c.render();
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo || !R.shown) return;
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid; c.pay(t, 10); c.render();
    },
    next() { const G = c.G(), R = S(); if (R.k >= R.pairs.length - 1 || (G.solo && !R.shown)) return; Object.assign(R, { k: R.k + 1, shown: false, paid: [], pick: -1 }); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'ba-show') this.show();
      else if (name === 'ba-pick') this.pick(el.dataset.v as string);
      else if (name === 'ba-team') this.team(+(el.dataset.t as string));
      else if (name === 'ba-next') this.next();
    },
    key(k: string) {
      const G = c.G(), x = k.length === 1 ? k.toLowerCase() : k;
      if (x === ' ' && !G.solo) { this.show(); return true; }
      if (G.solo && (x === 'a' || x === '1')) { this.pick('a'); return true; }
      if (G.solo && (x === 'b' || x === '2')) { this.pick('b'); return true; }
      if (x === 'ArrowRight') { this.next(); return true; }
      return false;
    },
  };
}
